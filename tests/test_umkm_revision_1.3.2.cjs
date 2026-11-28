'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const mod = fs.readFileSync(path.join(root, 'www/umkm-module.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www/umkm-theme.css'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const check = (ok, message) => { assert.ok(ok, message); console.log('PASS ' + message); };

check(pkg.version === '1.3.9', 'package version is 1.3.9 hotfix continuation');
check(/UMKM_POS_APP_VERSION='1\.3\.9'/.test(app), 'backup app version is 1.3.9');
check(/consignmentSuppliers:\[\]/.test(app) && /consignmentReceipts:\[\]/.test(app) && /consignmentPOs:\[\]/.test(app) && /consignmentReturns:\[\]/.test(app) && /masterSchedules:\[\]/.test(app) && /purchaseOrders:\[\]/.test(app), 'new purchasing, consignment and schedule collections have defaults');
const backup = app.slice(app.indexOf('function backupArrayKeys'), app.indexOf('function backupDataCounts'));
check(['consignmentSuppliers','consignmentReceipts','consignmentPOs','consignmentReturns','masterSchedules','purchaseOrders'].every(k => backup.includes(`'${k}'`)), 'supplier, PO, receipt, return, schedule and purchase-order data are backed up');
check(/consignmentPOs','consignmentReturns','masterSchedules','purchaseOrders'/.test(app), 'new master data collections are included in Server/Kasir sync');

for (const page of ['consignmentMenu','consignmentSuppliers','consignmentReceipts','consignmentReceiptEditor','consignmentProducts','consignmentStock','consignmentProductEditor','consignmentPOs','consignmentPOEditor','consignmentReturns','consignmentReturnEditor','purchaseReceipts','purchasePreOrders','outgoingEditor','masterSchedules']) {
  check(new RegExp(`${page}:`).test(mod), `${page} is registered in the UMKM module`);
  check(new RegExp(`'${page}'`).test(app), `${page} is included in global page navigation`);
}

const hub = mod.slice(mod.indexOf('function v132ConsignmentMenu'), mod.indexOf('function v132ConsignmentProducts'));
check(/consignmentSuppliers[\s\S]*consignmentPOs[\s\S]*consignmentReceipts[\s\S]*consignmentReturns[\s\S]*consignmentProducts[\s\S]*consignmentStock/.test(hub), 'Produk Titipan main page is a submenu hub for Supplier, PO, Receipt, Retur, List Produk and Stock');
check(!/stat\(|Tambah Produk/.test(hub), 'Produk Titipan hub has no top summary cards or Add Product action');
const productList = mod.slice(mod.indexOf('function v132ConsignmentProducts'), mod.indexOf('function v132ConsignmentStock'));
check(/id="umConsignmentAddProductV132"/.test(productList), 'Add Product action is located in List Produk');
check(/function v132OpenSupplierRequired/.test(mod) && /window\.umReturnAfterSupplierSave='products'/.test(mod), 'new product prompts to add a supplier and returns to List Produk after saving supplier');
const editor = mod.slice(mod.indexOf('function v132ConsignmentProductEditor'), mod.indexOf('function v132OpenSupplierRequired'));
check(/name="sku"/.test(editor) && /name="supplierId"/.test(editor) && /name="purchasePrice"/.test(editor) && /name="sell"/.test(editor), 'consignment editor has supplier, six-digit SKU, purchase price and selling price fields');
check(!/name="plu"|barcode|Cetak/.test(editor), 'consignment Add Product form has no separate PLU, barcode display or print action');
check(/SKU otomatis, unik, dan tepat 6 digit/.test(editor), 'consignment SKU is displayed as one six-digit identity');
check(/function generateSixDigitSku/.test(mod) && /product\.sku=sku;product\.code=sku;delete product\.plu/.test(mod), 'finished and consignment product identifiers are migrated to one unique six-digit SKU');
const skuSource = mod.slice(mod.indexOf('function generateSixDigitSku'), mod.indexOf('function newConsignmentSku'));
const skuContext = { db: { products: [{ id:'a', sku:'120001' }, { id:'b', code:'120002' }] }, Math };
vm.runInNewContext(`${skuSource};globalThis.makeSku=generateSixDigitSku;`, skuContext);
const sku = skuContext.makeSku();
check(/^\d{6}$/.test(sku), 'automatic SKU contains exactly six numeric digits');
check(!['120001','120002'].includes(sku), 'automatic SKU avoids existing six-digit identifiers');
check(/function code128Svg/.test(mod) && /CODE128_PATTERNS/.test(mod), 'central SKU label printing supports Code 128');
const printSource = mod.slice(mod.indexOf('function v132UniqueSkuPrintMarkup'), mod.indexOf('function v132PrintSelectedSkus'));
check(/v132SkuType/.test(printSource) && /v132SkuPrint/.test(printSource) && /Produk Jadi/.test(printSource) && /Produk Titipan/.test(printSource), 'Cetak SKU menu filters finished and consignment products');
check(/data-settings-section="operations"/.test(app) && /section==='operations'[\s\S]*?skuPrint/.test(app), 'Cetak SKU is placed in Pengaturan Operasional');
check(/function v132ConsignmentPriceSuggest\(/.test(mod) && /choices=\[10,20,30\]/.test(mod) && /Keuntungan/.test(mod) && /Margin/.test(mod) && /v132PriceAgain/.test(mod) && /v132PriceOK/.test(mod), 'three selling-price suggestions show profit and margin with Oke/Pilih Ulang confirmation');

const po = mod.slice(mod.indexOf('function v132POsPage'), mod.indexOf('function v132ReceiptList'));
check(/consignmentPOs/.test(po) && /receivedQty/.test(mod) && /status:'open'/.test(mod), 'consignment PO records ordered quantity and received progress');
const receiptEditor = mod.slice(mod.indexOf('function v132ReceiptEditorPage'), mod.indexOf('function v132ReturnsPage'));
check(/v134PurchasePoStatus\(po\)!=='complete'/.test(receiptEditor) && /qtyOrdered/.test(receiptEditor) && /receivedQty/.test(receiptEditor) && /remaining/.test(receiptEditor) && /consignmentPOs/.test(receiptEditor), 'Receipt selects outstanding PO and supports remaining quantities after partial receipt');
check(/name="poId"/.test(receiptEditor), 'Receipt form supports direct receipt without a PO');
check(/safeUpdateStock\(p,line\.qty,id,'Receipt Produk Titipan'/.test(mod), 'consignment Receipt adds only actual received quantities to stock');
check(/db\.consignmentReceipts\.unshift\(record\)/.test(mod), 'consignment Receipt record is saved');
check(/v132ReceiptShare\(/.test(mod) && /wa\.me\//.test(mod) && /Kirim WhatsApp/.test(mod) && /Cetak Receipt/.test(mod), 'Receipt detail supports print and WhatsApp sharing');

check(/function v132SelectReturnSupplier\(/.test(mod) && /v132ReturnSupplierSearch/.test(mod) && /Ketik nama supplier/.test(mod) && !/Scan/.test(mod.slice(mod.indexOf('function v132SelectReturnSupplier'), mod.indexOf('function v132ReturnEditorPage'))), 'Retur Supplier begins with typed supplier search and no barcode scan');
check(/consignmentProducts\(\)\.filter\(p=>String\(p\.supplierId\)===String\(d\.supplierId\)\)/.test(mod), 'return product list is restricted to selected supplier');
check(/allStock\(p\)\+1e-8<qty/.test(mod) && /Retur Supplier Produk Titipan/.test(mod), 'supplier return validates available stock before reducing inventory');
check(/activityBefore=\(db\.activity\|\|\[\]\)\.slice\(\)/.test(mod) && /dbBefore=localStorage\.getItem\('umkm_db'\)/.test(mod), 'supplier return keeps snapshots for transaction rollback');

check(/function v132OutgoingEditorPage\(/.test(mod) && /v132-category-grid/.test(mod) && /Bahan Baku/.test(mod) && /Produk Jadi/.test(mod) && /Produk Titipan/.test(mod) && /Kemasan/.test(mod) && /Operasional/.test(mod), 'outgoing note opens a dedicated full page and starts from inventory category selection');
check(/v132OutgoingScan/.test(mod) && /BarcodeDetector/.test(mod) && /v132OutgoingSearch/.test(mod), 'outgoing product picker supports text search and camera barcode scanning');
check(/outgoingEditor:'Tambah Catatan Barang Keluar'/.test(mod), 'outgoing editor is a separate page');
check(/function v132PurchaseLanding\(/.test(mod) && /purchasePreOrders[\s\S]*?purchaseReceipts[\s\S]*?returns[\s\S]*?suppliers[\s\S]*?debts/.test(mod), 'Pembelian Persediaan opens a five-option landing page');

check(/section==='cashierSettingsMenu'\) return isServerWorkspace\(\)\?[\s\S]*?data-settings-section=\"cashier\"/.test(app), 'Server mode keeps Layout Kasiran admin-only and separate from cashier device settings');
check(/section==='operations'[\s\S]*?Cetak SKU/.test(app) && /data-settings-section="operations"/.test(app), 'Cetak SKU is separate under Pengaturan Operasional');
check(/function v132MasterSchedulesPage\(/.test(mod) && /Kode Jadwal/.test(mod) && /Nama Jadwal/.test(mod) && /Jam Mulai/.test(mod) && /Jam Selesai/.test(mod) && /Durasi Otomatis/.test(mod), 'Master Jadwal allows custom code, name, start and end time with automatic duration');
check(/function shiftEndDateTime\([\s\S]*?custom\?\.endTime/.test(app) && /masterScheduleCodes\(/.test(app), 'custom master schedules feed employee shift and attendance calculations');
check(/masterSchedulesInitialized/.test(app) && /function masterScheduleCodes\(\)\{return \(Array\.isArray/.test(app), 'user can intentionally remove every master schedule without defaults being recreated on next launch');
check(/masterSchedules:'settings'/.test(mod) && /masterSchedules/.test(backup), 'Master Jadwal is navigable and included in backup');
check(/umkmNavigationStack\.push\(before\)/.test(mod) && /umkmBackToPrevious=function/.test(mod), 'navigation Back returns to the actual previous page');
check(/if\(currentPage==='settings'\)v132BindNewPages\(\)/.test(mod), 'settings page mounts and binds Cetak SKU controls after the base settings render');
check(/item\('purchases','purchases','Pembelian Persediaan'\)/.test(mod) && !/item\('suppliers','supplier','Supplier'\)/.test(mod.slice(mod.indexOf('function setupNav'), mod.indexOf('U.install='))), 'Supplier is accessed from the Pembelian Persediaan hub, not duplicated as a top-level sidebar menu');
check(/Cari SKU \/ kode \/ barcode \/ nama produk/.test(app), 'product exclusion search uses SKU terminology');
check(/Ringkasan Produk Titipan/.test(mod), 'consignment summary is available from Dashboard rather than the module home');
check(/@media\(max-width:760px\)/.test(css), 'current inventory pages retain responsive mobile styling');

console.log('UMKM POS 1.3.2 feature regression checks passed on 1.3.9 release.');
