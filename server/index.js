import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { allowDummyFromEnv } from './portal-handoff.js';
import { createPortalSessionHandler } from './portal-session.js';

const {
  PORT = '8080',
  CMP_API_BASE = 'https://cmp.intelehealth.org/cmp',
  CMP_API_KEY,
  OTP_API_BASE = 'https://cmp.intelehealth.org',
  OTP_API_KEY,
  COOKIE_SECURE = 'true',
  TRUST_PROXY = '1',
  UPSTREAM_TIMEOUT_MS = '20000',
  SUBMITS_PER_IP_PER_HOUR = '10',
  CMS_API_BASE = 'https://cmp.intelehealth.org',
  CMS_API_KEY,
  CMS_API_SECRET,
  CONSENTS_TIMEOUT_MS = '10000',
  CONSENT_LOOKUPS_PER_10_MIN = '10',
  CMS_OPERATOR_EMAIL,
  CMS_OPERATOR_PASSWORD,
  BASE_PATH = '/dprfrm',
  PORTAL_HANDOFF_ALLOW_DUMMY,
  PORTAL_HANDOFFS_PER_10_MIN = '20',
} = process.env;

if (!CMP_API_KEY || !OTP_API_KEY) {
  console.error('CMP_API_KEY and OTP_API_KEY must be set (see server/.env.example).');
  process.exit(1);
}

const BASE = BASE_PATH.replace(/\/+$/, '');
const SESSION_COOKIE = 'dpr_sid';
const SESSION_TTL_MS = 60 * 60 * 1000;
const LOOKUPS_TTL_MS = 5 * 60 * 1000;
const APPS_TTL_MS = 5 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;
const SELF_CODE = 'SELF';
const PATIENT_CODE = 'PATIENT';

