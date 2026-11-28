'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer(); s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); });
  });
}
async function call(base, route, { method='GET', token='', body }={}) {
  const headers = {}; if (token) headers['X-Device-Token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'umkm-auto-production-'));
  const server = new PosMiniLocalServer({ userDataPath: temp });
  try {
    const port = await freePort(); await server.start(port);
    const terminal = await server.terminalCredentials();
    const base = `http://127.0.0.1:${port}`;
    const master = {
      racks: [{ id: 'GUD', name: 'Gudang', type: 'Gudang' }],
      products: [
        { id: 'FLOUR', name: 'Tepung Terigu', itemType: 'raw', unit: 'g', cost: 12, stock: 1000, locations: [{ rackId: 'GUD', qty: 1000 }] },
        { id: 'SKIN', name: 'Kulit Risol', itemType: 'semi', unit: 'pcs', cost: 150, stock: 40, locations: [{ rackId: 'GUD', qty: 40 }] },
        { id: 'RISOL', name: 'Risol Mayo', itemType: 'finished', unit: 'pcs', sell: 6000, cost: 150, stock: 0, locations: [] },
        { id: 'BAD', name: 'Produk Salah Resep', itemType: 'finished', unit: 'pcs', sell: 1000, cost: 150, stock: 0, locations: [] },
        { id: 'RISOL-SAYUR', name: 'Risol Sayur', itemType: 'finished', unit: 'pcs', sell: 4500, cost: 0, stock: 0, locations: [] }
      ],
      recipes: [
        { id: 'R-SKIN', productId: 'SKIN', yieldQty: 40, components: [{ productId: 'FLOUR', qty: 500, costCategory: 'Bahan Baku' }] },
        { id: 'R-RISOL', productId: 'RISOL', yieldQty: 20, components: [{ productId: 'SKIN', qty: 20, costCategory: 'Bahan Baku' }] },
        { id: 'R-BAD', productId: 'BAD', yieldQty: 1, components: [{ productId: 'RISOL', qty: 1, costCategory: 'Bahan Baku' }] },
        { id: 'R-SAYUR', productId: 'RISOL-SAYUR', yieldQty: 20, components: [{ productId: 'FLOUR', qty: 500, costCategory: 'Bahan Baku' }] }
      ],
      productionRuns: [], mutations: []
    };
    await server.setMasterData(master);
    const run = { id: 'RUN-AUTO-1', productId: 'RISOL', productName: 'Risol Mayo', itemType: 'finished', qty: 20, unit: 'pcs', unitCost: 150, totalCost: 3000 };
    const payload = { production: { id: 'AUTO-1', date: '2026-11-25', operator: 'Owner', lines: [{ productId: 'RISOL', qty: 20 }], stockDeductions: [{ productId: 'SKIN', qty: 20 }], runs: [run] } };

    const committed = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: payload });
    assert.equal(committed.status, 200); assert.equal(committed.json.ok, true);
    const products = committed.json.products;
    assert.equal(products.find(x => x.id === 'SKIN').stock, 20, 'Semi-finished stock is consumed exactly once');
    assert.equal(products.find(x => x.id === 'FLOUR').stock, 1000, 'Recipe production consumes pre-made semi-finished stock, not its raw ingredients again');
    assert.equal(products.find(x => x.id === 'RISOL').stock, 20, 'Finished goods are added to Server stock');
    assert.equal(committed.json.productionRunsAdded.length, 1);
    assert.equal(committed.json.productionRunsAdded[0].unitCost, 150, 'Server HPP matches nested semi-finished recipe cost');

    const duplicate = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: payload });
    assert.equal(duplicate.json.ok, true); assert.equal(duplicate.json.duplicate, true, 'Retry is idempotent');
    assert.equal(server.getSnapshot().masterData.products.find(x => x.id === 'SKIN').stock, 20, 'Duplicate retry does not deduct ingredients again');

    const invalid = structuredClone(payload); invalid.production.id = 'AUTO-SPOOF'; invalid.production.stockDeductions = [{ productId: 'FLOUR', qty: 0.01 }];
    const rejected = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: invalid });
    assert.equal(rejected.json.ok, false, 'Server rejects client stock deductions that do not match its recipe');
    assert.equal(server.getSnapshot().masterData.products.find(x => x.id === 'RISOL').stock, 20, 'Rejected production leaves output stock unchanged');

    const invalidFinishedComponent = { production: { id: 'AUTO-BAD-RECIPE', lines: [{ productId: 'BAD', qty: 1 }], stockDeductions: [{ productId: 'RISOL', qty: 1 }], runs: [{ id: 'RUN-BAD', productId: 'BAD', qty: 1, unitCost: 150, totalCost: 150 }] } };
    const invalidRecipeResult = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: invalidFinishedComponent });
    assert.equal(invalidRecipeResult.json.ok, false, 'Server rejects finished goods being used as recipe components');
    assert.equal(server.getSnapshot().masterData.products.find(x => x.id === 'BAD').stock, 0, 'Invalid recipe does not add output stock');

    const secondPayload = { production: { id: 'AUTO-2', date: '2026-11-25', operator: 'Owner', lines: [{ productId: 'RISOL-SAYUR', qty: 10 }], stockDeductions: [{ productId: 'FLOUR', qty: 250 }], runs: [{ id: 'RUN-AUTO-2', productId: 'RISOL-SAYUR', productName: 'Risol Sayur', itemType: 'finished', qty: 10, unit: 'pcs', unitCost: 300, totalCost: 3000 }] } };
    const second = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: secondPayload });
    assert.equal(second.json.ok, true, 'A second production batch can be committed');
    assert.equal(second.json.productionRuns.length, 2, 'New production preserves the prior production history');
    assert.equal(second.json.products.find(x => x.id === 'FLOUR').stock, 750, 'Second batch consumes the correct ingredient quantity');
    assert.equal(second.json.products.find(x => x.id === 'RISOL-SAYUR').stock, 10, 'Second finished product is added');

    const shortagePayload = structuredClone(secondPayload); shortagePayload.production.id = 'AUTO-SHORT'; shortagePayload.production.lines[0].qty = 100; shortagePayload.production.stockDeductions[0].qty = 2500; shortagePayload.production.runs[0].qty = 100; shortagePayload.production.runs[0].totalCost = 30000;
    const shortage = await call(base, '/api/v1/production/commit', { method: 'POST', token: terminal.deviceToken, body: shortagePayload });
    assert.equal(shortage.json.ok, false, 'Server rejects a production batch with insufficient ingredients');
    assert.equal(server.getSnapshot().masterData.products.find(x => x.id === 'FLOUR').stock, 750, 'Insufficient stock does not partially deduct ingredients');
    assert.equal(server.getSnapshot().masterData.products.find(x => x.id === 'RISOL-SAYUR').stock, 10, 'Insufficient stock does not add finished goods');

    console.log('PASS: Auto Production recalculates nested recipe needs and HPP on Server, commits stock atomically, and rejects duplicate, manipulated, invalid, or short-stock batches while preserving production history.');
  } finally { await server.stop(); fs.rmSync(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exit(1); });
