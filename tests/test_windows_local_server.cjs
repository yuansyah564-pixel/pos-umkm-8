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
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function call(base, route, { method='GET', token='', bearer='', body } = {}) {
  const headers = {};
  if (token) headers['X-Device-Token'] = token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
}

(async () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-win-server-'));
  let server = new PosMiniLocalServer({ userDataPath });
  try {
    const port = await freePort();
    await server.start(port);
    assert.equal(server.httpServer.address().address, '0.0.0.0', 'Server listens on all network interfaces for phone connections');
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await call(base, '/api/v1/health')).json.ok, true, 'health endpoint');

    const serverTerm = await server.terminalCredentials();
    assert.ok(serverTerm.deviceId.startsWith('SERVER-LOCAL-'), 'Server has its own terminal identity');

    await server.setEmployees([
      { nik: 'SERVER01', name: 'Kasir Server', pin: '1111', active: true },
      { nik: 'KASIR01', name: 'Kasir HP 1', pin: '2222', active: true },
      { nik: 'KASIR02', name: 'Kasir HP 2', pin: '3333', active: true },
    ]);
    await server.setMasterData({ products: [{ id: 'P1', name: 'Produk A', sell: 17500, stock: 5, locations: [{ rackId: 'R1', qty: 5 }] }, { id: 'P2', name: 'Produk B', sell: 25000, stock: 5, locations: [{ rackId: 'R1', qty: 5 }] }, { id: 'RAW1', name: 'Sosis', stock: 500, locations: [{ rackId: 'GUD', qty: 500 }] }], categories: ['Umum'] });
    // A master-price update must replace the old selling price while preserving server stock.
    await server.setMasterData({ products: [{ id: 'P1', name: 'Produk A', sell: 17000, stock: 5, locations: [{ rackId: 'R1', qty: 5 }] }, { id: 'P2', name: 'Produk B', sell: 25000, stock: 5, locations: [{ rackId: 'R1', qty: 5 }] }, { id: 'RAW1', name: 'Sosis', stock: 500, locations: [{ rackId: 'GUD', qty: 500 }] }], categories: ['Umum'] });
    const latestPriceProduct = server.getSnapshot().masterData.products.find(p => p.id === 'P1');
    assert.equal(latestPriceProduct.sell, 17000, 'latest selling price is accepted by Server master data');
    assert.equal(latestPriceProduct.stock, 5, 'updating price does not alter server stock');

    const serverLogin = await call(base, '/api/v1/auth/login', { method: 'POST', token: serverTerm.deviceToken, body: { nik: 'SERVER01', pin: '1111' } });
    assert.equal(serverLogin.json.ok, true, 'Server local terminal can log in');
    const serverShift = { id: 'SHIFT-SERVER', nik: 'SERVER01', openingCash: 100000, openedAt: Date.now() };
    assert.equal((await call(base, '/api/v1/shifts/open', { method: 'POST', token: serverTerm.deviceToken, bearer: serverLogin.json.sessionToken, body: { shift: serverShift } })).json.ok, true, 'Server shift opens');

    const pairing1 = await server.createPairingCode();
    const claim1 = await call(base, '/api/v1/pair/claim', { method: 'POST', body: { pairingCode: pairing1.pairingCode, deviceName: 'HP Kasir 1' } });
    assert.equal(claim1.json.ok, true, 'first device pairs');
    const pairing2 = await server.createPairingCode();
    const claim2 = await call(base, '/api/v1/pair/claim', { method: 'POST', body: { pairingCode: pairing2.pairingCode, deviceName: 'HP Kasir 2' } });
    assert.equal(claim2.json.ok, true, 'second device pairs');

    const token1 = claim1.json.deviceToken, token2 = claim2.json.deviceToken;
    // A paired phone can subscribe to real-time events over the laptop's WebSocket endpoint.
    const wsUrl = `ws://127.0.0.1:${port}/ws?token=${encodeURIComponent(token1)}`;
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('WebSocket open timeout')), 3000); ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true }); ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebSocket connection failed')); }, { once: true }); });
    const realtimeMessage = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('WebSocket message timeout')), 3000); ws.addEventListener('message', e => { clearTimeout(timer); resolve(JSON.parse(e.data)); }, { once: true }); });
    server.broadcast({ type: 'test_realtime', updatedAt: Date.now() });
    assert.equal((await realtimeMessage).type, 'test_realtime', 'WebSocket receives Server events');
    ws.close();

    const [loginA, loginB] = await Promise.all([
      call(base, '/api/v1/auth/login', { method: 'POST', token: token1, body: { nik: 'KASIR01', pin: '2222' } }),
      call(base, '/api/v1/auth/login', { method: 'POST', token: token2, body: { nik: 'KASIR01', pin: '2222' } }),
    ]);
    assert.equal([loginA.json.ok, loginB.json.ok].filter(Boolean).length, 1, 'atomic one-NIK one-device login');
    const winner = loginA.json.ok ? { token: token1, auth: loginA.json.sessionToken, shiftId: 'SHIFT-HP1' } : { token: token2, auth: loginB.json.sessionToken, shiftId: 'SHIFT-HP2' };
    const loserToken = loginA.json.ok ? token2 : token1;
    assert.equal((await call(base, '/api/v1/auth/login', { method: 'POST', token: loserToken, body: { nik: 'KASIR01', pin: '2222' } })).status, 409, 'second device is rejected');

    const shift = { id: winner.shiftId, nik: 'KASIR01', openingCash: 50000, openedAt: Date.now() };
    assert.equal((await call(base, '/api/v1/shifts/open', { method: 'POST', token: winner.token, bearer: winner.auth, body: { shift } })).json.ok, true, 'cashier shift opens');
    const sale = { id: 'TX-001', clientTransactionId: 'TX-001', sessionId: shift.id, nik: 'KASIR01', total: 20000, cost: 10000, items: [{ id: 'P1', name: 'Produk A', qty: 2, price: 10000 }], stockDeductions: [{ productId: 'RAW1', qty: 250 }], createdAt: new Date().toISOString() };
    const accepted = await call(base, '/api/v1/transactions/checkout', { method: 'POST', token: winner.token, bearer: winner.auth, body: { sale } });
    assert.equal(accepted.json.ok, true, 'transaction accepted');
    assert.equal(accepted.json.products.find(p => p.id === 'P1').stock, 3, 'finished product stock reduced');
    assert.equal(accepted.json.products.find(p => p.id === 'RAW1').stock, 250, 'add-on ingredient stock reduced atomically');
    const duplicate = await call(base, '/api/v1/transactions/checkout', { method: 'POST', token: winner.token, bearer: winner.auth, body: { sale } });
    assert.equal(duplicate.json.duplicate, true, 'retry is idempotent');
    assert.equal(duplicate.json.products.find(p => p.id === 'P1').stock, 3, 'duplicate does not double-decrement finished stock');
    assert.equal(duplicate.json.products.find(p => p.id === 'RAW1').stock, 250, 'duplicate does not double-decrement add-on stock');
    const modifiedDuplicate = await call(base, '/api/v1/transactions/checkout', { method: 'POST', token: winner.token, bearer: winner.auth, body: { sale: { ...sale, stockDeductions: [{ productId: 'RAW1', qty: 100 }] } } });
    assert.equal(modifiedDuplicate.status, 409, 'same transaction ID with changed add-on consumption is rejected');
    const insufficientAddonSale = { id: 'TX-ADDON-INSUFFICIENT', clientTransactionId: 'TX-ADDON-INSUFFICIENT', sessionId: shift.id, nik: 'KASIR01', total: 10000, items: [{ id: 'P1', name: 'Produk A', qty: 1, price: 10000 }], stockDeductions: [{ productId: 'RAW1', qty: 251 }] };
    const rejectedAddon = await call(base, '/api/v1/transactions/checkout', { method: 'POST', token: winner.token, bearer: winner.auth, body: { sale: insufficientAddonSale } });
    assert.equal(rejectedAddon.status, 409, 'insufficient topping stock rejects the entire sale');
    assert.equal(server.getSnapshot().masterData.products.find(p => p.id === 'P1').stock, 3, 'failed add-on validation does not deduct the finished product');
    assert.equal(server.getSnapshot().masterData.products.find(p => p.id === 'RAW1').stock, 250, 'failed add-on validation does not partially deduct ingredients');

    // Two different cashier devices racing for the last available stock cannot oversell.
    const otherLogin = await call(base, '/api/v1/auth/login', { method: 'POST', token: loserToken, body: { nik: 'KASIR02', pin: '3333' } });
    assert.equal(otherLogin.json.ok, true, 'second NIK can log in on another device');
    const otherShift = { id: 'SHIFT-OTHER', nik: 'KASIR02', openingCash: 50000, openedAt: Date.now() };
    assert.equal((await call(base, '/api/v1/shifts/open', { method: 'POST', token: loserToken, bearer: otherLogin.json.sessionToken, body: { shift: otherShift } })).json.ok, true, 'second device shift opens');
    const blockedDeviceLogout = await call(base, '/api/v1/auth/logout', { method: 'POST', token: loserToken, body: {} });
    assert.equal(blockedDeviceLogout.status, 409, 'device logout is blocked while its shift is open');
    const raceSaleA = { id: 'TX-RACE-A', clientTransactionId: 'TX-RACE-A', sessionId: shift.id, nik: 'KASIR01', total: 40000, items: [{ id: 'P2', name: 'Produk B', qty: 4, price: 10000 }] };
    const raceSaleB = { id: 'TX-RACE-B', clientTransactionId: 'TX-RACE-B', sessionId: otherShift.id, nik: 'KASIR02', total: 40000, items: [{ id: 'P2', name: 'Produk B', qty: 4, price: 10000 }] };
    const race = await Promise.all([
      call(base, '/api/v1/transactions/checkout', { method: 'POST', token: winner.token, bearer: winner.auth, body: { sale: raceSaleA } }),
      call(base, '/api/v1/transactions/checkout', { method: 'POST', token: loserToken, bearer: otherLogin.json.sessionToken, body: { sale: raceSaleB } }),
    ]);
    assert.equal(race.filter(x => x.json.ok).length, 1, 'only one cashier wins a simultaneous stock race');
    const stockAfterRace = (await call(base, '/api/v1/stock', { token: winner.token })).json.products.find(p => p.id === 'P2');
    assert.equal(stockAfterRace.stock, 1, 'server stock is not oversold');

    const snapshot = server.getSnapshot();
    assert.equal(snapshot.sales.length, 2, 'only accepted sales are stored in server history');
    assert.equal(snapshot.activeLocks.length, 3, 'Server terminal and two distinct HP cashier locks are separated');

    const closedOther = { ...otherShift, closed: true, closeDate: new Date().toISOString().slice(0, 10), actualCash: 50000, expectedCash: 50000 };
    assert.equal((await call(base, '/api/v1/shifts/close', { method: 'POST', token: loserToken, bearer: otherLogin.json.sessionToken, body: { shift: closedOther } })).json.ok, true, 'second shift closes');

    const closed = { ...shift, closed: true, closeDate: new Date().toISOString().slice(0, 10), actualCash: 70000, expectedCash: 70000, deposit: { id: 'DEP-1', sessionId: shift.id, amount: 20000 } };
    assert.equal((await call(base, '/api/v1/shifts/close', { method: 'POST', token: winner.token, bearer: winner.auth, body: { shift: closed } })).json.ok, true, 'cashier shift closes');
    const relogin = await call(base, '/api/v1/auth/login', { method: 'POST', token: loserToken, body: { nik: 'KASIR01', pin: '2222' } });
    assert.equal(relogin.json.ok, true, 'NIK is unlocked after logout/close shift');
    const loserDeviceId = server.getPairedDevice(loserToken).deviceId;
    assert.equal((await call(base, '/api/v1/auth/logout', { method: 'POST', token: loserToken, body: {} })).json.ok, true, 'device-scoped logout clears stale sessions without needing a cached bearer token');
    assert.equal(server.getPairedDevice(loserToken), null, 'logout deactivates the paired device token');
    assert.equal(server.db.sessions.some(s => s.deviceId === loserDeviceId), false, 'device logout clears its server-side cashier session');
    assert.equal(server.db.devices.find(d => d.deviceId === loserDeviceId).active, false, 'device logout updates the paired-device state');
    const loginAfterLogout = await call(base, '/api/v1/auth/login', { method: 'POST', token: winner.token, body: { nik: 'KASIR01', pin: '2222' } });
    assert.equal(loginAfterLogout.json.ok, true, 'NIK can move to another device after logout');

    const savedDb = JSON.parse(fs.readFileSync(path.join(userDataPath, 'umkm-pos-server-db.json'), 'utf8'));
    assert.equal(savedDb.transactions.length, 2, 'data persisted');
    await server.stop();
    server = new PosMiniLocalServer({ userDataPath });
    assert.equal(server.getSnapshot().sales.length, 2, 'server restores transactions after restart');
    assert.equal((await server.terminalCredentials()).deviceId, serverTerm.deviceId, 'Server terminal ID persists after restart');
    await server.start(port);
    assert.equal((await call(`http://127.0.0.1:${port}`, '/api/v1/devices/heartbeat', { method: 'POST', token: token1, body: {} })).json.ok, true, 'paired phone reconnects after Windows Server restart');
    console.log('PASS: Windows local server HTTP, all-interface binding, pairing, WebSocket, Server terminal, atomic NIK lock, concurrent stock, shifts, idempotency, and persistence/restart.');
  } finally {
    await server.stop();
    fs.rmSync(userDataPath, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
