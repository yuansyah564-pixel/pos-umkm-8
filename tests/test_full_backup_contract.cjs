'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');
const os = require('node:os');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'www', 'app.js'), 'utf8');
const bridge = fs.readFileSync(path.join(__dirname, '..', 'www', 'posmini-server-bridge.js'), 'utf8');
const androidServer = fs.readFileSync(path.join(__dirname, '..', 'native', 'server', 'PosMiniServerPlugin.java'), 'utf8');
assert.match(bridge, /restoreServerBackupSnapshot/ , 'bridge exposes Server restore');
assert.match(androidServer, /getServerSnapshot\(PluginCall call\)/, 'Android Server exports persistent snapshot');
assert.match(androidServer, /restoreServerBackupSnapshot\(PluginCall call\)/, 'Android Server restores persistent snapshot');
assert.match(androidServer, /w\.delete\(\"transactions\", null, null\)/, 'Android restore replaces Server transaction ledger');
const start = app.indexOf("const LEGACY_POSMINI_BACKUP_SECRET=");
const end = app.indexOf('\nasync function download(', start);
assert.ok(start >= 0 && end > start, 'backup codec section is present');
const codec = app.slice(start, end) + `\nglobalThis.__backupApi = { openEncryptedBackup, createEncryptedBackup, normalizeRestoredDb, backupDataCounts, sanitizeBackupCashSessions, sanitizeBackupPendingSales, UMKM_POS_APP_ID, UMKM_POS_APP_VERSION };`;

const arrayKeys = ['products','recipes','productionRuns','addonGroups','categories','suppliers','racks','purchases','sales','mutations','stocktakes','outgoing','promos','expenses','debts','deposits','activity','priceChanges','planograms','planogramRacks','stocktakeSchedules','cashSessions','employees','attendance','attendanceConfirmations','cart','monthlySchedules','hppPlans','customerInvoices','salesReturns','pendingReturnLines','purchaseLimits','targets','salesTargets','members','consignmentSuppliers','consignmentReceipts'];
const initial = { settings: { pageAccess: {}, ownerProfile: {} } };
for (const key of arrayKeys) initial[key] = [];
const context = vm.createContext({
  crypto: crypto.webcrypto,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  structuredClone,
  btoa: globalThis.btoa,
  atob: globalThis.atob,
  initial,
  console,
  Date,
  JSON,
  Math,
  Promise,
});
vm.runInContext(codec, context, { filename: 'backup-codec-test.js' });
const api = context.__backupApi;

async function encryptLegacyFixture(data) {
  const secret = 'PMini#Bkp_7xQ!29vL@4zK';
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = await new Promise((resolve, reject) => crypto.pbkdf2(secret, salt, 250000, 32, 'sha256', (err, k) => err ? reject(err) : resolve(k)));
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(data))), cipher.final(), cipher.getAuthTag()]);
  return { format: 'POSMINI-JSON-BACKUP', version: 1, algorithm: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: 250000, salt: salt.toString('base64'), iv: iv.toString('base64'), payload: encrypted.toString('base64') };
}

