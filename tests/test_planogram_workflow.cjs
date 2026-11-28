'use strict';
const assert = require('node:assert/strict');
const Planogram = require('../www/planogram-utils.js');
assert.equal(global.PlanogramUtils, Planogram, 'browser app global PlanogramUtils must be exported');
assert.equal(global.PosMiniPlanogramUtils, Planogram, 'namespaced Planogram utility remains available');

const products = [
  { id: 'p1', active: true, name: 'Aqua', plu: '1001', barcode: '8991001', locations: [{ rackId: 'DE2', qty: 0 }, { rackId: 'GUD', qty: 0 }] },
  { id: 'p2', active: true, name: 'Roti', plu: '1002', barcode: '8991002', locations: [{ rackId: 'DE2', qty: 4 }] },
  { id: 'p3', active: false, name: 'Nonaktif', plu: '1003', barcode: '8991003', locations: [{ rackId: 'DE2', qty: 8 }] }
];
const planograms = [
  { id: 'a', rackId: 'DE2', productId: 'p2', shelving: 2, row: 1 },
  { id: 'b', rackId: 'DE2', productId: 'p1', shelving: 1, row: 2 }
];

assert.equal(Planogram.lookupProduct(products, ' 8991001 '), products[0], 'scanner barcode exact match');
assert.equal(Planogram.lookupProduct(products, '1002'), products[1], 'manual PLU exact match');
assert.equal(Planogram.lookupProduct(products, '8991003'), null, 'inactive product is not selectable');
const ordered = Planogram.itemsForRack(planograms, products, 'DE2');
assert.deepEqual(ordered.map(x => x.id), ['b', 'a'], 'shelving and row are sorted numerically');
assert.equal(ordered[0].outOfStock, true, 'zero aggregate stock becomes OOS');
assert.equal(ordered[1].outOfStock, false, 'positive stock is not OOS');
assert.equal(Planogram.validateAssignment(planograms, 'DE2', 'p1', 3, 1), 'duplicate-product');
assert.equal(Planogram.validateAssignment(planograms, 'DE2', 'p3', 1, 2), 'duplicate-position');
assert.equal(Planogram.validateAssignment(planograms, 'DE2', 'p3', 0, 1), 'invalid-position');
assert.equal(Planogram.validateAssignment(planograms, 'DE2', 'p3', 3, 1), '', 'free position is valid');
assert.deepEqual(Planogram.uniqueRackIds(['DE2', 'DE2', null, { rackId: 'RA2' }, '']), ['DE2', 'RA2']);
console.log('PASS: Planogram lookup, numeric ordering, OOS, duplicate and position validation');
