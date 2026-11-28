'use strict';
const assert = require('node:assert/strict');
require('../www/umkm-core.js');
const Core = global.UMKMCore;

const item = (id, name, itemType, category, cost, qty=0, unit='g') => ({
  id, name, itemType, category, cost, unit,
  locations: qty ? [{ rackId: 'GUD-UMKM', qty }] : [],
  stock: qty
});
const products = [
  item('flour', 'Tepung Terigu', 'raw', 'Bahan Baku', 10, 500, 'g'),
  item('skin', 'Kulit Risol', 'semi', 'Setengah Jadi', 0, 20, 'pcs'),
  item('mayo', 'Mayones', 'raw', 'Topping / Isian', 5, 500, 'g'),
  item('bag', 'Paper Bag', 'raw', 'Kemasan', 500, 100, 'pcs'),
  item('gas', 'Biaya Gas', 'cost', 'Biaya Lainnya', 2000, 0, 'batch')
];
const recipes = [
  { id: 'r-skin', productId: 'skin', yieldQty: 40, components: [{ productId: 'flour', qty: 500 }] },
  { id: 'r-risol', productId: 'risol', yieldQty: 20, components: [
    { productId: 'skin', qty: 20 },
    { productId: 'mayo', qty: 200 },
    { productId: 'bag', qty: 20 },
    { productId: 'gas', qty: 1 }
  ] }
];
products.push(item('risol', 'Risol Mayo', 'finished', 'Makanan', 0, 0, 'pcs'));

// One recipe yields 40 wrappers from 500 g flour. Half a batch consumes 250 g.
const skinPlan = Core.buildProductionPlan('skin', 20, products, recipes);
assert.equal(skinPlan.stockNeeds.length, 1);
assert.equal(skinPlan.stockNeeds[0].qty, 250);
assert.equal(skinPlan.stockNeeds[0].shortage, 0);
assert.equal(skinPlan.unitCost, 125);

// Finished-product production consumes available semi-finished stock, topping and packaging,
// while non-stock expenses affect HPP but are not included in physical stock requirements.
const risolPlan = Core.buildProductionPlan('risol', 10, products, recipes);
const need = Object.fromEntries(risolPlan.stockNeeds.map(x => [x.item.id, x.qty]));
assert.equal(need.skin, 10);
assert.equal(need.mayo, 100);
assert.equal(need.bag, 10);
assert.equal(need.gas, undefined);
assert.equal(risolPlan.shortages.length, 0);
assert.equal(risolPlan.totalCost, 7750);
const summary = Core.recipeSummary(recipes[1], products, recipes);
assert.equal(summary.totals['Bahan Baku'], 2500);
assert.equal(summary.totals['Topping / Isian'], 1000);
assert.equal(summary.totals.Kemasan, 10000);
assert.equal(summary.totals.Operasional, 0);
assert.equal(summary.totals['Biaya Lainnya'], 2000);
assert.equal(summary.totalCost, 15500);
assert.equal(summary.unitCost, 775);

// Auto Production gives useful diagnostics instead of the old generic error.
assert.equal(Core.productionLineIssue('risol', 1, products, recipes), '');
assert.equal(Core.productionLineIssue('risol', 0, products, recipes).includes('harus lebih dari 0'), true);
const brokenYield = [{ id: 'bad-yield', productId: 'risol', yieldQty: 0, components: [{ productId: 'flour', qty: 10 }] }];
assert.match(Core.productionLineIssue('risol', 1, products, brokenYield), /Hasil per batch resep Risol Mayo harus lebih dari 0/);
const missingSemiRecipeProducts = [...products, item('semi2', 'Kulit Risol Cadangan', 'semi', 'Setengah Jadi', 0, 0, 'pcs')];
const missingSemiRecipe = [{ id: 'bad-semi', productId: 'risol', yieldQty: 20, components: [{ productId: 'semi2', qty: 20 }] }];
assert.match(Core.productionLineIssue('risol', 1, missingSemiRecipeProducts, missingSemiRecipe), /Resep untuk Kulit Risol Cadangan belum dibuat/);
const finishedAsComponent = [{ id: 'bad-type', productId: 'risol', yieldQty: 20, components: [{ productId: 'risol', qty: 1 }] }];
assert.match(Core.productionLineIssue('risol', 1, products, finishedAsComponent), /tidak boleh dipakai sebagai bahan resep/);
const cyclicSemiRecipes = [
  { id: 'cyc-skin', productId: 'skin', yieldQty: 40, components: [{ productId: 'semi2', qty: 1 }] },
  { id: 'cyc-semi2', productId: 'semi2', yieldQty: 10, components: [{ productId: 'skin', qty: 1 }] },
  { id: 'cyc-risol', productId: 'risol', yieldQty: 20, components: [{ productId: 'skin', qty: 20 }] }
];
assert.match(Core.productionLineIssue('risol', 1, missingSemiRecipeProducts, cyclicSemiRecipes), /Siklus resep terdeteksi/);
assert.throws(() => Core.buildProductionPlan('risol', 1, products, brokenYield), /Hasil per batch resep Risol Mayo harus lebih dari 0/);

