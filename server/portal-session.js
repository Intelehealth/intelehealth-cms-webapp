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

export function createPortalSessionHandler({
  askCmp,
  allowDummy,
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
    if (!token || token.length > MAX_TOKEN_LENGTH) return refuse(res);

    let answer;
    try {
      answer = await askCmp(token);
    } catch {
      return refuse(res, 'cmp_error');
    }
    if (answer?.status !== 200) return refuse(res, `cmp_status_${answer?.status ?? 0}`);

    const decision = decideHandoff(answer.data, allowDummy);
    // A refusal must not cost the person a session they verified by OTP.
    if (!decision.verified) return refuse(res, 'rule');

    endSession(req, res);
    startSession(res, { verifiedEmail: decision.email, email: decision.email, fullName: '' });
    log('audit_portal_handoff', { verified: true, id_hash: hashId(decision.email), via_dummy: decision.viaDummy });
    res.json({ verified: true });
  };
}
