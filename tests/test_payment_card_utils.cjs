const assert = require('node:assert/strict');
const cards = require('../www/payment-card-utils.js');

assert.equal(cards.identify('6276'), null, '4-digit prefix must not guess an issuer');
assert.equal(cards.identify('4055771234567890').bank, 'BRI');
assert.equal(cards.identify('4055771234567890').suggestedType, 'Kredit');
assert.equal(cards.identify('4064821234567890').suggestedType, 'Debit');
assert.equal(cards.identify('4004791234567890').bank, 'Mandiri');
assert.equal(cards.identify('2229381234567890').brand, 'Mastercard');
assert.equal(cards.identify('4076621234567890').bank, 'BNI');
assert.equal(cards.identify('4316571234567890').bank, 'BCA');
assert.equal(cards.identify('9999991234567890'), null, 'unknown BIN must remain unknown');
assert.equal(cards.mask('4055771234567890'), '405577******7890');
assert.equal(cards.validateLength('123456789012'), true);
assert.equal(cards.validateLength('12345678901'), false);
assert.equal(cards.validateLength('12345678901234567890'), false);
console.log('Payment card BIN and masking tests passed.');
