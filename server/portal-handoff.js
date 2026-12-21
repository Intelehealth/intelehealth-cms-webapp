// The rule for taking over a login made on the privacy dashboard (/rights).
//
// The form's own email OTP is its only identity check. It may be skipped only
// when the dashboard login proved the same thing: that the person can read the
// mailbox. That is a login in EMAIL_OTP mode whose id is an email address.
// A DUMMY_OTP login proves nothing and is accepted only on a test server, with
// PORTAL_HANDOFF_ALLOW_DUMMY=true.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Same limits as the OTP API: 254 characters overall, 64 before the @.
function asEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  if (email.slice(0, email.indexOf('@')).length > 64) return null;
  return email;
}

export function allowDummyFromEnv(value) {
  return value === 'true';
}

// identity: the CMP's answer to get_principal_identity, or whatever came back.
export function decideHandoff(identity, allowDummy) {
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) return { verified: false };
  const method = identity.login_method;
  const viaDummy = method === 'DUMMY_OTP';
  if (method !== 'EMAIL_OTP' && !(viaDummy && allowDummy === true)) return { verified: false };
  const email = asEmail(identity.user_id);
  if (!email) return { verified: false };
  return { verified: true, email, viaDummy };
}
