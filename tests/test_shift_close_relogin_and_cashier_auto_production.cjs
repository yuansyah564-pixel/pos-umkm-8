'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const moduleSource = fs.readFileSync(path.join(root, 'www/umkm-module.js'), 'utf8');

const closeShift = app.match(/async function closeShiftForm\([\s\S]*?\n}\nfunction checkout/);
assert(closeShift, 'closeShiftForm must exist');
assert.match(closeShift[0], /delete s\.serverSessionToken/,
  'closed shift must not retain its local server session token');
assert.match(closeShift[0], /localStorage\.removeItem\('umkm_session_token'\)/,
  'closed shift must clear any cached cashier login token');
assert.match(closeShift[0], /currentSessionId=null;cart=\[\];window\.attachedMemberId=null;posLocked=false;hidePOSLock\(\)/,
  'closing a shift must clear the active POS session state');
assert.match(closeShift[0], /id="closeShiftLoginAgain"/,
  'shift summary must offer login again for the next shift');
assert.match(closeShift[0], /openShiftForm\(\)/,
  'login-again action must open the NIK/PIN shift login form');
assert.match(app, /const localCloseInProgress=!!window\.umkmClosingShiftIds\?\.has\(String\(sessionId\)\)/,
  'the realtime server shift-closed event must not race against a locally initiated close');

const autoCommit = moduleSource.match(/async function commitAutoProduction\(lines\)\{[\s\S]*?\n  }\n  function autoProductionHistoryRows/);
assert(autoCommit, 'commitAutoProduction must exist');
assert.match(autoCommit[0], /localActiveCashierSession\(\)/,
  'Auto Production must use the current device cashier shift');
assert.match(autoCommit[0], /ensureShiftServerSession\(cashierSession,'menjalankan Auto Produksi dari perangkat Kasir'\)/,
  'Auto Production must obtain/restore the session belonging to the Kasir device');
assert.match(autoCommit[0], /payload\.sessionId=String\(cashierSession\.id\)/,
  'Auto Production must send the active handset shift id');
assert.match(autoCommit[0], /restoreShiftServerSession\(cashierSession,'mengonfirmasi Auto Produksi dari HP Kasir',true\)/,
  'expired handset session can be re-authenticated on the handset');
assert.doesNotMatch(autoCommit[0], /localStorage\.getItem\('umkm_session_token'\)/,
  'Auto Production must not depend on the separate Settings login token');
assert.match(autoCommit[0], /tidak memerlukan login kasir di komputer/,
  'the no-computer-login behavior is explained when no handset shift exists');
console.log('PASS: shift close ends the cashier session cleanly, and Auto Production authenticates with the handset shift instead of a PC Settings token.');
