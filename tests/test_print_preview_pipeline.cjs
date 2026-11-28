const assert = require('node:assert/strict');
const { removeAutoPrint } = require('../www/print-preview-utils.js');

const onload = '<html><body><script>window.onload=()=>window.print()</script><h1>Price Tag</h1></body></html>';
const cleanedOnload = removeAutoPrint(onload);
assert(!cleanedOnload.includes('window.print()'));
assert(cleanedOnload.includes('<h1>Price Tag</h1>'));

const timeout = '<script>setTimeout(()=>window.print(),300)</script><p>Preview</p>';
const cleanedTimeout = removeAutoPrint(timeout);
assert(!cleanedTimeout.includes('window.print()'));
assert(cleanedTimeout.includes('<p>Preview</p>'));

const otherScript = '<script>window.makeBarcode = true;</script><b>Barcode</b>';
assert.equal(removeAutoPrint(otherScript), otherScript);

console.log('PASS: print preview never triggers printing automatically and preserves unrelated scripts');
