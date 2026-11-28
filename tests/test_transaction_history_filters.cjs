'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../www/transaction-history-utils.js');
const utils = globalThis.TransactionHistoryUtils;
assert.ok(utils && typeof utils.filter === 'function', 'history filter helper is loaded');
const sales = [
  { id: 'A', nik: '2112', date: '2026-11-20', total: 100 },
  { id: 'B', cashierNik: '2112', createdAt: '2026-11-21T23:10:00+07:00', total: 200 },
  { id: 'C', nik: '21120', date: '2026-11-21', total: 300 },
  { id: 'D', nik: '3456', date: '22/11/2026', total: 400 },
  { id: 'E', nik: '2112', date: '2026-11-23', total: 500 },
  { id: 'F', nik: '', cashierNik: '2112', date: '', transactionDate: '2026-11-22', total: 600 },
];
assert.deepEqual(utils.filter(sales, { nik: '2112' }).map(x => x.id), ['A', 'B', 'E', 'F'], 'NIK matching is exact and falls back to stored cashier NIK fields');
assert.deepEqual(utils.filter(sales, { from: '2026-11-21', to: '2026-11-22' }).map(x => x.id), ['B', 'C', 'D', 'F'], 'date range includes start/end and supports locale dates and fallback fields');
assert.deepEqual(utils.filter(sales, { nik: '2112', from: '2026-11-21', to: '2026-11-22' }).map(x => x.id), ['B', 'F'], 'NIK and date filters are combined');
assert.deepEqual(utils.filter(sales, { from: '2026-11-23', to: '2026-11-20' }), [], 'reversed date range is empty');
assert.equal(utils.dateKey('2026-11-21T23:10:00+07:00'), '2026-11-21');
const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../www/index.html'), 'utf8');
assert.match(html, /transaction-history-utils\.js/);
assert.match(app, /TransactionHistoryUtils\.filter\(db\.sales\|\|\[\],\{nik,from,to\}\)/);
assert.match(app, /id="txHistoryApply"/);
assert.match(app, /id="txHistoryReset"/);
console.log('PASS: transaction history NIK and inclusive date-range filters.');
