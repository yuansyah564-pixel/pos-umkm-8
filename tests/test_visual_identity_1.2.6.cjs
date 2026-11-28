const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www', 'layout-refresh.css'), 'utf8');
const icons = fs.readFileSync(path.join(root, 'www', 'vector-icons.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'www', 'app.js'), 'utf8');
const moduleSource = fs.readFileSync(path.join(root, 'www', 'umkm-module.js'), 'utf8');

assert(html.indexOf('href="layout-refresh.css"') > html.indexOf('href="styles.css"'),
  'Visual refresh stylesheet must load after base stylesheet.');
assert(html.indexOf('src="vector-icons.js"') < html.indexOf('src="app.js"'),
  'SVG icon helper must load before application scripts.');
assert(icons.includes('window.umkmSvgIcon') && icons.includes('window.umkmSvgForGlyph'),
  'SVG icon helper API must be available.');
assert(css.includes('.workspace-mode-panel') && css.includes('#D2A900'),
  'Settings/workspace layout must use UMKM gold palette.');
assert(css.includes('.app-bottom-nav .nav-center span') && css.includes('#D6A900'),
  'Active cashier navigation must use gold instead of purple.');
assert(css.includes('#ownerFinishSplash') && css.includes('#F5E6A6'),
  'Owner finish/loading screen must use cream/gold palette.');
assert(css.includes('body.page-navigating:after') && css.includes('#B88C00'),
  'Page navigation progress indicator must use UMKM gold palette.');
assert(app.includes('window.umkmSvgIcon') && moduleSource.includes('window.umkmSvgIcon'),
  'Main application and UMKM module must render SVG icons.');
assert(moduleSource.includes('window.umkmSvgForGlyph') || moduleSource.includes('umkmSvgIcon'),
  'UMKM module navigation must use semantic vector icons.');

console.log('PASS: UMKM POS 1.2.6 visual identity, SVG icons, stylesheet order, settings, cashier navigation, and owner loading theme.');