async function upstream(base, authHeaders, method, urlPath, body, timeoutMs = Number(UPSTREAM_TIMEOUT_MS)) {
  try {
    const res = await fetch(base + urlPath, {
      method,
      headers: {
        ...authHeaders,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  } catch (err) {
    console.error(`[upstream] ${method} ${urlPath} failed:`, err.message);
    return { status: 0, data: null };
  }
}

const otpApi = (method, urlPath, body) => upstream(OTP_API_BASE, { 'X-API-Key': OTP_API_KEY }, method, urlPath, body);
const cmpApi = (method, urlPath, body) => upstream(CMP_API_BASE, { 'X-API-Key': CMP_API_KEY }, method, urlPath, body);
const cmsApi = (urlPath, body) =>
  upstream(
    CMS_API_BASE,
    { 'X-API-Key': CMS_API_KEY, 'X-API-Secret': CMS_API_SECRET },
    'POST',
    urlPath,
    body,
    Number(CONSENTS_TIMEOUT_MS),
  );
const cmsAdminApi = (urlPath, body, token) =>
  upstream(CMS_API_BASE, token ? { Authorization: `Bearer ${token}` } : {}, 'POST', urlPath, body);

function relayError(res, { status, data }, label) {
  if (status === 401) {
    console.error(`[${label}] upstream rejected the API key; check server/.env`);
    return res.status(502).json({ error_code: 'CONFIG_ERROR', detail: 'Service is not available' });
  }
  if (!status || !data || typeof data !== 'object') {
    console.error(`[${label}] upstream unavailable (status ${status})`);
    return res.status(502).json({ error_code: 'UPSTREAM_UNAVAILABLE', detail: 'Service is not available' });
  }
  if (data.retry_after_sec) res.set('Retry-After', String(data.retry_after_sec));
  return res.status(status).json({
    error_code: data.error_code ?? null,
    detail: data.detail ?? null,
    attempts_left: data.attempts_left ?? null,
    retry_after_sec: data.retry_after_sec ?? null,
  });
}

const sessions = new Map();

function readCookie(req, name) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function getSession(req) {
  const sid = readCookie(req, SESSION_COOKIE);
  const session = sid && sessions.get(sid);
  if (!session) return undefined;
  if (session.expiresAt < Date.now()) {
    sessions.delete(sid);
    return undefined;
  }
  return { sid, session };
}

function startSession(res, data) {
  const sid = crypto.randomBytes(32).toString('base64url');
  sessions.set(sid, { ...data, expiresAt: Date.now() + SESSION_TTL_MS });
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: COOKIE_SECURE === 'true',
    sameSite: 'strict',
    path: `${BASE}/api`,
    maxAge: SESSION_TTL_MS,
  });
}

function endSession(req, res) {
  const sid = readCookie(req, SESSION_COOKIE);
  if (sid) sessions.delete(sid);
  res.clearCookie(SESSION_COOKIE, { path: `${BASE}/api` });
}

const hasLiveToken = (s) => !!s.sessionToken && (s.tokenExpiresAt ?? 0) > Date.now();

let lookupsCache = { data: null, expiresAt: 0 };
let appsCache = { data: null, expiresAt: 0 };
const createdByKey = new Map();
const submitsByIp = new Map();
const consentLookups = new Map();
const portalHandoffs = new Map();

function overSubmitLimit(ip) {
  const now = Date.now();
  const recent = (submitsByIp.get(ip) ?? []).filter((t) => now - t < HOUR_MS);
  submitsByIp.set(ip, recent);
  return recent.length >= Number(SUBMITS_PER_IP_PER_HOUR);
}

function takeConsentLookupSlot(keys) {
  const now = Date.now();
  const max = Number(CONSENT_LOOKUPS_PER_10_MIN);
  const recent = keys.map((key) => (consentLookups.get(key) ?? []).filter((t) => now - t < TEN_MIN_MS));
  if (recent.some((times) => times.length >= max)) return false;
  keys.forEach((key, i) => consentLookups.set(key, [...recent[i], now]));
  return true;
}

// A setting that is not a positive number falls back to 20 rather than to no limit.
const portalHandoffLimit = Number(PORTAL_HANDOFFS_PER_10_MIN) > 0 ? Number(PORTAL_HANDOFFS_PER_10_MIN) : 20;

function takePortalHandoffSlot(ip) {
  const now = Date.now();
  const recent = (portalHandoffs.get(ip) ?? []).filter((t) => now - t < TEN_MIN_MS);
  if (recent.length >= portalHandoffLimit) {
    portalHandoffs.set(ip, recent);
    return false;
  }
  portalHandoffs.set(ip, [...recent, now]);
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [sid, s] of sessions) if (s.expiresAt < now) sessions.delete(sid);
  for (const [key, v] of createdByKey) if (v.expiresAt < now) createdByKey.delete(key);
  for (const [ip, times] of submitsByIp) if (!times.some((t) => now - t < HOUR_MS)) submitsByIp.delete(ip);
  for (const [key, times] of consentLookups) if (!times.some((t) => now - t < TEN_MIN_MS)) consentLookups.delete(key);
  for (const [ip, times] of portalHandoffs) if (!times.some((t) => now - t < TEN_MIN_MS)) portalHandoffs.delete(ip);
}, 5 * 60 * 1000).unref();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number.isNaN(Number(TRUST_PROXY)) ? TRUST_PROXY : Number(TRUST_PROXY));
// The app lives under BASE_PATH (e.g. /dprfrm); strip it so routes work with or without nginx removing it
app.use((req, _res, next) => {
  if (BASE && (req.url === BASE || req.url.startsWith(`${BASE}/`) || req.url.startsWith(`${BASE}?`))) {
    req.url = req.url.slice(BASE.length) || '/';
  }
  next();
});
app.use('/api', express.json({ limit: '16kb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const clientIp = (req) => (req.ip ?? '').replace(/^::ffff:/, '').slice(0, 45) || undefined;
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const hashId = (v) => crypto.createHash('sha256').update(v.toLowerCase()).digest('hex').slice(0, 16);

const optStr = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const purposeName = (code) => {
  const words = code.replace(/^purpose_/i, '').replace(/_/g, ' ').trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : code;
};

function toConsents(data) {
  const records = Array.isArray(data?.active_records) ? data.active_records : data ? [data] : [];
  return records.flatMap((record) =>
    (Array.isArray(record?.data_point_consents) ? record.data_point_consents : [])
      .filter((p) => str(p?.data_point_id))
      .map((p) => {
        const granted = p.consent_granted === true;
        const updatedAt = optStr(p.timestamp_updated);
        return {
          consent_id: str(record.id),
          purpose_code: str(p.data_point_id),
          purpose_name: optStr(p.purpose_agreed_to) ?? purposeName(str(p.data_point_id)),
          purpose_description: null,
          data_categories: null,
          consented_at: granted ? updatedAt : null,
          channel: optStr(record.consent_mechanism),
          notice_version: optStr(record.policy_version) ?? optStr(record.policy_id),
          status: granted ? 'ACTIVE' : 'NOT_GIVEN',
          withdrawn_at: null,
        };
      }),
  );
}

app.get('/api/lookups', async (_req, res) => {
  if (lookupsCache.data && lookupsCache.expiresAt > Date.now()) return res.json(lookupsCache.data);
  const result = await cmpApi('GET', '/lookups');
  if (result.status !== 200) return relayError(res, result, 'lookups');
  lookupsCache = { data: result.data, expiresAt: Date.now() + LOOKUPS_TTL_MS };
  res.json(result.data);
});

app.get('/api/apps', async (_req, res) => {
  if (appsCache.data && appsCache.expiresAt > Date.now()) return res.json(appsCache.data);
  if (!CMS_OPERATOR_EMAIL || !CMS_OPERATOR_PASSWORD) {
    console.error('[apps] CMS_OPERATOR_EMAIL and CMS_OPERATOR_PASSWORD are not set; check server/.env');
    return res.status(502).json({ error_code: 'CONFIG_ERROR', detail: 'Service is not available' });
  }

  const login = await cmsAdminApi('/api/v1/admin/operator', {
    _func: 'login',
    identifier: CMS_OPERATOR_EMAIL,
    password: CMS_OPERATOR_PASSWORD,
  });
  const { success, token, fiduciary_id, mfa_required } = login.data ?? {};
  if (login.status === 200 && (success !== true || !token || mfa_required)) {
    console.error('[apps] CMS operator login failed; check CMS_OPERATOR_EMAIL / CMS_OPERATOR_PASSWORD');
    return res.status(502).json({ error_code: 'CONFIG_ERROR', detail: 'Service is not available' });
  }
  if (login.status !== 200) return relayError(res, login, 'apps/login');

  const result = await cmsAdminApi(
    '/api/v1/admin/app',
    { _func: 'list_apps', fiduciary_id, search: '', status: 'ACTIVE', page: 1, limit: 100 },
    token,
  );
  if (result.status !== 200 || !Array.isArray(result.data)) return relayError(res, result, 'apps/list');

  const apps = result.data
    .filter((a) => a?.status === 'ACTIVE' && str(a.app_id) && str(a.name))
    .map((a) => ({ code: str(a.app_id), display_value: str(a.name) }))
    .sort((a, b) => a.display_value.localeCompare(b.display_value));
  appsCache = { data: apps, expiresAt: Date.now() + APPS_TTL_MS };
  res.json(apps);
});

app.post('/api/otp/send', async (req, res) => {
  const fullName = str(req.body?.full_name);
  const email = str(req.body?.email);
  const result = await otpApi('POST', '/otp/send', { full_name: fullName, email, client_ip: clientIp(req) });
  if (result.status !== 201) return relayError(res, result, 'otp/send');

  endSession(req, res);
  startSession(res, { otpRequestId: result.data.otp_request_id, fullName });
  const { masked_email, expires_in_sec, resend_after_sec, resends_left } = result.data;
  res.status(201).json({ masked_email, expires_in_sec, resend_after_sec, resends_left });
});

app.post('/api/otp/resend', async (req, res) => {
  const current = getSession(req);
  if (!current?.session.otpRequestId) {
    return res.status(404).json({ error_code: 'OTP_REQUEST_NOT_FOUND', detail: 'No OTP request' });
  }
  const result = await otpApi('POST', '/otp/resend', {
    otp_request_id: current.session.otpRequestId,
    client_ip: clientIp(req),
  });
  if (result.status !== 200) return relayError(res, result, 'otp/resend');
  const { masked_email, expires_in_sec, resend_after_sec, resends_left } = result.data;
  res.json({ masked_email, expires_in_sec, resend_after_sec, resends_left });
});

app.post('/api/otp/verify', async (req, res) => {
  const current = getSession(req);
  if (!current?.session.otpRequestId) {
    return res.status(404).json({ error_code: 'OTP_REQUEST_NOT_FOUND', detail: 'No OTP request' });
  }
  const result = await otpApi('POST', '/otp/verify', {
    otp_request_id: current.session.otpRequestId,
    otp: str(req.body?.otp),
    client_ip: clientIp(req),
  });
  if (result.status !== 200) return relayError(res, result, 'otp/verify');

  const { session_token, expires_in_sec, full_name, email } = result.data;
  Object.assign(current.session, {
    sessionToken: session_token,
    tokenExpiresAt: Date.now() + expires_in_sec * 1000,
    fullName: full_name,
    email,
  });
  res.json({ full_name, email });
});

app.get('/api/otp/session', async (req, res) => {
  const current = getSession(req);
  if (!current) return res.json({ state: 'NONE' });
  const { session } = current;

  if (hasLiveToken(session) || session.verifiedEmail) {
    return res.json({ state: 'VERIFIED', full_name: session.fullName, email: session.email });
  }
  if (!session.otpRequestId) return res.json({ state: 'NONE' });

  const result = await otpApi('GET', `/otp/${encodeURIComponent(session.otpRequestId)}`);
  if (result.status === 404) {
    endSession(req, res);
    return res.json({ state: 'NONE' });
  }
  if (result.status !== 200) return relayError(res, result, 'otp/status');
  res.json({ state: 'OTP', full_name: session.fullName, ...result.data });
});

app.delete('/api/otp/session', (req, res) => {
  endSession(req, res);
  res.status(204).end();
});

app.post('/api/consents', async (req, res) => {
  const b = req.body ?? {};
  const source = b.source === 'APP' ? 'APP' : b.source === 'WEB' ? 'WEB' : null;
  const identifier = str(b.identifier);
  const requesterType = str(b.requester_type_code);
  const relation = str(b.relation_code);
  if (!source || !identifier || identifier.length > 254 || !requesterType || !relation) {
    return res.status(400).json({ error_code: 'VALIDATION_ERROR', detail: 'Invalid request' });
  }

  const current = getSession(req);
  if (source === 'WEB' && !(current && (hasLiveToken(current.session) || current.session.verifiedEmail))) {
    return res.status(401).json({ error_code: 'SESSION_INVALID', detail: 'Email not verified' });
  }

  const ip = clientIp(req) ?? 'unknown';
  if (!takeConsentLookupSlot([`ip:${ip}`, ...(current ? [`sid:${current.sid}`] : [])])) {
    return res.status(429).json({ error_code: 'RATE_LIMITED', detail: 'Too many requests' });
  }

  let linked = false;
  const identifierType = requesterType === PATIENT_CODE ? 'OPENMRS_ID' : 'EMAIL';
  if (source === 'WEB') {
    const email = current.session.verifiedEmail ?? current.session.email ?? '';
    linked =
      relation === SELF_CODE &&
      identifierType === 'EMAIL' &&
      !!email &&
      identifier.toLowerCase() === email.toLowerCase();
  }

  console.log(
    `[audit] consents source=${source} id=${hashId(identifier)} linked=${linked ? 'yes' : 'no'} at=${new Date().toISOString()}`,
  );
  if (!linked) return res.json({ linked: false });

  if (!CMS_API_KEY || !CMS_API_SECRET) {
    console.error('[consents] CMS_API_KEY and CMS_API_SECRET are not set; check server/.env');
    return res.status(502).json({ error_code: 'CONFIG_ERROR', detail: 'Service is not available' });
  }
  const result = await cmsApi('/api/v1/client/consent/get_active_consent', { user_id: identifier });
  if (result.status === 404) return res.json({ linked: true, consents: [] });
  if (result.status !== 200) return relayError(res, result, 'consents');
  res.json({ linked: true, consents: toConsents(result.data) });
});

app.post('/api/requests', async (req, res) => {
  const b = req.body ?? {};
  const idempotencyKey = str(b.idempotency_key);
  const source = b.source === 'APP' ? 'APP' : b.source === 'WEB' ? 'WEB' : null;
  if (!idempotencyKey || idempotencyKey.length > 64 || !source) {
    return res.status(400).json({ error_code: 'VALIDATION_ERROR', detail: 'Invalid request' });
  }

  const previous = createdByKey.get(idempotencyKey);
  if (previous) return res.status(201).json(previous.body);

  const ip = clientIp(req) ?? 'unknown';
  if (overSubmitLimit(ip)) {
    return res.status(429).json({ error_code: 'RATE_LIMITED', detail: 'Too many requests' });
  }

  let verifiedEmail;
  const current = getSession(req);
  if (source === 'WEB') {
    if (!current) return res.status(401).json({ error_code: 'SESSION_INVALID', detail: 'Email not verified' });
    const { session } = current;
    if (!session.verifiedEmail) {
      if (!session.sessionToken) {
        return res.status(401).json({ error_code: 'SESSION_INVALID', detail: 'Email not verified' });
      }
      const check = await otpApi('POST', '/otp/session/validate', { session_token: session.sessionToken });
      if (check.status !== 200 || !check.data?.valid) return relayError(res, check, 'otp/session/validate');
      session.verifiedEmail = check.data.email;
      session.sessionToken = undefined;
    }
    verifiedEmail = session.verifiedEmail;
  }

  submitsByIp.get(ip).push(Date.now());

  const result = await cmpApi('POST', '/requests', {
    idempotency_key: idempotencyKey,
    full_name: str(b.full_name),
    identifier: str(b.identifier),
    requester_type_code: str(b.requester_type_code),
    right_code: str(b.right_code),
    request_details: typeof b.request_details === 'string' ? b.request_details : '',
    relation_code: str(b.relation_code),
    source,
    ...(verifiedEmail ? { verified_email: verifiedEmail } : {}),
    client_ip: clientIp(req),
  });
  if (result.status !== 201) return relayError(res, result, 'requests');

  const body = { request_id: result.data.request_id, request_ref: result.data.request_ref };
  createdByKey.set(idempotencyKey, { body, expiresAt: Date.now() + 24 * HOUR_MS });
  res.status(201).json(body);
});

// A principal already logged in on the privacy dashboard (/rights) is handed over
// with their login token; see portal-session.js for the rule and the answers.
const portalHandoffAllowDummy = allowDummyFromEnv(PORTAL_HANDOFF_ALLOW_DUMMY);
if (portalHandoffAllowDummy) {
  console.warn(
    '[warn] PORTAL_HANDOFF_ALLOW_DUMMY is on: dummy dashboard logins skip the email OTP. Test servers only.',
  );
}
app.post(
  '/api/session/portal',
  createPortalSessionHandler({
    askCmp: (token) => cmsAdminApi('/api/v1/client/principal', { _func: 'get_principal_identity' }, token),
    allowDummy: portalHandoffAllowDummy,
    getSession,
    startSession,
    endSession,
    takeSlot: takePortalHandoffSlot,
    clientIp,
    hashId,
    log: (event, fields) =>
      console.log(
        `[audit] ${event} ${Object.entries(fields)
          .map(([key, value]) => `${key}=${value}`)
          .join(' ')} at=${new Date().toISOString()}`,
      ),
  }),
);

app.use('/api', (_req, res) => res.status(404).json({ error_code: 'NOT_FOUND', detail: 'Not found' }));

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.listen(Number(PORT), () => console.log(`DPR server listening on http://localhost:${PORT}`));
