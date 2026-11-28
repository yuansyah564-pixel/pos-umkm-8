const fs = require('fs');
const path = require('path');
const assert = require('assert');

const modulePath = path.join(__dirname, '..', 'www', 'umkm-module.js');
const source = fs.readFileSync(modulePath, 'utf8');

// Element IDs create legacy named properties on window in browsers.
// The Auto Production query state must never reuse its input element ID.
assert(!source.includes('window.umAutoSearch'), 'Auto Production must not read/write window.umAutoSearch because it collides with the input id.');
assert(source.includes('window.__umAutoSearchQuery'), 'Auto Production must use a namespaced query state independent from DOM named properties.');
assert(source.includes('id="umAutoSearch"'), 'Auto Production search input should remain available.');
assert(source.includes("window.__umAutoSearchQuery=x.target.value"), 'Search handler must store the input text value, not the input element.');

console.log('PASS: Auto Production search state is isolated from the DOM named-property namespace.');
