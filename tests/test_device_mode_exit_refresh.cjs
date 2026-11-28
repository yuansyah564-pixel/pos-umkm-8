const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');

(async () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'www/styles.css'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
  const bridge = fs.readFileSync(path.join(root, 'www/posmini-server-bridge.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'electron/preload.cjs'), 'utf8');
  const local = fs.readFileSync(path.join(root, 'electron/local-server.cjs'), 'utf8');
  const native = fs.readFileSync(path.join(root, 'native/server/PosMiniServerPlugin.java'), 'utf8');

  assert.match(html, /id="headerRefreshBtn"[\s\S]*?id="settingsBackBtn"/);
  assert.match(css, /\.header-refresh-btn/);
  assert.match(app, /id="exitDeviceMode"/);
  assert.match(app, /function startDeviceModeExit\(\)/);
  assert.match(app, /Verifikasi PIN Owner/);
  assert.match(app, /if\(!ownerHash\)\{showDeviceExitConfirmation\(\);return;\}/);
  assert.match(app, /Apakah kamu yakin ingin keluar dari mode perangkat\?/);
  assert.match(app, /Aplikasi akan menghapus semua data, cadangkan terlebih dahulu!/);
  assert.match(app, /id="deviceExitBackup"/);
  assert.match(app, /id="deviceExitContinue"/);
  assert.match(app, /Logout telah selesai, aplikasi akan menutup otomatis\./);
  assert.match(app, /const bundle=await buildCompleteBackupBundle\(\)/);
  assert.match(app, /createEncryptedBackup\(bundle\)/);
  assert.match(app, /UMKM-POS-Full-Backup-/);
  assert.match(app, /saveToDownloads\(/);
  assert.match(bridge, /resetData: async/);
  assert.match(main, /posmini-file:save-download/);
  assert.match(preload, /saveToDownloads: invoke\('posmini-file:save-download'\)/);
  assert.match(local, /async resetData\(\)/);
  assert.match(native, /resetServerData\(PluginCall call\)/);
  for (const id of ['refreshPOSMaster', 'refreshTagPrices', 'refreshCashierMaster', 'refreshPairedDevices', 'printerRefresh']) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(app, new RegExp(`id="${escaped}"[^>]*hidden`), `Legacy refresh control ${id} must be hidden`);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-reset-test-'));
  try {
    const server = new PosMiniLocalServer({ userDataPath: dir });
    server.db.transactions.push({ clientId: 'sale-1', payload: { id: 'sale-1' } });
    server.pairingCodes.set('PAIR', Date.now() + 60000);
    server.failedLogins.set('TEST', 3);
    await server.persist();
    assert.equal(fs.existsSync(path.join(dir, 'umkm-pos-server-db.json')), true);
    const result = await server.resetData();
    assert.equal(result.ok, true);
    assert.equal(server.db.transactions.length, 0);
    assert.equal(server.pairingCodes.size, 0);
    assert.equal(server.failedLogins.size, 0);
    assert.equal(fs.existsSync(path.join(dir, 'umkm-pos-server-db.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('PASS: header refresh, optional Owner verification, backup-first device exit, and native Server reset are wired.');
})().catch(err => { console.error(err); process.exit(1); });
