import assert from 'node:assert/strict';
import test from 'node:test';
import { allowDummyFromEnv, decideHandoff } from './portal-handoff.js';

const id = (over = {}) => ({ user_id: 'asha@example.com', fiduciary_id: 'f-1', login_method: 'EMAIL_OTP', ...over });

test('email OTP login with an email id is verified', () => {
  assert.deepEqual(decideHandoff(id(), false), { verified: true, email: 'asha@example.com', viaDummy: false });
});

test('the verified email is lower-cased and trimmed', () => {
  assert.equal(decideHandoff(id({ user_id: ' Asha@Example.com ' }), false).email, 'asha@example.com');
});

test('a dummy login is refused with the switch off', () => {
  assert.deepEqual(decideHandoff(id({ login_method: 'DUMMY_OTP' }), false), { verified: false });
});

test('a dummy login is verified with the switch on, and marked', () => {
  assert.deepEqual(decideHandoff(id({ login_method: 'DUMMY_OTP' }), true), {
    verified: true,
    email: 'asha@example.com',
    viaDummy: true,
  });
});

for (const method of ['MOBILE_OTP', 'UNKNOWN', '', undefined, 'email_otp']) {
  test(`login method ${String(method)} is refused even with the switch on`, () => {
    assert.deepEqual(decideHandoff(id({ login_method: method }), true), { verified: false });
  });
}

for (const userId of ['+919876543210', 'OPENMRS-123', '', 'a@b', 'a b@c.org', 'x'.repeat(250) + '@e.org', 42, null, 'as\u212Aa@example.com', 'ásha@example.com']) {
  test(`id ${JSON.stringify(userId).slice(0, 24)} is not an email and is refused`, () => {
    assert.deepEqual(decideHandoff(id({ user_id: userId }), true), { verified: false });
  });
}

for (const identity of [null, undefined, 'x', [], {}]) {
  test(`identity ${JSON.stringify(identity)} is refused`, () => {
    assert.deepEqual(decideHandoff(identity, true), { verified: false });
  });
}

test('only the exact string true turns the switch on', () => {
  assert.equal(allowDummyFromEnv('true'), true);
  for (const v of [undefined, '', 'false', 'TRUE', '1', 'yes']) assert.equal(allowDummyFromEnv(v), false);
});
