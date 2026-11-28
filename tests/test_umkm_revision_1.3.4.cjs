'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const mod = fs.readFileSync(path.join(root, 'www/umkm-module.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const check = (ok, message) => { assert.ok(ok, message); console.log('PASS ' + message); };

check(pkg.version === '1.3.9', 'release metadata is 1.3.9');
check(/UMKM_POS_APP_VERSION='1\.3\.9'/.test(app), 'backup version metadata is 1.3.9');

const cartStart = mod.indexOf('async function umkmAddCart');
const cartEnd = mod.indexOf('\n', cartStart);
const cart = mod.slice(cartStart, cartEnd > cartStart ? cartEnd : cartStart + 3000);
check(/id="umStockEmptyCancel"/.test(cart) && /id="umStockEmptyGo"/.test(cart), 'out-of-stock popup contains both expected controls');
check(/const cancel=\$\('#umStockEmptyCancel'\),proceed=\$\('#umStockEmptyGo'\)/.test(cart), 'Auto Production popup binds both controls directly');
check(/if\(cancel\)cancel\.onclick=\(\)=>closeModal\(\)/.test(cart) && /if\(proceed\)proceed\.onclick=\(\)=>\{closeModal\(\);autoProductionDraft=/.test(cart), 'Cancel only closes popup while confirm opens Auto Production');

const purchaseItemPicker = mod.slice(mod.indexOf('function openPurchaseItemPicker'), mod.indexOf('function updatePurchaseEditorFromForm'));
check(purchaseItemPicker.includes('if(purchaseDraft?.supplierId)') && purchaseItemPicker.includes("available=available.filter(p=>String(p.supplierId||p.defaultSupplierId||'')===String(purchaseDraft.supplierId))"), 'standard purchase PO and direct Receipt product pickers filter by selected supplier');
const purchaseCommit = mod.slice(mod.indexOf('function commitPurchaseOrderEditor'), mod.indexOf('function commitPurchaseEditor'));
check(/const items=d\.items\.map\(/.test(purchaseCommit) && !/receiptDraftItems/.test(purchaseCommit), 'standard purchase PO commits its own item lines and does not reference Receipt draft state');
check(/um-purchase-section-head/.test(mod) && /id=\"umPurchaseAddItem\"/.test(mod) && /Tambah Item Pesanan/.test(mod), 'raw material PO and Receipt add-item button is positioned in the item-list heading');
const receiptCommit = mod.slice(mod.indexOf('function commitPurchaseEditor'), mod.indexOf('function bindPurchaseEditor'));
check(/receiptDraftItems/.test(receiptCommit) && /filter\(x=>Number\(x\.qty\)>0\)/.test(receiptCommit), 'standard purchase Receipt commits only quantities actually received');
check(/receivedQty/.test(receiptCommit) && /qtyOrdered/.test(receiptCommit), 'standard purchase Receipt tracks partial PO receipt quantities');

const consignmentPO = mod.slice(mod.indexOf('function v132POEditorPage'), mod.indexOf('function v132ReceiptEditorPage'));
check(/name="supplierId"/.test(consignmentPO) && /id="v132POAddLine"/.test(consignmentPO), 'consignment PO requires a supplier and has a product-add action');
check(/Tambah Produk/.test(consignmentPO) && /Ringkasan PO/.test(consignmentPO) && /name="discount"/.test(consignmentPO) && /name="serviceFee"/.test(consignmentPO) && /name="shipping"/.test(consignmentPO), 'consignment PO form mirrors purchase summary and charges');
const consignmentPicker = mod.slice(mod.indexOf('function v132ConsignmentPOProductPicker'), mod.indexOf('function v132ReceiptList'));
check(/function v132ConsignmentPOProductPicker/.test(consignmentPicker) && /if\(!d\?\.supplierId\)/.test(consignmentPicker) && /consignmentProducts\(\)\.filter\(p=>String\(p\.supplierId\)===String\(d\.supplierId\)/.test(consignmentPicker), 'consignment PO product picker is filtered to selected supplier');

const consignmentReceipt = mod.slice(mod.indexOf('function v132ReceiptEditorPage'), mod.indexOf('function v132ReturnsPage'));
check(/name="poId"/.test(consignmentReceipt) && /v134PurchasePoStatus\(po\)!=='complete'/.test(consignmentReceipt), 'consignment Receipt selects only PO with remaining quantities');
check(/qtyOrdered/.test(consignmentReceipt) && /receivedQty/.test(consignmentReceipt) && /max="\$\{locked\?remaining:''\}"/.test(consignmentReceipt), 'consignment Receipt supports partial quantity up to outstanding PO balance');
check(/readonly/.test(consignmentReceipt) && /Tanpa PO/.test(consignmentReceipt), 'PO-linked product identity and purchase price are locked while direct Receipt remains possible');
const bindStart = mod.indexOf('function v132BindNewPages');
const bindEnd = mod.indexOf('\n  function ', bindStart + 30);
const bindings = mod.slice(bindStart, bindEnd > bindStart ? bindEnd : undefined);
check(/purchaseType:'consignment'/.test(bindings) && /safeUpdateStock\(product,line\.qty/.test(bindings) && /db\.purchases\.unshift\(purchaseRecord\)/.test(bindings), 'consignment Receipt updates stock by actual quantity and records shared purchase accounting');
check(/dbSnap=localStorage\.getItem\('umkm_db'\)/.test(bindings) && /snapshots=new Map/.test(bindings) && /catch\(err\)\{for\(const \[pid,snap\] of snapshots\)/.test(bindings), 'consignment Receipt has rollback snapshots on save failure');
check(/TOTAL PO:/.test(mod) && /Subtotal:/.test(mod) && /Biaya layanan:/.test(mod) && /Ongkir:/.test(mod), 'PO WhatsApp recap includes line items and complete cost summary');
check(/TOTAL RECEIPT:/.test(mod) && /Status pembayaran:/.test(mod) && /Sisa hutang:/.test(mod), 'Receipt WhatsApp and printable detail include cost breakdown and payment status');
check(mod.includes("const url='https://wa.me/'+normalized") && /const normalized=digits\?\(digits\.startsWith\('0'\)/.test(mod), 'WhatsApp targets supplier phone when available and opens generic chat chooser when blank');

const thermal = mod.slice(mod.indexOf('function v132ThermalSkuHtml'), mod.indexOf('function v132ReceiptShare'));
check(/skuThermalPaper/.test(mod) && /58mm/.test(thermal) && /80mm/.test(thermal), 'thermal SKU supports 58 mm and 80 mm paper settings');
check(/display:flex;flex-direction:column/.test(thermal) && !/grid-template-columns/.test(thermal), 'thermal SKU layout is portrait and vertically stacked, not a side-by-side grid');
check(/code128Svg\(p\.sku/.test(thermal) && /window\.PosMiniPrinter\?\.printHtmlPdf/.test(thermal), 'thermal SKU prints readable Code 128 labels to configured Bluetooth printer bridge');
check(/window\.PosMiniDesktop\?\.printHtml/.test(thermal) && /window\.print\(\)/.test(thermal), 'desktop and browser thermal printing fallbacks are available');

const skuSettings = mod.slice(mod.indexOf('function v132UniqueSkuPrintMarkup'), mod.indexOf('function v132PrintSelectedSkus'));
check(/v132SkuSettings/.test(skuSettings) && /Cetak Thermal/.test(skuSettings), 'SKU page exposes settings and thermal printing actions');

console.log('UMKM POS 1.3.4 regression checks passed against 1.3.9.');
