'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}
async function call(base, route, { method = 'GET', deviceToken = '', bearer = '', body } = {}) {
  const headers = {};
  if (deviceToken) headers['X-Device-Token'] = deviceToken;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = {};
  try { json = await response.json(); } catch {}
  return { status: response.status, json };
}

(async () => {
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
  const native = fs.readFileSync(path.join(root, 'native/server/PosMiniServerPlugin.java'), 'utf8');
  assert.match(app, /api\/v1\/shifts\/status[\s\S]{0,220}shiftId:String\(session\?\.id/);
  assert.match(app, /function reconcileCashierShiftWithServer\([\s\S]*?status\.status!=='open'[\s\S]*?markCashierShiftClosedByServer/);
  assert.match(app, /function markCashierShiftClosedByServer\([\s\S]*?openShiftForm\(\)/);
  assert.doesNotMatch(app.match(/function markCashierShiftClosedByServer\([\s\S]*?\n}\nasync function reconcileCashierShiftWithServer/)?.[0] || '', /Pulihkan Sesi Kasir/);
  assert.match(app, /msg\.type==='shift_closed'\|\|msg\.type==='shift_released'/);
  assert.match(native, /"\/api\/v1\/shifts\/status"/);
  assert.match(native, /private JSONObject shiftStatus\(/);

  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-shift-status-'));
  const server = new PosMiniLocalServer({ userDataPath });
  try {
    const port = await freePort();
    await server.start(port);
    const base = `http://127.0.0.1:${port}`;
    const pairing = await server.createPairingCode();
    const claim = await call(base, '/api/v1/pair/claim', {
      method: 'POST', body: { pairingCode: pairing.pairingCode, deviceName: 'Kasir Status Test' },
    });
    assert.equal(claim.json.ok, true, 'Kasir device pairs successfully');
    const deviceToken = claim.json.deviceToken;
    await server.setEmployees([{ nik: 'KASIR01', name: 'Kasir Uji', pin: '4321', active: true }]);
    const loginReady = await call(base, '/api/v1/auth/login', {
      method: 'POST', deviceToken, body: { nik: 'KASIR01', pin: '4321' },
    });
    assert.equal(loginReady.json.ok, true, 'cashier logs into Server');
    const token = loginReady.json.sessionToken;
    const shift = { id: 'SHIFT-CLOSE-TEST', nik: 'KASIR01', date: '2026-11-23', openingCash: 100000, openedAt: Date.now() };
    const open = await call(base, '/api/v1/shifts/open', {
      method: 'POST', deviceToken, bearer: token, body: { shift },
    });
    assert.equal(open.json.ok, true, 'Server records an open shift');
    const before = await call(base, '/api/v1/shifts/status', {
      method: 'POST', deviceToken, body: { shiftId: shift.id, nik: shift.nik },
    });
    assert.equal(before.json.status, 'open', 'status endpoint reports open before closure');

    const close = await call(base, '/api/v1/shifts/close', {
      method: 'POST', deviceToken, bearer: token, body: { shift: { ...shift, closed: true, closeDate: '2026-11-23' } },
    });
    assert.equal(close.json.ok, true, 'Server closes shift');
    const after = await call(base, '/api/v1/shifts/status', {
      method: 'POST', deviceToken, body: { shiftId: shift.id, nik: shift.nik },
    });
    assert.equal(after.json.found, true);
    assert.equal(after.json.status, 'closed', 'Kasir can detect the Server-closed shift');

    const oldSessionCheckout = await call(base, '/api/v1/transactions/checkout', {
      method: 'POST', deviceToken, bearer: token,
      body: { sale: { id: 'SALE-AFTER-CLOSE', clientTransactionId: 'SALE-AFTER-CLOSE', nik: 'KASIR01', sessionId: shift.id, total: 1000, items: [{ id: 'P1', qty: 1, price: 1000 }] } },
    });
    assert.equal(oldSessionCheckout.status, 401, 'closed-shift session cannot submit a transaction');

    const newLogin = await call(base, '/api/v1/auth/login', {
      method: 'POST', deviceToken, body: { nik: 'KASIR01', pin: '4321' },
    });
    assert.equal(newLogin.json.ok, true, 'cashier can log in again after shift closure');
    const reopenedOldShift = await call(base, '/api/v1/shifts/open', {
      method: 'POST', deviceToken, bearer: newLogin.json.sessionToken, body: { shift },
    });
    assert.equal(reopenedOldShift.status, 409, 'closed shift id cannot be reused');

    const nextShift = { ...shift, id: 'SHIFT-CLOSE-TEST-2', openedAt: Date.now() };
    const openNext = await call(base, '/api/v1/shifts/open', {
      method: 'POST', deviceToken, bearer: newLogin.json.sessionToken, body: { shift: nextShift },
    });
    assert.equal(openNext.json.ok, true, 'fresh login can open a new shift with a new id');

    const invalidClose = await call(base, '/api/v1/shifts/close', {
      method: 'POST', deviceToken, bearer: 'invalid-token', body: { shift: { ...nextShift, closed: true } },
    });
    assert.equal(invalidClose.status, 401, 'invalid session cannot close shift');
    const stillOpen = await call(base, '/api/v1/shifts/status', {
      method: 'POST', deviceToken, body: { shiftId: nextShift.id, nik: nextShift.nik },
    });
    assert.equal(stillOpen.json.status, 'open', 'failed close request does not mutate shift status');

    await server.forceUnlockCashier('KASIR01');
    const released = await call(base, '/api/v1/shifts/status', {
      method: 'POST', deviceToken, body: { shiftId: nextShift.id, nik: nextShift.nik },
    });
    assert.equal(released.json.status, 'released', 'forced Server release is also visible to Kasir');
    console.log('PASS: Server shift status, close detection, forced release, login-again flow, and closed-shift transaction guard.');
  } finally {
    await server.stop();
    fs.rmSync(userDataPath, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
