'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const app = read('www/app.js');
const home = read('www/umkm-module.js');
const native = read('native/server/PosMiniServerPlugin.java');
const desktopServer = read('electron/local-server.cjs');
const workflow = read('.github/workflows/main.yml');
const pkg = JSON.parse(read('package.json'));
const pass = (value, label) => { assert.ok(value, label); console.log('PASS ' + label); };

pass(pkg.version === '1.3.9' && /UMKM_POS_APP_VERSION='1\.3\.9'/.test(app), 'Version 1.3.9 is consistent');
pass(/cashierMode\?\[[\s\S]*?\['pos','Kasir'[\s\S]*?\['attendance','Absen'[\s\S]*?\['settings','Pengaturan Printer'[\s\S]*?\]:/.test(home), 'Cashier Home has exactly Kasir, Absen, and Pengaturan Printer shortcuts');
pass(/settings-cashier-menu[\s\S]*?row\('Pengaturan Printer'[\s\S]*?row\('Pengaturan Struk'[\s\S]*?data-go="attendance"[\s\S]*?id="cashierLogout"/.test(app), 'Cashier settings include Printer, Receipt, Absen, and Logout');
pass(/const show=cashierMode\?key==='cashierSettingsMenu':key!=='cashierData'/.test(app), 'Cashier Settings directory hides all unrelated administration options');
pass(/section==='cashierSettingsMenu'\) return isServerWorkspace\(\)\?[\s\S]*?Layout Kasiran[\s\S]*?Pengaturan Printer[\s\S]*?Pengaturan Struk/.test(app), 'Product layout is only exposed in Server mode');
pass(/if\(!isServerWorkspace\(\)&&k==='dashboard'\)\{toast\('Kasir tidak bisa mengakses'\)/.test(app), 'Dashboard remains blocked in Cashier mode');
pass(/async function logoutCashierDevice\([\s\S]*?Konfirmasi Logout Kasir[\s\S]*?Tutup shift kasir terlebih dahulu[\s\S]*?pendingServerSales\(\)[\s\S]*?auth\/logout[\s\S]*?umkm_workspace_mode[\s\S]*?window\.location\.reload\(\)/.test(app), 'Logout confirms, protects active shifts and pending sales, releases device session, and returns to mode picker');
pass(/async function syncServerEmployeeMaster\([\s\S]*?setEmployees\(payload\)[\s\S]*?Jumlah akun karyawan di database Server/.test(app), 'Server employee credential synchronization is verified');
const openShiftSource = app.slice(app.indexOf('function openShiftForm()'), app.indexOf('\nasync function closeShiftForm'));
pass(/syncServerEmployeeMaster\(\)[\s\S]*?\/api\/v1\/auth\/login[\s\S]*?\/api\/v1\/shifts\/open/.test(openShiftSource) && !/flushServerMasterData\(\)|\/api\/v1\/employees/.test(openShiftSource), 'Shift opening syncs credentials only and avoids a full master publish');
pass(/serverSocket\.bind\(new InetSocketAddress\(InetAddress\.getByName\("0\.0\.0\.0"\), requestedPort\), 50\)/.test(native), 'Android LAN Server binds to all network interfaces');
pass(/localServerSocket = new ServerSocket\(0, 50, InetAddress\.getByName\("127\.0\.0\.1"\)\)/.test(native), 'Same-device Server cashier uses a separate private loopback listener');
pass(/name\.startsWith\("rmnet"\)[\s\S]*?continue[\s\S]*?name\.startsWith\("wlan"\)[\s\S]*?priority = 0/.test(native), 'Android address discovery prefers Wi-Fi and filters cellular/VPN interfaces');
pass(/ipAddresses[\s\S]*?bindAddress/.test(native) && /ipAddresses/.test(desktopServer), 'LAN Server diagnostics expose candidate IP addresses');
pass(/changedNiks[\s\S]*?failedLogins\.remove\(changedNik\); loginAttempts\.remove\(changedNik\)/.test(native), 'Android credential master replacement clears lockouts only for changed credentials');
pass(/for \(const nik of changed\) \{ this\.failedLogins\.delete\(nik\); this\.failedLogins\.delete\(`\$\{nik\}:count`\); \}/.test(desktopServer), 'Windows Server clears lockouts only when employee credentials change');
pass(/build-android-apk:[\s\S]*?assembleDebug[\s\S]*?build-windows-exe:[\s\S]*?desktop:build[\s\S]*?dist\/\*Installer\*\.exe/.test(workflow), 'GitHub Actions workflow builds Android APK and Windows EXE installer');
const os = require('node:os');
const { PosMiniLocalServer } = require('../electron/local-server.cjs');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posmini-credential-sync-'));
  try {
    const server = new PosMiniLocalServer({ userDataPath: dir });
    const original = [{ nik: 'EMP01', name: 'Kasir Satu', pin: '1234', active: true }];
    await server.setEmployees(original);
    server.failedLogins.set('EMP01:count', 4);
    await server.setEmployees(original);
    assert.equal(server.failedLogins.get('EMP01:count'), 4, 'routine sync must preserve failed-login counter');
    await server.setEmployees([{ ...original[0], pin: '4321' }]);
    assert.equal(server.failedLogins.has('EMP01:count'), false, 'changed PIN clears that employee temporary counter');
    console.log('PASS routine employee sync preserves rate limits; changed PIN resets its stale lockout');
    console.log('UMKM POS 1.3.9 regression checks passed.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exit(1); });
