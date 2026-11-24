import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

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
} = process.env;

if (!CMP_API_KEY || !OTP_API_KEY) {
  console.error('CMP_API_KEY and OTP_API_KEY must be set (see server/.env.example).');
  process.exit(1);
}

const SESSION_COOKIE = 'dpr_sid';
const SESSION_TTL_MS = 60 * 60 * 1000;
const LOOKUPS_TTL_MS = 5 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

async function upstream(base, apiKey, method, urlPath, body) {
  try {
    const res = await fetch(base + urlPath, {
      method,
      headers: {
        'X-API-Key': apiKey,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(Number(UPSTREAM_TIMEOUT_MS)),
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  } catch (err) {
    console.error(`[upstream] ${method} ${urlPath} failed:`, err.message);
    return { status: 0, data: null };
  }
}

const otpApi = (method, urlPath, body) => upstream(OTP_API_BASE, OTP_API_KEY, method, urlPath, body);
const cmpApi = (method, urlPath, body) => upstream(CMP_API_BASE, CMP_API_KEY, method, urlPath, body);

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
    path: '/api',
    maxAge: SESSION_TTL_MS,
  });
}

function endSession(req, res) {
  const sid = readCookie(req, SESSION_COOKIE);
  if (sid) sessions.delete(sid);
  res.clearCookie(SESSION_COOKIE, { path: '/api' });
}

const hasLiveToken = (s) => !!s.sessionToken && (s.tokenExpiresAt ?? 0) > Date.now();

let lookupsCache = { data: null, expiresAt: 0 };
const createdByKey = new Map();
const submitsByIp = new Map();

function overSubmitLimit(ip) {
  const now = Date.now();
  const recent = (submitsByIp.get(ip) ?? []).filter((t) => now - t < HOUR_MS);
  submitsByIp.set(ip, recent);
  return recent.length >= Number(SUBMITS_PER_IP_PER_HOUR);
}

setInterval(() => {
  const now = Date.now();
  for (const [sid, s] of sessions) if (s.expiresAt < now) sessions.delete(sid);
  for (const [key, v] of createdByKey) if (v.expiresAt < now) createdByKey.delete(key);
  for (const [ip, times] of submitsByIp) if (!times.some((t) => now - t < HOUR_MS)) submitsByIp.delete(ip);
}, 5 * 60 * 1000).unref();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number.isNaN(Number(TRUST_PROXY)) ? TRUST_PROXY : Number(TRUST_PROXY));
app.use('/api', express.json({ limit: '16kb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const clientIp = (req) => (req.ip ?? '').replace(/^::ffff:/, '').slice(0, 45) || undefined;
const str = (v) => (typeof v === 'string' ? v.trim() : '');

app.get('/api/lookups', async (_req, res) => {
  if (lookupsCache.data && lookupsCache.expiresAt > Date.now()) return res.json(lookupsCache.data);
  const result = await cmpApi('GET', '/lookups');
  if (result.status !== 200) return relayError(res, result, 'lookups');
  lookupsCache = { data: result.data, expiresAt: Date.now() + LOOKUPS_TTL_MS };
  res.json(result.data);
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
  if (source === 'WEB') endSession(req, res);
  res.status(201).json(body);
});

app.use('/api', (_req, res) => res.status(404).json({ error_code: 'NOT_FOUND', detail: 'Not found' }));

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.listen(Number(PORT), () => console.log(`DPR server listening on http://localhost:${PORT}`));
