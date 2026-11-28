const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const cap = JSON.parse(read('capacitor.config.json'));
const app = read('www/app.js');
const umkmModule = read('www/umkm-module.js');
const main = read('electron/main.cjs');
const localServer = read('electron/local-server.cjs');
const androidServer = read('native/server/PosMiniServerPlugin.java');
const androidPrinter = read('native/android/src/main/java/id/posmini/tokokelontong/PosMiniPrinterPlugin.java');

// Independent install identities.
assert.equal(pkg.name, 'umkm-pos-multimode');
assert.equal(pkg.build.appId, 'id.umkmpos.multimode.desktop');
assert.equal(cap.appId, 'id.umkmpos.multimode');

// Desktop Chromium/profile storage and Server DB must use the UMKM-only folder/file.
assert.match(main, /app\.setPath\('userData',\s*umkmUserDataPath\)/);
assert.match(main, /app\.setPath\('sessionData',\s*path\.join\(umkmUserDataPath,\s*'Session'\)\)/);
assert.match(main, /APP_DATA_DIR_NAME\s*=\s*'UMKM POS'/);
assert.match(localServer, /'umkm-pos-server-db\.json'/);
assert.doesNotMatch(localServer, /'posmini-server-db\.json'/);

// Browser storage keys must not read, write, or clear legacy POS Mini records.
for (const source of [app, umkmModule]) {
  const keys = [...source.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(['"]([^'"]+)['"]/g)].map(x => x[1]);
  assert.ok(keys.length > 0, 'Expected persistent localStorage keys');
  assert.ok(keys.every(key => key.startsWith('umkm_')), `Non-UMKM storage key found: ${keys.filter(key => !key.startsWith('umkm_')).join(', ')}`);
}
assert.match(app, /key\.startsWith\('umkm_'\)/);
assert.doesNotMatch(app, /localStorage\.(?:getItem|setItem|removeItem)\(['"]posmini_/);
assert.match(app, /UMKM-POS-Full-Backup-/);
assert.match(app, /UMKM-POS-FULL-BACKUP/);

// Android private database/preferences and generated PDF directories are UMKM-specific.
assert.match(androidServer, /"umkm_server\.db"/);
assert.match(androidServer, /"umkm_server_terminal"/);
assert.match(androidServer, /"umkm_server"/);
assert.doesNotMatch(androidServer, /"posmini_server(?:\.db|_terminal)?"/);
assert.match(androidPrinter, /"UMKM POS\/Struk"/);
assert.match(androidPrinter, /"UMKM POS\/Barcode"/);
assert.doesNotMatch(androidPrinter, /"POSMini\//);

console.log('PASS: UMKM POS uses independent Android, Electron, localStorage, database, backup, and PDF storage namespaces.');
