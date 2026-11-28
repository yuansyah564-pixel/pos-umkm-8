const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
assert.match(app, /async function flushServerMasterData\(\)[\s\S]*?await syncServerEmployeeMaster\(\);return await publishServerMasterData\(\)/, 'Server master publish can be flushed before printing');
assert.match(app, /async function refreshPriceTagMaster\(\)[\s\S]*?mode==='server'[\s\S]*?flushServerMasterData\(\)[\s\S]*?mode==='cashier'[\s\S]*?pullServerMasterData\(\)/, 'both Server and Cashier use the correct current master source');
assert.match(app, /await refreshPriceTagMaster\(\);updateVisiblePriceTagPrices\(\)/, 'price tag table is refreshed after master sync');
assert.match(app, /async function printTags\(\)[\s\S]*?await refreshPriceTagMaster\(\)/, 'printing never uses a stale Server/Cashier master copy');
console.log('PASS: Price Tag refreshes the latest source before printing');
