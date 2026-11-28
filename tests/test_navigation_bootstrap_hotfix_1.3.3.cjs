'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const mod = fs.readFileSync(path.join(root, 'www/umkm-module.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const pass = (ok, message) => { assert.ok(ok, message); console.log('PASS ' + message); };

pass(pkg.version === '1.3.9', 'package is version 1.3.9 (navigation hotfix continuation)');
const timerDecl = app.indexOf('let employeeSyncTimer=null,serverMasterSyncPromise=Promise.resolve();');
const scheduleInit = app.indexOf('ensureMasterScheduleDefaults();');
pass(timerDecl >= 0 && scheduleInit > timerDecl, 'Master Jadwal defaults initialize after the Server sync timer is declared');
pass(!/consignmentPOsPageV132|consignmentPOEditorPageV132|consignmentReturnsPageV132|consignmentReturnEditorPageV132|purchasePreOrdersPageV132|outgoingEditorPageV132|masterSchedulesPageV132/.test(mod), 'module contains no stale undefined V132 renderer names');
for (const [key, fn] of Object.entries({consignmentPOs:'v132POsPage',consignmentPOEditor:'v132POEditorPage',consignmentReturns:'v132ReturnsPage',consignmentReturnEditor:'v132ReturnEditorPage',purchasePreOrders:'v132PurchasePreOrders',outgoingEditor:'v132OutgoingEditorPage',masterSchedules:'v132MasterSchedulesPage'})) {
  pass(new RegExp(`${key}: ${fn}`).test(mod), `${key} points to the existing ${fn} renderer`);
}
pass(/menuProducts: umkmSettingsMenuProducts/.test(mod) && /menuOperational: umkmSettingsMenuOperational/.test(mod), 'sidebar Product and Operational parent pages have module renderers');
const allPagesBody = (app.match(/const allPages=(\[[\s\S]*?\]);/) || [])[1] || '';
const titleBody = (app.match(/function pageTitle\(k\)\{return \(\{([\s\S]*?)\}\)\[k\]\|\|String/) || [])[1] || '';
const pageKeys = [...allPagesBody.matchAll(/'([^']+)'/g)].map(m => m[1]);
const titleKeys = new Set([...titleBody.matchAll(/([A-Za-z0-9_]+):/g)].map(m => m[1]));
pass(pageKeys.length > 0 && pageKeys.every(k => titleKeys.has(k)), 'every registered page has a specific non-Dashboard header title');
pass(/umkmInstallCompleted=false,umkmInstallRunning=false/.test(mod) && /window\.__UMKM_POS_MODULE_READY__=true/.test(mod), 'module installation is guarded and exposes readiness only after successful setup');
pass(/function umkmBindRender\(\)[\s\S]*?if\(!pages\[currentPage\]\)/.test(mod), 'module router retains explicit legacy renderer fallback for registered legacy pages');
console.log('UMKM POS 1.3.3 navigation compatibility tests passed on 1.3.9.');
