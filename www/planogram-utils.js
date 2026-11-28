(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) { root.PosMiniPlanogramUtils = api; root.PlanogramUtils = api; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  function code(value) {
    return String(value ?? '').trim().toLocaleLowerCase('id-ID');
  }

  function lookupProduct(products, rawCode) {
    const key = code(rawCode);
    if (!key) return null;
    return (Array.isArray(products) ? products : []).find(product =>
      product && product.active !== false && [product.barcode, product.sku, product.plu, product.code]
        .some(value => code(value) === key)
    ) || null;
  }

  function stockTotal(product) {
    return (Array.isArray(product?.locations) ? product.locations : [])
      .reduce((sum, location) => sum + (Number(location?.qty) || 0), 0);
  }

  function itemsForRack(planograms, products, rackId) {
    const productMap = new Map((Array.isArray(products) ? products : []).map(product => [String(product?.id), product]));
    return (Array.isArray(planograms) ? planograms : [])
      .filter(item => String(item?.rackId) === String(rackId))
      .map(item => {
        const product = productMap.get(String(item.productId)) || null;
        return { ...item, product, outOfStock: !product || stockTotal(product) <= 0 };
      })
      .sort((a, b) => Number(a.shelving) - Number(b.shelving) || Number(a.row) - Number(b.row) || String(a.id).localeCompare(String(b.id)));
  }

  function validateAssignment(planograms, rackId, productId, shelving, row, editingId = '') {
    const shelf = Number(shelving), line = Number(row);
    if (!Number.isInteger(shelf) || shelf < 1 || !Number.isInteger(line) || line < 1) return 'invalid-position';
    const rows = Array.isArray(planograms) ? planograms : [];
    if (rows.some(item => String(item.id) !== String(editingId) && String(item.rackId) === String(rackId) && String(item.productId) === String(productId))) return 'duplicate-product';
    if (rows.some(item => String(item.id) !== String(editingId) && String(item.rackId) === String(rackId) && Number(item.shelving) === shelf && Number(item.row) === line)) return 'duplicate-position';
    return '';
  }

  function uniqueRackIds(ids) {
    const seen = new Set();
    return (Array.isArray(ids) ? ids : []).map(value => String(value && typeof value === 'object' ? value.rackId || '' : value || '').trim())
      .filter(value => value && !seen.has(value) && seen.add(value));
  }

  return { code, lookupProduct, stockTotal, itemsForRack, validateAssignment, uniqueRackIds };
});
