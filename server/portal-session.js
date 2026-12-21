// POST /api/session/portal
//
// The privacy dashboard (/rights) hands over the login token of a principal who
// is already logged in there. We ask the CMP whose token it is and, when the
// rule in portal-handoff.js is met, start the same session an emailed OTP would
// have started, so the page skips its login screen.
//
// Every refusal answers 200 {"verified": false}: the caller opens the form
// either way, and the form then shows its usual login. The token is passed to
// the CMP and nowhere else: not logged, not kept in the session.

import { decideHandoff } from './portal-handoff.js';

const MAX_TOKEN_LENGTH = 4096;
// A JWT: three base64url parts joined by dots. Anything else never leaves this
// server: a line break in it would end up in an error log through the
// Authorization header, which is how a caller could write lines into the log.
const TOKEN_RE = /^[A-Za-z0-9._-]+$/;

export function createPortalSessionHandler({
  askCmp,
  allowDummy,
  getSession,
  startSession,
  endSession,
  takeSlot,
  clientIp,
  hashId,
  log,
}) {
  const refuse = (res, reason) => {
    if (reason) log('audit_portal_handoff', { verified: false, reason });
    res.json({ verified: false });
  };

  return async function portalSession(req, res) {
    if (!takeSlot(clientIp(req) ?? 'unknown')) {
      res.status(429).json({ error_code: 'RATE_LIMITED', detail: 'Too many requests' });
      return;
    }

    const raw = req.body?.token;
    const token = typeof raw === 'string' ? raw.trim() : '';
    if (!token || token.length > MAX_TOKEN_LENGTH || !TOKEN_RE.test(token)) return refuse(res);

    let answer;
    try {
      answer = await askCmp(token);
    } catch {
      return refuse(res, 'cmp_error');
    }
    if (answer?.status !== 200) return refuse(res, `cmp_status_${answer?.status ?? 0}`);

    const decision = decideHandoff(answer.data, allowDummy);
    if (!decision.verified) {
      // A refusal must not cost a person the session they verified by OTP. But on a
      // shared computer the session may be someone else's: when the CMP names a
      // principal and the session here belongs to another email, end it, or the
      // person just handed over would land in that other person's form.
      const current = getSession(req)?.session;
      const held = current?.verifiedEmail ?? current?.email;
      const named = answer.data?.user_id;
      if (held && typeof named === 'string' && named.trim().toLowerCase() !== String(held).toLowerCase()) {
        endSession(req, res);
      }
      return refuse(res, 'rule');
    }

    endSession(req, res);
    startSession(res, { verifiedEmail: decision.email, email: decision.email, fullName: '' });
    log('audit_portal_handoff', { verified: true, id_hash: hashId(decision.email), via_dummy: decision.viaDummy });
    res.json({ verified: true });
  };
}
