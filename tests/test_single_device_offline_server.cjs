'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

async function freePort() {
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); });
  });
}
async function call(base, route, { method = 'GET', token = '', bearer = '', body } = {}) {
  const headers = {};
  if (token) headers['X-Device-Token'] = token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}

(async () => {
  const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
  const native = fs.readFileSync(path.join(__dirname, '../native/server/PosMiniServerPlugin.java'), 'utf8');
  assert.match(app, /url:'http:\/\/127\.0\.0\.1:'/,
    'Server workspace must send its internal cashier API calls to loopback, not the LAN address');
  assert.doesNotMatch(native, /Build\.VERSION\.SDK_INT\s*<\s*28/,
    'Android Server plugin must not reject Android 7/8');
  assert.match(native, /new ServerSocket\(0, 50, InetAddress\.getByName\(\"127\.0\.0\.1\"\)\)/,
    'Android Server provides a private embedded loopback socket for its own cashier');
  assert.match(native, /serverSocket\.bind\(new InetSocketAddress\(InetAddress\.getByName\(\"0\.0\.0\.0\"\), requestedPort\), 50\)/,
    'Optional Android LAN listener accepts connections on Wi-Fi/hotspot interfaces');

  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-single-offline-'));
  const server = new PosMiniLocalServer({ userDataPath });
  try {
    const port = await freePort();
    await server.start(port);
    const base = `http://127.0.0.1:${port}`; // only loopback; no LAN or internet calls
    assert.equal((await call(base, '/api/v1/health')).json.ok, true);

    const terminal = await server.terminalCredentials();
    await server.setEmployees([{ nik: 'OWNER01', name: 'Kasir Server', pin: '1234', active: true }]);
    await server.setMasterData({ products: [{ id: 'P1', name: 'Produk Lokal', stock: 4, locations: [{ rackId: 'RAK-01', qty: 4 }] }] });

    const login = await call(base, '/api/v1/auth/login', {
      method: 'POST', token: terminal.deviceToken, body: { nik: 'OWNER01', pin: '1234' }
    });
    assert.equal(login.json.ok, true, 'Server device can authenticate its own cashier locally');

    const shift = { id: 'SHIFT-LOCAL-1', nik: 'OWNER01', deviceId: terminal.deviceId, openedAt: Date.now(), openingCash: 50000 };
    const opened = await call(base, '/api/v1/shifts/open', {
      method: 'POST', token: terminal.deviceToken, bearer: login.json.sessionToken, body: { shift }
    });
    assert.equal(opened.json.ok, true, 'local cashier shift opens without any paired device');

    const sale = { id: 'TX-LOCAL-1', clientTransactionId: 'TX-LOCAL-1', sessionId: shift.id, nik: 'OWNER01', total: 20000, cost: 10000, items: [{ id: 'P1', name: 'Produk Lokal', qty: 2, price: 10000 }] };
    const accepted = await call(base, '/api/v1/transactions/checkout', {
      method: 'POST', token: terminal.deviceToken, bearer: login.json.sessionToken, body: { sale }
    });
    assert.equal(accepted.json.ok, true, 'local offline sale commits');
    assert.equal(accepted.json.products[0].stock, 2, 'local stock is validated and decremented');
    const duplicate = await call(base, '/api/v1/transactions/checkout', {
      method: 'POST', token: terminal.deviceToken, bearer: login.json.sessionToken, body: { sale }
    });
    assert.equal(duplicate.json.duplicate, true, 'retry cannot decrement stock twice');
    assert.equal(server.getSnapshot().sales.length, 1, 'sale is stored once');
    assert.equal(server.db.devices.length, 1, 'only the Server local terminal is registered; no second device is required');

    console.log('PASS: standalone Server works through loopback with no paired Kasir device or external network dependency.');
  } finally {
    await server.stop();
    fs.rmSync(userDataPath, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
