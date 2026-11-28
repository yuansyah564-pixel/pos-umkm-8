'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.equal(pkg.version, '1.3.9', 'package metadata version');
assert.match(app, /const UMKM_POS_APP_VERSION='1\.3\.9'/, 'application backup/release version');

const listener = app.match(/function attachServerOperationalListener\(\)\{[\s\S]*?\n\}\n\nasync function pullServerStockOnly/);
assert(listener, 'native operational listener exists');
assert.match(listener[0], /serverShiftChanged/);
assert.match(listener[0], /if\(wasCurrent\)[\s\S]*?currentSessionId=null;cart=\[\];window\.attachedMemberId=null;posLocked=false;hidePOSLock\(\)/,
  'closing shift from a native Server event clears active Cashier state');
assert.match(listener[0], /localStorage\.removeItem\('umkm_session_token'\)/,
  'native close event clears cached session token');
assert.match(listener[0], /\['home','dashboard','deposits','pos'\]\.includes\(currentPage\)\)render\(\)/,
  'native close event rerenders the Kasir page so closed-shift buttons disappear');

const open = app.match(/function openShiftForm\(\)\{[\s\S]*?\n\}\nasync function closeShiftForm/);
assert(open, 'openShiftForm exists');
assert.match(open[0], /form\.dataset\.busy==='yes'/, 'duplicate open submissions are blocked');
assert.match(open[0], /submit\.disabled=busy/, 'open button is disabled immediately while processing');
assert.match(open[0], /syncServerEmployeeMaster\(\)/, 'Server mode synchronizes employee credentials');
assert.doesNotMatch(open[0], /flushServerMasterData\(\)/,
  'opening a shift no longer republishes the entire store master data');
assert.doesNotMatch(open[0], /api\/v1\/employees/,
  'opening a shift no longer requests a second full employee list before authentication');
assert.match(open[0], /api\/v1\/auth\/login[\s\S]*?api\/v1\/shifts\/open/,
  'authoritative Server authentication and shift creation remain enforced');

const close = app.match(/async function closeShiftForm\(\)\{[\s\S]*?\n\}\nfunction checkout/);
assert(close, 'closeShiftForm exists');
const clearIndex = close[0].indexOf('currentSessionId=null;cart=[];window.attachedMemberId=null;posLocked=false;hidePOSLock()');
const persistIndex = close[0].indexOf("log('Tutup shift kasir'");
assert(clearIndex >= 0 && persistIndex > clearIndex,
  'active cashier state is cleared before writing the closed shift to local storage');
assert.match(close[0], /s\.closed=true;s\.serverClosed=true;s\.serverShiftStatus='closed'/,
  'successful local close is persisted with explicit closed status');
assert.match(close[0], /closeShiftSummaryDone'\)\.onclick=\(\)=>\{closeModal\(\);if\(currentPage==='pos'\)render\(\);\}/,
  'dismissing the close summary rechecks the Kasir page state');

console.log('PASS: shift close state refresh, device event cleanup, duplicate-open guard, and reduced open-shift network workload.');
