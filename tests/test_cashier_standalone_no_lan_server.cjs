'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

async function reservePort() {
  return await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once('error', reject);
    socket.listen(0, '0.0.0.0', () => {
      const port = socket.address().port;
      socket.close(() => resolve(port));
    });
  });
}
async function request(base, route, { method = 'GET', token = '', bearer = '', body } = {}) {
  const headers = {};
  if (token) headers['X-Device-Token'] = token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}

(async () => {
  const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
  const bridge = fs.readFileSync(path.join(__dirname, '../www/posmini-server-bridge.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '../electron/preload.cjs'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const native = fs.readFileSync(path.join(__dirname, '../native/server/PosMiniServerPlugin.java'), 'utf8');
  const localSource = fs.readFileSync(path.join(__dirname, '../electron/local-server.cjs'), 'utf8');

  assert.match(app, /startLocal\(\)/, 'same-device cashier must start a private local API, not the LAN Server');
  assert.doesNotMatch(app, /if\(localStorage\.getItem\('umkm_workspace_mode'\)==='server'\)setTimeout\(async\(\)=>\{try\{await ensureServerTerminalContext\(\)/,
    'application startup must not auto-start any Server listener');
  assert.match(bridge, /startLocalServer/, 'Capacitor bridge exposes private local API');
  assert.match(preload, /posmini-server:start-local/, 'Electron preload exposes private local API');
  assert.match(main, /localServer\.startLocal\(\)/, 'Electron IPC starts private local API');
  assert.match(localSource, /server\.listen\(port, host/, 'local and LAN listeners use an explicit bind address');
  assert.match(localSource, /this\.listen\(server, 0, '127\.0\.0\.1'\)/, 'private local API binds loopback on a free ephemeral port');
  assert.match(native, /new ServerSocket\(0, 50, InetAddress\.getByName\("127\.0\.0\.1"\)\)/,
    'Android private local API binds only loopback and uses an ephemeral port');
  assert.match(native, /r\.put\("running", running\).*r\.put\("localRunning", localRunning\)/,
    'Android status distinguishes the LAN Server from private local cashier API');

  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'umkm-cashier-standalone-'));
  const appServer = new PosMiniLocalServer({ userDataPath });
  const blocker = net.createServer();
  try {
    const occupiedPort = await reservePort();
    await new Promise((resolve, reject) => {
      blocker.once('error', reject);
      blocker.listen(occupiedPort, '0.0.0.0', resolve);
    });

    const [local, concurrentLocal] = await Promise.all([appServer.startLocal(), appServer.startLocal()]);
    assert.equal(local.localPort, concurrentLocal.localPort, 'concurrent startup requests reuse one private listener');
    assert.equal(local.localRunning, true, 'private local cashier API starts');
    assert.equal(local.running, false, 'LAN Server remains stopped');
    assert.notEqual(local.localPort, occupiedPort, 'private local API does not depend on occupied LAN port');
    assert.equal(appServer.localHttpServer.address().address, '127.0.0.1', 'private API is not exposed to other devices');

    const base = `http://127.0.0.1:${local.localPort}`;
    assert.equal((await request(base, '/api/v1/health')).json.ok, true);

    const terminal = await appServer.terminalCredentials();
    await appServer.setEmployees([{ nik: 'OWNER01', name: 'Kasir Lokal', pin: '1234', active: true }]);
    await appServer.setMasterData({ products: [{ id: 'P1', name: 'Risol Mayo', stock: 5, locations: [{ rackId: 'RAK-01', qty: 5 }] }] });

    const login = await request(base, '/api/v1/auth/login', { method: 'POST', token: terminal.deviceToken, body: { nik: 'OWNER01', pin: '1234' } });
    assert.equal(login.json.ok, true, 'same device can log in without pairing a phone');
    const shift = { id: 'SHIFT-LOCAL-1', nik: 'OWNER01', deviceId: terminal.deviceId, openedAt: Date.now(), openingCash: 50000 };
    const opened = await request(base, '/api/v1/shifts/open', { method: 'POST', token: terminal.deviceToken, bearer: login.json.sessionToken, body: { shift } });
    assert.equal(opened.json.ok, true, 'same device can open cashier shift without LAN Server');
    const sale = { id: 'TX-LOCAL-1', clientTransactionId: 'TX-LOCAL-1', sessionId: shift.id, nik: 'OWNER01', total: 12000, cost: 7000, items: [{ id: 'P1', name: 'Risol Mayo', qty: 2, price: 6000 }] };
    const checkout = await request(base, '/api/v1/transactions/checkout', { method: 'POST', token: terminal.deviceToken, bearer: login.json.sessionToken, body: { sale } });
    assert.equal(checkout.json.ok, true, 'same device can commit sales without paired phones');
    assert.equal(checkout.json.products[0].stock, 3);

    const network = await appServer.start(occupiedPort).catch(error => error);
    assert.match(String(network.message || network), /EADDRINUSE/, 'LAN Server reports its own occupied port without breaking local cashier');
    assert.equal((await request(base, '/api/v1/health')).json.ok, true, 'cashier remains usable after LAN port conflict');
    assert.equal(appServer.status().running, false, 'network Server stays inactive after port conflict');

    const freeLanPort = await reservePort();
    const lan = await appServer.start(freeLanPort);
    assert.equal(lan.running, true, 'LAN Server can be enabled later when desired');
    assert.equal(lan.localRunning, true, 'private cashier API remains available when LAN Server is enabled');
    await appServer.stop();
    assert.equal(appServer.status().running, false, 'user can stop LAN Server');
    assert.equal(appServer.status().localRunning, true, 'stopping LAN Server does not close same-device cashier');
    assert.equal((await request(base, '/api/v1/health')).json.ok, true);

    console.log('PASS: cashier works locally without activating LAN Server or pairing any additional phone; LAN Server can be enabled/stopped independently.');
  } finally {
    try { await appServer.stopAll(); } catch {}
    try { blocker.close(); } catch {}
    fs.rmSync(userDataPath, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
