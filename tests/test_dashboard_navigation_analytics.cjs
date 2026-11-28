const fs = require('fs');
const path = require('path');
const vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '..', 'www', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'www', 'styles.css'), 'utf8');
const start = app.indexOf('function dashboardMoneyCompact(');
const end = app.indexOf('\nfunction productsPage(){', start);
if (start < 0 || end < 0) throw new Error('Dashboard analytics helpers tidak ditemukan');
const source = app.slice(start, end);

const checks = [
  ['Dashboard defines six internal sections', ['overview','finance','sales','stock','purchases','members'].every(x => source.includes(`['${x}'`))],
  ['Ringkasan includes primary KPIs and a sales trend', source.includes('Performa toko dalam satu pandangan') && source.includes('dashboardTrendChart(buckets)')],
  ['Financial view separates sales, paid purchases and operating expenses', source.includes('const cashIn=revenue,cashOut=purchasePaid+expenseTotal,cashNet=cashIn-cashOut')],
  ['Opening capital and cashier deposits are not counted as new sales income', source.includes('Setoran kasir merupakan pemindahan uang internal') && !source.includes("ref:'MODAL-AWAL'")],
  ['Sales view includes payment mix, cashier performance and top products', source.includes('Performa kasir') && source.includes('Metode pembayaran') && source.includes('Produk terlaris')],
  ['Stock view excludes internal rack transfers from store stock movements', source.includes("String(m.type||'').toLowerCase()!=='transfer'")],
  ['Purchasing view includes supplier breakdown and payable balance', source.includes('Pembelian per supplier') && source.includes('Sisa hutang pembelian')],
  ['Member view includes point balance and period activity', source.includes('Saldo poin aktif') && source.includes('Poin diperoleh')],
  ['Global period filter and reset are available', source.includes('id="dashboardFrom"') && source.includes('id="dashboardTo"') && source.includes('id="dashboardReset"')],
  ['Dashboard tab controls are wired into render state', app.includes("$$('[data-dashboard-tab]').forEach(b=>b.onclick") && app.includes('window.dashboardTab=b.dataset.dashboardTab')],
  ['Local SVG trend chart and CSS doughnut chart are present', app.includes('function dashboardTrendChart(') && app.includes('conic-gradient(')],
  ['Responsive Dashboard styles exist', css.includes('.dash-tabs') && css.includes('.dash-kpi-grid') && css.includes('@media(max-width:760px){.dash-page-heading')],
];

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => 'Rp' + Math.round(Number(value || 0)).toLocaleString('id-ID');
const today = () => '2026-11-23';
const localISO = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dateKey = v => {
  const s = String(v || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const id = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  return id ? `${id[3]}-${id[2].padStart(2,'0')}-${id[1].padStart(2,'0')}` : '';
};
const fmtDate = v => dateKey(v) || String(v || '-');
const shell = (title, subtitle, actions='') => `<header>${title} ${subtitle||''} ${actions}</header>`;
const table = (headers, rows) => `<table><thead>${headers.join('|')}</thead><tbody>${rows.join('')}</tbody></table>`;
const allStock = p => (p.locations || []).reduce((n, x) => n + Number(x.qty || 0), 0);
const db = {
  settings: { storeName: 'Toko Uji' },
  products: [
    {id:'P1',name:'Beras Medium',plu:'1001',category:'Sembako',min:4,cost:65000,locations:[{qty:20}]},
    {id:'P2',name:'Minyak Goreng',plu:'1002',category:'Sembako',min:5,cost:16000,locations:[{qty:2}]},
    {id:'P3',name:'Teh Botol',plu:'1003',category:'Minuman',min:2,cost:4000,locations:[{qty:0}]},
  ],
  sales: [
    {id:'S1',date:'2026-11-22',time:'10:00',total:250000,cost:200000,method:'Tunai',cashier:'Ayu',nik:'2112',pointsEarned:10,items:[{id:'P1',name:'Beras Medium',qty:2,price:80000,cost:65000}]},
    {id:'S2',date:'2026-11-23',time:'11:00',total:150000,cost:110000,method:'QRIS',cashier:'Bima',nik:'2113',pointsEarned:5,items:[{id:'P2',name:'Minyak Goreng',qty:3,price:50000,cost:36000}]},
  ],
  purchases: [{id:'B1',date:'2026-11-22',supplierId:'SUP1',supplierName:'Supplier A',total:300000,paid:200000,remaining:100000,payment:'Hutang',items:[{productId:'P1',qty:5,cost:60000}]}],
  suppliers: [{id:'SUP1',name:'Supplier A'}],
  expenses: [{id:'E1',date:'2026-11-23',amount:25000,category:'Listrik'}],
  salesReturns: [{id:'R1',date:'2026-11-23',saleId:'S1',cashier:'Ayu',total:10000,status:'Menunggu'}],
  mutations: [
    {date:'2026-11-22',ref:'B1',type:'Pembelian',in:5,out:0,productName:'Beras Medium'},
    {date:'2026-11-23',ref:'TRF1',type:'Transfer',in:4,out:4,productName:'Beras Medium'},
  ],
  outgoing: [],
  members: [{id:'M1',name:'Member Uji',number:'001',phone:'08',createdAt:'2026-11-21',points:30}],
};
const context = {
  window: {}, db, esc, money, today, localISO, dateKey, fmtDate, shell, table, allStock,
  Number, String, Math, Date, Set, Map, Object, Array,
};
vm.createContext(context);
for (const [label, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) process.exitCode = 1;
}

try {
  vm.runInContext(source, context, {timeout: 1000});
  const tabs = ['overview','finance','sales','stock','purchases','members'];
  const markers = ['Performa toko dalam satu pandangan','ARUS KEUANGAN','ANALISIS PENJUALAN','ARUS PERSEDIAAN','PEMBELIAN & RETUR','MEMBER & LOYALITAS'];
  for (let i=0;i<tabs.length;i++) {
    context.window.dashboardTab = tabs[i];
    context.window.dashboardFrom = '2026-11-01';
    context.window.dashboardTo = '2026-11-23';
    const html = vm.runInContext('dashboardPage()', context, {timeout: 1000});
    const pass = html.includes(markers[i]) && html.includes('data-dashboard-tab=');
    console.log(`${pass ? 'PASS' : 'FAIL'} Renders ${tabs[i]} tab with sample transaction data`);
    if (!pass) process.exitCode = 1;
  }
  context.window.dashboardTab = 'overview';
  context.window.dashboardFrom = '2026-11-24';
  context.window.dashboardTo = '2026-11-23';
  const invalid = vm.runInContext('dashboardPage()', context, {timeout: 1000});
  const invalidPass = invalid.includes('Tanggal awal tidak boleh melewati tanggal akhir');
  console.log(`${invalidPass ? 'PASS' : 'FAIL'} Invalid date ranges show a clear warning`);
  if (!invalidPass) process.exitCode = 1;
} catch (error) {
  console.error('FAIL Dashboard render smoke test:', error.stack || error);
  process.exitCode = 1;
}
if (process.exitCode) process.exit(process.exitCode);