(async () => {
  const legacyData = {
    settings: { storeName: 'Contoh Warung', ownerProfile: { userId: 'OWNER-TEST', name: 'Owner Test' }, ownerPasswordHash: 'hash-test' },
    products: [{ id: 'P-1', name: 'Produk Uji', stock: 12 }],
    racks: [{ id: 'R-1', name: 'Rak Uji' }],
    purchases: [{ id: 'B-1', total: 10000 }],
    sales: [],
    consignmentSuppliers: [{ id: 'SUP-T-1', name: 'Supplier Titipan' }],
    consignmentReceipts: [{ id: 'RCP-T-1', total: 5000 }],
  };
  const legacyEnvelope = await encryptLegacyFixture(legacyData);
  const imported = await api.openEncryptedBackup(legacyEnvelope);
  assert.equal(imported.legacy, true, 'legacy POS Mini backup remains importable');
  assert.equal(imported.db.products.length, 1, 'legacy products survive import');
  assert.equal(imported.db.purchases.length, 1, 'legacy purchases survive import');
  assert.equal(imported.db.recipes.length, 0, 'missing newer arrays are safely initialized');

  const bundle = {
    db: imported.db,
    runtime: { ownerUserId: 'OWNER-TEST', ownerHash: 'hash-test', workspaceMode: 'server' },
    serverData: null,
    manifest: { createdAt: new Date().toISOString(), appId: api.UMKM_POS_APP_ID, appVersion: api.UMKM_POS_APP_VERSION, backupType: 'FULL', serverIncluded: false, counts: api.backupDataCounts(imported.db) },
  };
  const safeCashSessions = api.sanitizeBackupCashSessions([{ id: 'S-1', serverSessionToken: 'DO-NOT-BACKUP', closed: false }]);
  assert.equal('serverSessionToken' in safeCashSessions[0], false, 'active Server session tokens are excluded');
  const safePending = api.sanitizeBackupPendingSales([{ sale: { id: 'TX-PENDING' }, sessionToken: 'DO-NOT-BACKUP', status: 'pending' }]);
  assert.equal('sessionToken' in safePending[0], false, 'pending-sale authentication tokens are excluded');
  assert.equal(safePending[0].sale.id, 'TX-PENDING', 'pending sale payload remains available for later retry');

  const fullEnvelope = await api.createEncryptedBackup(bundle);
  assert.equal(fullEnvelope.format, 'UMKM-POS-FULL-BACKUP', 'new backup has UMKM identity');
  assert.equal(fullEnvelope.applicationId, 'id.umkmpos.multimode', 'new backup is scoped to UMKM POS');
  assert.equal(fullEnvelope.algorithm, 'AES-256-GCM', 'new backup is encrypted with AES-GCM');
  const restored = await api.openEncryptedBackup(fullEnvelope);
  assert.equal(restored.legacy, false, 'new UMKM backup is recognized');
  assert.equal(restored.db.products[0].id, 'P-1', 'new backup round-trip preserves product');
  assert.equal(restored.db.purchases[0].id, 'B-1', 'new backup round-trip preserves purchase');
  assert.equal(restored.db.consignmentSuppliers[0].id, 'SUP-T-1', 'new backup round-trip preserves consignment suppliers');
  assert.equal(restored.db.consignmentReceipts[0].id, 'RCP-T-1', 'new backup round-trip preserves consignment receipts');
  assert.equal(restored.db.recipes.length, 0, 'backup does not invent recipes absent from source');

  const tampered = { ...fullEnvelope, applicationId: 'id.other.application' };
  await assert.rejects(() => api.openEncryptedBackup(tampered), /bukan milik UMKM POS/, 'backup from another app is rejected');

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'umkm-backup-server-'));
  const server = new PosMiniLocalServer({ userDataPath: temp });
  try {
    server.db.employees = [{ nik: 'KASIR1', name: 'Kasir' }];
    server.db.devices = [{ deviceId: 'D-1', active: true }];
    server.db.sessions = [{ nik: 'KASIR1' }];
    server.db.terminal = { deviceId: 'SERVER-OLD' };
    await server.restoreBackupSnapshot({
      storeId: 'STORE-BACKUP', masterData: { products: [{ id: 'P-1', stock: 8 }] }, masterUpdatedAt: 123,
      transactions: [{ clientId: 'TX-1', cashierNik: 'KASIR1', payload: { id: 'TX-1', total: 20000 } }],
      stockOps: [{ opId: 'OP-1', productId: 'P-1', delta: -2, createdAt: 456 }],
      shifts: [{ shiftId: 'SHIFT-1', nik: 'KASIR1', openedAt: 10, status: 'closed', opened: { id: 'SHIFT-1' }, closed: { closed: true } }],
    });
    const snapshot = server.getSnapshot().serverData;
    assert.equal(snapshot.storeId, 'STORE-BACKUP', 'Server store identity is restored');
    assert.equal(snapshot.transactions.length, 1, 'Server transaction ledger is restored');
    assert.equal(snapshot.stockOps.length, 1, 'Server stock ledger is restored');
    assert.equal(snapshot.shifts.length, 1, 'Server shift ledger is restored');
    assert.equal(server.db.devices.length, 0, 'paired device credentials are not restored');
    assert.equal(server.db.sessions.length, 0, 'live login sessions are not restored');
    assert.equal(server.db.employees.length, 0, 'employees are re-published from the restored master');
    assert.equal(server.db.terminal, null, 'Server terminal must be re-established after restore');
    assert.equal(server.getSnapshot().activeLocks.length, 0, 'restored backup has no active authentication locks');
    const restarted = new PosMiniLocalServer({ userDataPath: temp });
    assert.equal(restarted.getSnapshot().serverData.transactions.length, 1, 'restored Server ledger persists after restart');
    assert.equal(restarted.getSnapshot().serverData.storeId, 'STORE-BACKUP', 'restored store identity persists after restart');
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log('PASS: UMKM full-backup encryption, legacy import, round-trip, Server snapshot restore, and security reset.');
})().catch(error => { console.error(error); process.exit(1); });
