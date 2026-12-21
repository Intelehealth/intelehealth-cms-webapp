import assert from 'node:assert/strict';
import test from 'node:test';
import { createPortalSessionHandler } from './portal-session.js';

function setup(over = {}) {
  const calls = { asked: [], started: [], ended: 0, logs: [] };
  const handler = createPortalSessionHandler({
    askCmp: async (token) => {
      calls.asked.push(token);
      return (
        over.cmp ?? { status: 200, data: { user_id: 'Asha@Example.com', fiduciary_id: 'f', login_method: 'EMAIL_OTP' } }
      );
    },
    allowDummy: over.allowDummy ?? false,
    getSession: () => over.session,
    startSession: (_res, data) => calls.started.push(data),
    endSession: () => {
      calls.ended += 1;
    },
    takeSlot: () => over.slot ?? true,
    clientIp: () => '203.0.113.7',
    hashId: (value) => `hash(${value.length})`,
    log: (event, fields) => calls.logs.push({ event, ...fields }),
  });
  const res = {
    code: 200,
    body: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  return { calls, res, run: (body) => handler({ body }, res) };
}

test('a verified login starts a verified session and replaces any old one', async () => {
  const t = setup();
  await t.run({ token: 'tok' });
  assert.deepEqual([t.res.code, t.res.body], [200, { verified: true }]);
  assert.deepEqual(t.calls.asked, ['tok']);
  assert.equal(t.calls.ended, 1);
  assert.deepEqual(t.calls.started, [{ verifiedEmail: 'asha@example.com', email: 'asha@example.com', fullName: '' }]);
});

test('a refused login leaves the same person\'s existing session alone', async () => {
  const t = setup({
    session: { session: { verifiedEmail: 'a@b.org' } },
    cmp: { status: 200, data: { user_id: 'A@B.org', login_method: 'DUMMY_OTP' } },
  });
  await t.run({ token: 'tok' });
  assert.deepEqual([t.res.code, t.res.body], [200, { verified: false }]);
  assert.equal(t.calls.ended, 0);
  assert.deepEqual(t.calls.started, []);
});

for (const cmp of [
  { status: 401, data: null },
  { status: 0, data: null },
  { status: 503, data: null },
  { status: 200, data: null },
]) {
  test(`CMP answering ${cmp.status} with ${JSON.stringify(cmp.data)} is not verified`, async () => {
    const t = setup({ cmp });
    await t.run({ token: 'tok' });
    assert.deepEqual([t.res.code, t.res.body], [200, { verified: false }]);
    assert.deepEqual(t.calls.started, []);
    assert.equal(t.calls.ended, 0);
  });
}

for (const body of [undefined, {}, { token: '' }, { token: '   ' }, { token: 42 }, { token: 'x'.repeat(4097) }]) {
  test(`body ${String(JSON.stringify(body)).slice(0, 30)} is refused without asking the CMP`, async () => {
    const t = setup();
    await t.run(body);
    assert.deepEqual([t.res.code, t.res.body], [200, { verified: false }]);
    assert.deepEqual(t.calls.asked, []);
  });
}

test('a refused login ends a session that belongs to someone else', async () => {
  // Shared computer: A verified here earlier; B, logged in on the dashboard by a
  // method that does not skip the OTP, must not land in A's session.
  for (const existing of [{ verifiedEmail: 'a@b.org' }, { email: 'a@b.org', sessionToken: 't' }]) {
    const t = setup({
      session: { session: existing },
      cmp: { status: 200, data: { user_id: '+919876543210', login_method: 'MOBILE_OTP' } },
    });
    await t.run({ token: 'tok' });
    assert.deepEqual(t.res.body, { verified: false });
    assert.equal(t.calls.ended, 1);
    assert.deepEqual(t.calls.started, []);
  }
});

test('when the CMP names nobody an existing session is kept', async () => {
  const t = setup({ session: { session: { verifiedEmail: 'a@b.org' } }, cmp: { status: 401, data: null } });
  await t.run({ token: 'tok' });
  assert.equal(t.calls.ended, 0);
});

for (const token of ['x\n[audit] audit_portal_handoff verified=true', 'a\u0000b', 'a b', 'tök', 'a"b']) {
  test(`token ${JSON.stringify(token).slice(0, 20)} is not shaped like a token and never leaves the server`, async () => {
    const t = setup();
    await t.run({ token });
    assert.deepEqual(t.res.body, { verified: false });
    assert.deepEqual(t.calls.asked, []);
    assert.ok(!JSON.stringify(t.calls.logs).includes('audit_portal_handoff verified=true'));
  });
}

test('the token is sent to the CMP trimmed', async () => {
  const t = setup();
  await t.run({ token: '  tok  ' });
  assert.deepEqual(t.calls.asked, ['tok']);
});

test('over the limit is a 429 and the CMP is not asked', async () => {
  const t = setup({ slot: false });
  await t.run({ token: 'tok' });
  assert.equal(t.res.code, 429);
  assert.equal(t.res.body.error_code, 'RATE_LIMITED');
  assert.deepEqual(t.calls.asked, []);
});

test('the switch lets a dummy login through and the audit line says so', async () => {
  const t = setup({ allowDummy: true, cmp: { status: 200, data: { user_id: 'a@b.org', login_method: 'DUMMY_OTP' } } });
  await t.run({ token: 'tok' });
  assert.deepEqual(t.res.body, { verified: true });
  assert.equal(t.calls.logs.at(-1).via_dummy, true);
});

test('a refusal is logged with its reason', async () => {
  const t = setup({ cmp: { status: 401, data: null } });
  await t.run({ token: 'tok' });
  assert.deepEqual(t.calls.logs.at(-1), { event: 'audit_portal_handoff', verified: false, reason: 'cmp_status_401' });
});

test('no log line carries the token or the email', async () => {
  const t = setup();
  await t.run({ token: 'secret-token-value' });
  const text = JSON.stringify(t.calls.logs);
  assert.ok(!text.includes('secret-token-value'));
  assert.ok(!text.toLowerCase().includes('asha@example.com'));
});

test('an error while asking the CMP is not verified and does not escape', async () => {
  const calls = [];
  const handler = createPortalSessionHandler({
    askCmp: async () => {
      throw new Error('boom');
    },
    allowDummy: false,
    getSession: () => undefined,
    startSession: () => calls.push('started'),
    endSession: () => calls.push('ended'),
    takeSlot: () => true,
    clientIp: () => undefined,
    hashId: (v) => v,
    log: () => {},
  });
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ body: { token: 'tok' } }, res);
  assert.deepEqual([res.code, res.body, calls], [200, { verified: false }, []]);
});
