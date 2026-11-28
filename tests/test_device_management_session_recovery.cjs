'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

async function freePort() {
  return await new Promise((resolve, reject) => {
    const s = net.createServer(); s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); });
  });
}
async function call(base, route, { method = 'GET', token = '', bearer = '', body } = {}) {
  const headers = {};
  if (token) headers['X-Device-Token'] = token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = {}; try { json = await response.json(); } catch {}
  return { status: response.status, json };
}

(async () => {
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
  const native = fs.readFileSync(path.join(root, 'native/server/PosMiniServerPlugin.java'), 'utf8');
  assert.match(app, /setInterval\(runPOSBackgroundSync,5000\)/, 'background refresh remains every five seconds');
  assert.match(app, /function isPOSBackgroundSyncBusy\(\)[\s\S]*?posMiniCheckoutBusy[\s\S]*?posMiniPendingSyncRunning[\s\S]*?modalRoot \.modal/, 'background sync defers during checkout and modal interaction');
  assert.doesNotMatch(app, /activePromo\(prod\|\|\{\}\);if\(promo\)receiptLines\.push[\s\S]{0,120}Promo:/, 'receipt text no longer inserts current promotion names');
  assert.match(app, /function restoreShiftServerSession\(/, 're-authentication modal exists for a restored shift without its token');
  assert.match(app, /restoreShiftServerSession\(activeSession,'mengonfirmasi pembayaran'\)/, 'checkout recovers an expired or missing session and retries');
  assert.match(app, /restoreShiftServerSession\(s,'menutup shift dan mencatat setoran kasir'\)/, 'close shift can recover a lost session');
  assert.match(app, /data-rename-device=/, 'connected device rows expose rename action');
  assert.match(app, /data-remove-device=/, 'connected device rows expose remove action');
  assert.match(native, /\/api\/v1\/devices\/rename/, 'Android Server exposes device rename endpoint');
  assert.match(native, /\/api\/v1\/devices\/remove/, 'Android Server exposes device removal endpoint');

  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-device-session-'));
  const server = new PosMiniLocalServer({ userDataPath });
  try {
    const port = await freePort(); await server.start(port);
    const base = `http://127.0.0.1:${port}`;
    const terminal = await server.terminalCredentials();
    await server.setEmployees([{ nik: 'KASIR01', name: 'Kasir Uji', pin: '4321', active: true }]);
    await server.setMasterData({ products: [{ id: 'P1', name: 'Produk Uji', stock: 10, locations: [{ rackId: 'RAK-01', qty: 10 }] }] });

    const pair = await server.createPairingCode();
    const claim = await call(base, '/api/v1/pair/claim', { method: 'POST', body: { pairingCode: pair.pairingCode, deviceName: 'Kasir HP Lama' } });
    assert.equal(claim.json.ok, true, 'second terminal can pair');
    const deviceToken = claim.json.deviceToken, deviceId = claim.json.deviceId;

    const unauthorizedList = await call(base, '/api/v1/devices');
    assert.equal(unauthorizedList.status, 401, 'device list is protected from non-Server clients');
    const listed = await call(base, '/api/v1/devices', { token: terminal.deviceToken });
    assert.equal(listed.json.devices.length, 1, 'Server sees one paired Kasir device');

    const renamed = await call(base, '/api/v1/devices/rename', { method: 'POST', token: terminal.deviceToken, body: { deviceId, deviceName: 'Kasir Depan' } });
    assert.equal(renamed.json.ok, true, 'Server can rename a paired device');
    assert.equal((await call(base, '/api/v1/devices', { token: terminal.deviceToken })).json.devices[0].deviceName, 'Kasir Depan');

    const login1 = await call(base, '/api/v1/auth/login', { method: 'POST', token: deviceToken, body: { nik: 'KASIR01', pin: '4321' } });
    assert.equal(login1.json.ok, true);
    const shift = { id: 'SHIFT-RESTORE-1', nik: 'KASIR01', deviceId, openingCash: 50000, openedAt: Date.now() };
    const opened = await call(base, '/api/v1/shifts/open', { method: 'POST', token: deviceToken, bearer: login1.json.sessionToken, body: { shift } });
    assert.equal(opened.json.ok, true);
    assert.equal('serverSessionToken' in server.getSnapshot().shifts[0].opened, false, 'Server snapshot intentionally does not persist raw session tokens');

    const blockedRemove = await call(base, '/api/v1/devices/remove', { method: 'POST', token: terminal.deviceToken, body: { deviceId } });
    assert.equal(blockedRemove.status, 409, 'active shift prevents removal of its terminal');

    // Simulate a restored local shift whose browser storage lost the raw session token.
    const login2 = await call(base, '/api/v1/auth/login', { method: 'POST', token: deviceToken, body: { nik: 'KASIR01', pin: '4321' } });
    assert.equal(login2.json.ok, true, 'same trusted device can reauthenticate the same cashier');
    const resumed = await call(base, '/api/v1/shifts/open', { method: 'POST', token: deviceToken, bearer: login2.json.sessionToken, body: { shift } });
    assert.equal(resumed.json.ok, true, 'same active shift can be resumed after token recovery');
    const sale = { id: 'TX-RESTORE-1', clientTransactionId: 'TX-RESTORE-1', sessionId: shift.id, nik: 'KASIR01', total: 20000, items: [{ id: 'P1', name: 'Produk Uji', qty: 2, price: 10000 }] };
    const accepted = await call(base, '/api/v1/transactions/checkout', { method: 'POST', token: deviceToken, bearer: login2.json.sessionToken, body: { sale } });
    assert.equal(accepted.json.ok, true, 'payment works with the recovered token');
    assert.equal(accepted.json.products[0].stock, 8, 'stock is decremented exactly once');

    const close = await call(base, '/api/v1/shifts/close', { method: 'POST', token: deviceToken, bearer: login2.json.sessionToken, body: { shift: { ...shift, closed: true } } });
    assert.equal(close.json.ok, true, 'cashier shift can be closed and session released');
    const removed = await call(base, '/api/v1/devices/remove', { method: 'POST', token: terminal.deviceToken, body: { deviceId } });
    assert.equal(removed.json.ok, true, 'idle device can be removed');
    assert.equal((await call(base, '/api/v1/devices', { token: terminal.deviceToken })).json.devices.length, 0, 'removed device disappears from list');
    const heartbeat = await call(base, '/api/v1/devices/heartbeat', { method: 'POST', token: deviceToken, body: {} });
    assert.equal(heartbeat.status, 403, 'removed device token is revoked');

    console.log('PASS: device rename/removal, active-shift safety, session recovery, payment retry path, and shift close API.');
  } finally {
    await server.stop(); fs.rmSync(userDataPath, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
