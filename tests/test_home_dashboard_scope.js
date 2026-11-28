const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '..', 'www', 'app.js'), 'utf8');
const start = source.indexOf('function homePage(){');
const end = source.indexOf('\nfunction dashboardPage(){', start);
if (start < 0 || end < 0) throw new Error('homePage() tidak ditemukan');
const home = source.slice(start, end);
const checks = [
  ['Server keeps the previous sales hero', home.includes('const serverHero=') && home.includes('Total Sales Hari Ini') && home.includes('Lihat Sales')],
  ['Cashier has the welcome hero', home.includes('const cashierHero=') && home.includes('Halo! Selamat Datang') && home.includes('Sahabat!')],
  ['Hero is scoped by device mode', home.includes('const homeHero=isServerWorkspace()?serverHero:cashierHero;')],
  ['Server keeps the original sales summary', home.includes('const serverSlides=') && home.includes('Rata-rata ${fmt(todaySales.length?revenue/todaySales.length:0)} / transaksi')],
  ['Cashier metrics are selected only in cashier mode', home.includes('const slides=isServerWorkspace()?serverSlides:cashierSlides;') && home.includes('Total Struk Tercetak') && home.includes('Keuntungan') && home.includes('Margin')],
];
let failed = 0;
for (const [label, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failed++;
}
if (failed) process.exit(1);
