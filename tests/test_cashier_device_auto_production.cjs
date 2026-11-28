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
    s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(err => err ? reject(err) : resolve(port)); });
  });
}
async function call(base, route, { method='GET', deviceToken='', bearer='', body }={}) {
  const headers = {};
  if (deviceToken) headers['X-Device-Token'] = deviceToken;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'umkm-cashier-device-production-'));
  const server = new PosMiniLocalServer({ userDataPath: temp });
  try {
    await server.start(await freePort());
    const base = `http://127.0.0.1:${server.status().port}`;
    const pairing = await server.createPairingCode();
    const paired = await call(base, '/api/v1/pair/claim', { method:'POST', body:{ pairingCode:pairing.pairingCode, deviceName:'HP Kasir' } });
    assert.equal(paired.json.ok, true);
    const deviceToken = paired.json.deviceToken;

    await server.setEmployees([{ nik:'KSR001', name:'Kasir HP', pin:'2468', active:true }]);
    await server.setMasterData({
      racks:[{ id:'GUD', name:'Gudang', type:'Gudang' }],
      products:[
        { id:'FLOUR', name:'Tepung', itemType:'raw', unit:'g', cost:10, stock:1000, locations:[{rackId:'GUD',qty:1000}] },
        { id:'RISOL', name:'Risol Mayo', itemType:'finished', unit:'pcs', cost:0, stock:0, locations:[] }
      ],
      recipes:[{ id:'R-RISOL', productId:'RISOL', yieldQty:20, components:[{ productId:'FLOUR', qty:500, costCategory:'Bahan Baku' }] }],
      productionRuns:[], mutations:[]
    });

    // The paired handset itself authenticates and opens its own shift. No PC cashier login is created.
    const login = await call(base, '/api/v1/auth/login', { method:'POST', deviceToken, body:{ nik:'KSR001', pin:'2468' } });
    assert.equal(login.json.ok, true, 'handset cashier login succeeds independently');
    const shift = { id:'SHIFT-HP-01', nik:'KSR001', cashier:'Kasir HP', openedAt:Date.now(), closed:false };
    const opened = await call(base, '/api/v1/shifts/open', { method:'POST', deviceToken, bearer:login.json.sessionToken, body:{ shift } });
    assert.equal(opened.json.ok, true, 'handset opens a shift without a PC cashier session');

    const production = { production:{
      id:'AUTO-HP-01', sessionId:shift.id, date:'2026-11-26', cashierNik:'KSR001', cashierName:'Kasir HP',
      lines:[{ productId:'RISOL', qty:20 }], stockDeductions:[{ productId:'FLOUR', qty:500 }],
      runs:[{ id:'RUN-HP-01', batchId:'AUTO-HP-01', productId:'RISOL', productName:'Risol Mayo', itemType:'finished', qty:20, unit:'pcs', unitCost:250, totalCost:5000 }]
    }};
    const committed = await call(base, '/api/v1/production/commit', { method:'POST', deviceToken, bearer:login.json.sessionToken, body:production });
    assert.equal(committed.status, 200);
    assert.equal(committed.json.ok, true, 'Auto Production succeeds using the handset session token and handset shift');
    assert.equal(committed.json.products.find(x=>x.id==='FLOUR').stock, 500, 'ingredient stock is deducted');
    assert.equal(committed.json.products.find(x=>x.id==='RISOL').stock, 20, 'finished stock is added');
    assert.equal(committed.json.productionRunsAdded[0].id, 'RUN-HP-01');

    const closed = await call(base, '/api/v1/shifts/close', { method:'POST', deviceToken, bearer:login.json.sessionToken, body:{ shift:{ ...shift, closed:true } } });
    assert.equal(closed.json.ok, true, 'shift closes from handset');
    const staleAuto = await call(base, '/api/v1/production/commit', { method:'POST', deviceToken, bearer:login.json.sessionToken, body:{...production, production:{...production.production,id:'AUTO-HP-STALE'}} });
    assert.equal(staleAuto.status, 401, 'closed shift session cannot run another auto production');

    const newLogin = await call(base, '/api/v1/auth/login', { method:'POST', deviceToken, body:{ nik:'KSR001', pin:'2468' } });
    assert.equal(newLogin.json.ok, true, 'cashier can log in again on the same handset for the next shift');

    const moduleSource = fs.readFileSync(path.join(__dirname,'../www/umkm-module.js'),'utf8');
    assert.doesNotMatch(moduleSource.match(/async function commitAutoProduction\(lines\)\{[\s\S]*?\n  }\n  function autoProductionHistoryRows/)?.[0]||'', /localStorage\.getItem\('umkm_session_token'\)/);
    console.log('PASS: handset-only cashier login opens its own shift and commits Auto Production without a PC cashier login; shift close revokes its session and permits login again on the handset.');
  } finally { await server.stopAll?.(); await server.stop(); fs.rmSync(temp,{recursive:true,force:true}); }
})().catch(error=>{ console.error(error); process.exit(1); });
