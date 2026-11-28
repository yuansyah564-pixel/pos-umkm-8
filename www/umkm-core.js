/* Pure business rules for UMKM POS. No UI, storage, Electron or VBA dependencies. */
(function (root) {
  'use strict';

  const EPSILON = 1e-8;
  const COST_CATEGORIES = ['Bahan Baku', 'Topping / Isian', 'Kemasan', 'Operasional', 'Biaya Lainnya'];
  const CATEGORY_ALIASES = new Map([
    ['bahan baku', 'Bahan Baku'], ['raw material', 'Bahan Baku'],
    ['topping', 'Topping / Isian'], ['topping / isian', 'Topping / Isian'], ['isian', 'Topping / Isian'],
    ['kemasan', 'Kemasan'], ['packaging', 'Kemasan'],
    ['operasional', 'Operasional'], ['operational', 'Operasional'],
    ['biaya lainnya', 'Biaya Lainnya'], ['biaya lain', 'Biaya Lainnya'], ['lainnya', 'Biaya Lainnya']
  ]);

  function findItem(items, id) {
    return (items || []).find(item => String(item.id) === String(id)) || null;
  }

  function findRecipe(recipes, productId) {
    return (recipes || []).find(recipe => String(recipe.productId) === String(productId)) || null;
  }

  function normalizeCategory(item) {
    if (!item) return 'Bahan Baku';
    if (item.itemType === 'cost') return 'Biaya Lainnya';
    const raw = String(item.category || '').trim();
    return CATEGORY_ALIASES.get(raw.toLowerCase()) || (COST_CATEGORIES.includes(raw) ? raw : 'Bahan Baku');
  }

  function tracksStock(item) {
    return !!item && item.itemType !== 'cost' && item.stockTracked !== false;
  }

  function stockOf(item) {
    if (!tracksStock(item)) return 0;
    const locations = Array.isArray(item.locations) ? item.locations : [];
    if (locations.length) return locations.reduce((total, loc) => total + Number(loc.qty || 0), 0);
    return Number(item.stock || 0);
  }

  function unitCost(productId, items, recipes, stack = new Set(), cache = new Map()) {
    const key = String(productId);
    if (cache.has(key)) return cache.get(key);
    const item = findItem(items, productId);
    if (!item) throw new Error(`Komponen resep tidak ditemukan: ${key}`);
    const recipe = findRecipe(recipes, productId);
    if (!recipe || !(Number(recipe.yieldQty) > 0)) return Math.max(0, Number(item.cost || 0));
    if (stack.has(key)) throw new Error(`Siklus resep terdeteksi pada ${item.name || key}`);
    const nextStack = new Set(stack);
    nextStack.add(key);
    const batchCost = (recipe.components || []).reduce((sum, component) => {
      const quantity = Number(component.qty || 0);
      if (!(quantity > 0)) return sum;
      return sum + quantity * unitCost(component.productId, items, recipes, nextStack, cache);
    }, 0);
    const result = batchCost / Number(recipe.yieldQty);
    cache.set(key, result);
    return result;
  }

  function flattenCost(productId, quantity, items, recipes, stack = new Set(), lines = [], categoryOverride = '') {
    const item = findItem(items, productId);
    if (!item) throw new Error(`Komponen resep tidak ditemukan: ${productId}`);
    const key = String(productId);
    const recipe = findRecipe(recipes, productId);
    if (recipe && Number(recipe.yieldQty) > 0) {
      if (stack.has(key)) throw new Error(`Siklus resep terdeteksi pada ${item.name || key}`);
      const next = new Set(stack);
      next.add(key);
      const factor = Number(quantity || 0) / Number(recipe.yieldQty);
      for (const component of recipe.components || []) {
        flattenCost(component.productId, Number(component.qty || 0) * factor, items, recipes, next, lines, component.costCategory || '');
      }
      return lines;
    }
    const qty = Number(quantity || 0);
    const cost = unitCost(productId, items, recipes) * qty;
    lines.push({
      productId: item.id,
      name: item.name,
      category: categoryOverride || normalizeCategory(item),
      itemType: item.itemType || 'finished',
      qty,
      unit: item.unit || 'pcs',
      unitCost: unitCost(productId, items, recipes),
      totalCost: cost,
      stockTracked: tracksStock(item)
    });
    return lines;
  }

  function recipeSummary(recipe, items, recipes) {
    if (!recipe || !(Number(recipe.yieldQty) > 0)) throw new Error('Resep atau jumlah hasil batch tidak valid.');
    const direct = (recipe.components || []).map(component => {
      const item = findItem(items, component.productId);
      if (!item) throw new Error(`Komponen resep tidak ditemukan: ${component.productId}`);
      const qty = Number(component.qty || 0);
      if (!(qty > 0)) throw new Error(`Qty resep ${item.name} harus lebih dari nol.`);
      return { item, qty, costCategory: component.costCategory || normalizeCategory(item), unitCost: unitCost(item.id, items, recipes), lineCost: qty * unitCost(item.id, items, recipes) };
    });
    const flattened = [];
    for (const row of direct) flattenCost(row.item.id, row.qty, items, recipes, new Set([String(recipe.productId)]), flattened, row.costCategory);
    const totals = Object.fromEntries(COST_CATEGORIES.map(category => [category, 0]));
    for (const line of flattened) totals[line.category] = (totals[line.category] || 0) + line.totalCost;
    const totalCost = Object.values(totals).reduce((sum, value) => sum + value, 0);
    return {
      productId: recipe.productId,
      yieldQty: Number(recipe.yieldQty),
      direct,
      flattened,
      totals,
      totalCost,
      unitCost: totalCost / Number(recipe.yieldQty)
    };
  }

  function wouldCreateCycle(outputId, componentIds, recipes) {
    const target = String(outputId);
    const graph = new Map((recipes || []).map(recipe => [String(recipe.productId), (recipe.components || []).map(component => String(component.productId))]));
    graph.set(target, (componentIds || []).map(String));
    const visit = (id, path = new Set()) => {
      if (id === target && path.size > 0) return true;
      if (path.has(id)) return false;
      const next = new Set(path);
      next.add(id);
      return (graph.get(id) || []).some(child => visit(child, next));
    };
    return (componentIds || []).some(id => visit(String(id), new Set([target])));
  }

  function validateRecipe(outputId, yieldQty, components, items, recipes) {
    const output = findItem(items, outputId);
    if (!output || !['semi', 'finished', 'addon'].includes(output.itemType || 'finished')) return { ok: false, error: 'Produk hasil harus berupa produk setengah jadi, produk jadi, atau add-on.' };
    if (!(Number(yieldQty) > 0)) return { ok: false, error: 'Jumlah hasil per batch harus lebih dari nol.' };
    if (!Array.isArray(components) || !components.length) return { ok: false, error: 'Resep minimal memiliki satu komponen.' };
    for (const component of components) {
      const item = findItem(items, component.productId);
      if (!item || !['raw', 'semi', 'cost'].includes(item.itemType)) return { ok: false, error: 'Komponen hanya boleh berupa bahan baku, produk setengah jadi, atau biaya lainnya.' };
      if (!(Number(component.qty) > 0)) return { ok: false, error: `Qty ${item.name} harus lebih dari nol.` };
      if (String(item.id) === String(outputId)) return { ok: false, error: 'Produk tidak boleh menjadi komponen resepnya sendiri.' };
    }
    if (wouldCreateCycle(outputId, components.map(component => component.productId), recipes)) return { ok: false, error: 'Siklus resep terdeteksi. Periksa hubungan antarproduk setengah jadi dan produk jadi.' };
    return { ok: true };
  }

  function productionRecipeIssue(productId, items, recipes, stack = new Set()) {
    const key = String(productId);
    const product = findItem(items, productId);
    if (!product) return `Produk atau komponen tidak ditemukan (${key}).`;
    if (stack.has(key)) return `Siklus resep terdeteksi pada ${product.name || key}. Periksa resep bertingkat.`;
    const recipe = findRecipe(recipes, productId);
    if (!recipe) return `Resep untuk ${product.name || key} belum dibuat.`;
    const yieldQty = Number(recipe.yieldQty);
    if (!Number.isFinite(yieldQty) || yieldQty <= 0) return `Hasil per batch resep ${product.name || key} harus lebih dari 0.`;
    if (!Array.isArray(recipe.components) || recipe.components.length === 0) return `Resep ${product.name || key} belum memiliki komponen.`;

    const nextStack = new Set(stack);
    nextStack.add(key);
    for (const component of recipe.components) {
      const item = findItem(items, component.productId);
      if (!item) return `Komponen resep ${product.name || key} tidak ditemukan (${component.productId || 'tanpa ID'}).`;
      const componentQty = Number(component.qty);
      if (!Number.isFinite(componentQty) || componentQty <= 0) return `Jumlah ${item.name || 'komponen'} pada resep ${product.name || key} harus lebih dari 0.`;
      const componentType = item.itemType || 'finished';
      if (!['raw', 'semi', 'cost'].includes(componentType)) return `${item.name || 'Komponen'} tidak boleh dipakai sebagai bahan resep. Gunakan bahan mentah, produk setengah jadi, atau biaya nonstok.`;
      if (componentType === 'semi') {
        const nestedIssue = productionRecipeIssue(item.id, items, recipes, nextStack);
        if (nestedIssue) return nestedIssue;
      }
    }
    return '';
  }

  function productionLineIssue(productId, outputQty, items, recipes) {
    const product = findItem(items, productId);
    if (!product) return 'Produk yang dipilih tidak ditemukan di master persediaan. Hapus lalu pilih produk kembali.';
    const outputType = product.itemType || 'finished';
    if (!['semi', 'finished', 'addon'].includes(outputType)) return `${product.name || 'Item'} bukan produk hasil produksi.`;
    const qty = Number(outputQty);
    if (!Number.isFinite(qty) || qty <= 0) return `Jumlah produksi ${product.name || 'produk ini'} harus lebih dari 0.`;
    const issue = productionRecipeIssue(productId, items, recipes);
    if (issue) return issue;
    try {
      recipeSummary(findRecipe(recipes, productId), items, recipes);
    } catch (error) {
      return `HPP resep ${product.name || 'produk ini'} belum dapat dihitung: ${error.message || 'periksa komposisi resep'}`;
    }
    return '';
  }

  function buildProductionPlan(productId, outputQty, items, recipes) {
    const product = findItem(items, productId);
    const qty = Number(outputQty);
    const issue = productionLineIssue(productId, outputQty, items, recipes);
    if (issue) throw new Error(issue);
    const recipe = findRecipe(recipes, productId);
    const ratio = qty / Number(recipe.yieldQty);
    const direct = (recipe.components || []).map(component => {
      const item = findItem(items, component.productId);
      if (!item) throw new Error(`Komponen resep tidak ditemukan: ${component.productId}`);
      const needed = Number(component.qty || 0) * ratio;
      const cost = needed * unitCost(item.id, items, recipes);
      return { item, qty: needed, unitCost: unitCost(item.id, items, recipes), value: cost, category: component.costCategory || normalizeCategory(item), stockTracked: tracksStock(item) };
    });
    const needsMap = new Map();
    for (const row of direct) {
      if (!row.stockTracked) continue;
      const id = String(row.item.id);
      const existing = needsMap.get(id) || { item: row.item, qty: 0 };
      existing.qty += row.qty;
      needsMap.set(id, existing);
    }
    const stockNeeds = [...needsMap.values()].map(entry => ({
      ...entry,
      available: stockOf(entry.item),
      shortage: Math.max(0, entry.qty - stockOf(entry.item))
    }));
    const shortages = stockNeeds.filter(entry => entry.shortage > EPSILON);
    const totalCost = direct.reduce((sum, row) => sum + row.value, 0);
    const summary = recipeSummary(recipe, items, recipes);
    return {
      product,
      recipe,
      outputQty: qty,
      ratio,
      direct,
      stockNeeds,
      shortages,
      totalCost,
      unitCost: totalCost / qty,
      summary
    };
  }

  function buildCombinedProductionPlan(lines, items, recipes) {
    if (!Array.isArray(lines) || !lines.length) throw new Error('Pilih minimal satu produk untuk diproduksi.');
    const plans = lines.map(line => buildProductionPlan(line.productId, line.qty, items, recipes));
    const needs = new Map();
    for (const plan of plans) for (const row of plan.stockNeeds) {
      const key = String(row.item.id), prior = needs.get(key) || { item: row.item, qty: 0 };
      prior.qty += row.qty; needs.set(key, prior);
    }
    const stockNeeds = [...needs.values()].map(row => ({ ...row, available: stockOf(row.item), shortage: Math.max(0, row.qty - stockOf(row.item)) }));
    return { plans, stockNeeds, shortages: stockNeeds.filter(row => row.shortage > EPSILON), totalCost: plans.reduce((sum, p) => sum + p.totalCost, 0), totalOutput: plans.reduce((sum, p) => sum + p.outputQty, 0) };
  }

  function aggregateStockDeductions(cartLines) {
    const totals = new Map();
    for (const line of cartLines || []) {
      if (line.isReturn) continue;
      const lineQty = Math.max(0, Number(line.qty || 0));
      for (const addon of line.addOns || []) {
        const productId = String(addon.stockProductId || '');
        const qty = Number(addon.stockQty || 0) * lineQty;
        if (!productId || !(qty > 0)) continue;
        totals.set(productId, (totals.get(productId) || 0) + qty);
      }
    }
    return [...totals].map(([productId, qty]) => ({ productId, qty }));
  }

  function normalizeUnit(unit) {
    const value = String(unit || '').trim().toLowerCase().replace(/\s+/g, '');
    const aliases = {
      gram: 'g', gr: 'g', grams: 'g', kilogram: 'kg', kilograms: 'kg', kilo: 'kg',
      milliliter: 'ml', millilitre: 'ml', mililiter: 'ml', milliliters: 'ml',
      liter: 'l', litre: 'l', liters: 'l', litres: 'l',
      pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', buah: 'pcs', unit: 'pcs'
    };
    return aliases[value] || value;
  }

  function defaultPurchaseFactor(purchaseUnit, baseUnit) {
    const purchase = normalizeUnit(purchaseUnit);
    const base = normalizeUnit(baseUnit);
    if (!purchase || !base) return null;
    const scales = {
      kg: { dimension: 'mass', scale: 1000 }, g: { dimension: 'mass', scale: 1 },
      l: { dimension: 'volume', scale: 1000 }, ml: { dimension: 'volume', scale: 1 }
    };
    const from = scales[purchase], to = scales[base];
    if (from && to && from.dimension === to.dimension) return from.scale / to.scale;
    if (purchase === base) return 1;
    // Package/count units may have a custom pack size configured by the user.
    return null;
  }

  function resolvePurchaseFactor(purchaseUnit, baseUnit, configuredFactor) {
    const automatic = defaultPurchaseFactor(purchaseUnit, baseUnit);
    if (automatic !== null) return automatic;
    const manual = Number(configuredFactor);
    return Number.isFinite(manual) && manual > 0 ? manual : 1;
  }

  function purchaseLandedCost({ qty, purchaseFactor, unitPrice, subtotal, discount, serviceFee, shipping }) {
    const quantity = Number(qty);
    const factor = Number(purchaseFactor);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Jumlah pembelian harus lebih dari nol.');
    if (!Number.isFinite(factor) || factor <= 0) throw new Error('Faktor konversi pembelian harus lebih dari nol.');
    const baseQty = quantity * factor;
    const lineSubtotal = quantity * Number(unitPrice || 0);
    const sub = Number(subtotal || 0);
    const total = Math.max(0, sub - Number(discount || 0) + Number(serviceFee || 0) + Number(shipping || 0));
    const lineTotal = sub > 0 ? lineSubtotal / sub * total : 0;
    return { baseQty, lineSubtotal, landedCost: lineTotal, baseUnitCost: baseQty > 0 ? lineTotal / baseQty : 0, purchaseFactor: factor };
  }

  root.UMKMCore = {
    COST_CATEGORIES,
    findItem,
    findRecipe,
    normalizeCategory,
    tracksStock,
    stockOf,
    unitCost,
    recipeSummary,
    wouldCreateCycle,
    validateRecipe,
    productionRecipeIssue,
    productionLineIssue,
    buildProductionPlan,
    buildCombinedProductionPlan,
    aggregateStockDeductions,
    normalizeUnit,
    defaultPurchaseFactor,
    resolvePurchaseFactor,
    purchaseLandedCost
  };
})(typeof window !== 'undefined' ? window : globalThis);
