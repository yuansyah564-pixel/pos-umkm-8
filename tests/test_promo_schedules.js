const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync('www/app.js', 'utf8');
const start = source.indexOf('const PROMO_WEEKDAYS=');
const end = source.indexOf('function promoScheduleLabel', start);
if (start < 0 || end < 0) throw new Error('Promo schedule helper not found in app.js');
const helperSource = source.slice(start, end) + '\nglobalThis.promoScheduleMatches = promoScheduleMatches;';
const sandbox = {};
vm.runInNewContext(helperSource, sandbox);
const matches = sandbox.promoScheduleMatches;
const date = (iso) => new Date(`${iso}T12:00:00`);
const cases = [
  ['period contains first day', {scheduleType:'period', start:'2026-11-19', end:'2026-11-21'}, date('2026-11-19'), true],
  ['period contains end day', {scheduleType:'period', start:'2026-11-19', end:'2026-11-21'}, date('2026-11-21'), true],
  ['period excludes next day', {scheduleType:'period', start:'2026-11-19', end:'2026-11-21'}, date('2026-11-22'), false],
  ['specific date included', {scheduleType:'dates', specificDates:['2026-11-20','2026-11-22']}, date('2026-11-20'), true],
  ['specific date excluded', {scheduleType:'dates', specificDates:['2026-11-20','2026-11-22']}, date('2026-11-21'), false],
  ['weekly Friday repeats', {scheduleType:'days', specificDays:[5]}, date('2026-11-20'), true],
  ['weekly Saturday excluded', {scheduleType:'days', specificDays:[5]}, date('2026-11-21'), false],
  ['legacy promo keeps period behavior', {start:'2026-11-19', end:'2026-11-21'}, date('2026-11-20'), true],
  ['empty selected dates inactive', {scheduleType:'dates', specificDates:[]}, date('2026-11-20'), false],
  ['empty selected days inactive', {scheduleType:'days', specificDays:[]}, date('2026-11-20'), false],
];
for (const [name, promo, when, expected] of cases) {
  const actual = matches(promo, when);
  if (actual !== expected) throw new Error(`${name}: expected ${expected}, got ${actual}`);
  process.stdout.write(`PASS ${name}\n`);
}
if (!source.includes('const now=new Date(),activePromos=db.promos.filter(x=>x.active&&(!x.memberOnly||!!window.attachedMemberId)&&promoScheduleMatches(x,now))')) {
  throw new Error('Checkout pricing is not using the shared promo schedule predicate');
}
if (!source.includes('const printedReceiptCount=todaySales.filter(s=>!!(s.receiptPrintedAt||s.receiptPrinted)).length')) {
  throw new Error('Printed receipt KPI is missing');
}
if (!source.includes('Halo! Selamat Datang') || !source.includes("'Sahabat!'")) {
  throw new Error('Cashier welcome card does not contain the expected greeting states');
}
process.stdout.write('PASS checkout and dashboard wiring\n');