// Multiple uses of one component are aggregated before stock validation.
const duplicateRecipe = [{ id: 'dup', productId: 'risol', yieldQty: 1, components: [
  { productId: 'mayo', qty: 100 }, { productId: 'mayo', qty: 150 }
]}];
const duplicatePlan = Core.buildProductionPlan('risol', 1, products, duplicateRecipe);
assert.equal(duplicatePlan.stockNeeds.find(x => x.item.id === 'mayo').qty, 250);

// Non-stock cost items are always excluded from stock deductions.
assert.equal(Core.tracksStock(products.find(x => x.id === 'gas')), false);
assert.equal(Core.normalizeCategory(products.find(x => x.id === 'gas')), 'Biaya Lainnya');
assert.equal(Core.normalizeCategory({ category: 'Topping' }), 'Topping / Isian');

// Recipe cycles are rejected and semi-finished item recipes remain properly linked.
assert.equal(Core.wouldCreateCycle('skin', ['risol'], recipes), true);
assert.equal(Core.validateRecipe('risol', 20, [{ productId: 'skin', qty: 20 }], products, recipes).ok, true);
assert.equal(Core.validateRecipe('risol', 20, [{ productId: 'risol', qty: 1 }], products, recipes).ok, false);

// Add-on stock needs multiply by the number of sold products and aggregate identical materials.
const deductions = Core.aggregateStockDeductions([
  { id: 'risol', qty: 2, addOns: [{ stockProductId: 'mayo', stockQty: 25 }, { stockProductId: 'bag', stockQty: 1 }] },
  { id: 'risol', qty: 3, addOns: [{ stockProductId: 'mayo', stockQty: 25 }] }
]);
assert.deepEqual(Object.fromEntries(deductions.map(x => [x.productId, x.qty])), { mayo: 125, bag: 2 });

// Discount, service fee and shipping are allocated proportionally to item purchase value.
const landed = Core.purchaseLandedCost({ qty: 2, purchaseFactor: 1000, unitPrice: 200, subtotal: 1000, discount: 100, serviceFee: 20, shipping: 80 });
assert.equal(landed.baseQty, 2000);
assert.equal(landed.lineSubtotal, 400);
assert.equal(landed.landedCost, 400);
assert.equal(landed.baseUnitCost, 0.2);

// Standard purchase units are converted to the inventory base unit, even when an old
// saved factor is stale (for example, kg -> g was previously stored as 1).
assert.equal(Core.defaultPurchaseFactor('kg', 'g'), 1000);
assert.equal(Core.defaultPurchaseFactor('gram', 'g'), 1);
assert.equal(Core.defaultPurchaseFactor('liter', 'ml'), 1000);
assert.equal(Core.defaultPurchaseFactor('ml', 'ml'), 1);
assert.equal(Core.resolvePurchaseFactor('kg', 'g', 1), 1000);
assert.equal(Core.resolvePurchaseFactor('liter', 'ml', 1), 1000);
assert.equal(Core.resolvePurchaseFactor('pack', 'pcs', 12), 12);
const oneKg = Core.purchaseLandedCost({ qty: 1, purchaseFactor: Core.resolvePurchaseFactor('kg', 'g', 1), unitPrice: 12000, subtotal: 12000, discount: 0, serviceFee: 0, shipping: 0 });
assert.equal(oneKg.baseQty, 1000);
assert.equal(oneKg.baseUnitCost, 12);
assert.equal(oneKg.purchaseFactor, 1000);
const halfLiter = Core.purchaseLandedCost({ qty: 0.5, purchaseFactor: Core.resolvePurchaseFactor('liter', 'ml', 1), unitPrice: 10000, subtotal: 10000, discount: 0, serviceFee: 0, shipping: 0 });
assert.equal(halfLiter.baseQty, 500);

console.log('UMKM core workflow tests passed.');
