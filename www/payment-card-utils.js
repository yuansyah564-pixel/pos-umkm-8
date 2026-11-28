(function (root) {
  'use strict';

  // Curated offline starter data. Prefer the longest (8-digit) prefix available.
  // This is a lookup aid, not an authorization or card-validity service.
  const records = [
    // BRI - public BIN directory sample (last verified 2026-10-17)
    ['405577','BRI','VISA','CREDIT'],['406482','BRI','VISA','DEBIT'],['407357','BRI','VISA','DEBIT'],
    ['433683','BRI','VISA','CREDIT'],['435965','BRI','VISA','CREDIT'],['435972','BRI','VISA','CREDIT'],
    ['436502','BRI','VISA','CREDIT'],['468740','BRI','VISA','CREDIT'],['430427','BRI','VISA','CREDIT'],
    ['43596500','BRI','VISA','CREDIT'],['43596501','BRI','VISA','CREDIT'],['43596502','BRI','VISA','CREDIT'],
    // Mandiri - public BIN directory sample (last verified 2026-10-17)
    ['400479','Mandiri','VISA','CREDIT'],['400481','Mandiri','VISA','CREDIT'],['405651','Mandiri','VISA','DEBIT'],
    ['409766','Mandiri','VISA','DEBIT'],['409873','Mandiri','VISA','DEBIT'],['413718','Mandiri','VISA','CREDIT'],
    ['413719','Mandiri','VISA','CREDIT'],['414931','Mandiri','VISA','CREDIT'],['421313','Mandiri','VISA','CREDIT'],
    ['425945','Mandiri','VISA','CREDIT'],['461699','Mandiri','VISA','DEBIT'],['461700','Mandiri','VISA','DEBIT'],
    ['483795','Mandiri','VISA','DEBIT'],['483796','Mandiri','VISA','DEBIT'],
    ['41447026','Mandiri','VISA','DEBIT'],['41586850','Mandiri','VISA','DEBIT'],['42740937','Mandiri','VISA','DEBIT'],
    // BNI - public BIN directory sample (last verified 2026-10-17)
    ['222938','BNI','MASTERCARD','DEBIT'],['222945','BNI','MASTERCARD','DEBIT'],['510055','BNI','MASTERCARD','CREDIT'],
    ['407662','BNI','VISA','DEBIT'],['410504','BNI','VISA','CREDIT'],['410505','BNI','VISA','CREDIT'],
    ['426097','BNI','VISA','CREDIT'],['426098','BNI','VISA','CREDIT'],['51554103','BNI','MASTERCARD','CREDIT / DEBIT'],
    ['51805392','BNI','MASTERCARD','CREDIT'],['55356320','BNI','MASTERCARD','DEBIT'],
    // BCA - public BIN directory sample (last verified 2026-10-17)
    ['431657','BCA','VISA','CREDIT'],['445377','BCA','VISA','CREDIT'],['451348','BCA','VISA','CREDIT / PREPAID'],
    ['455632','BCA','VISA','CREDIT'],['455633','BCA','VISA','CREDIT'],['469151','BCA','VISA','CREDIT'],
    ['472646','BCA','VISA','CREDIT'],['483545','BCA','VISA','CREDIT'],['41321916','BCA','VISA','CREDIT'],
    ['45134801','BCA','VISA','DEBIT'],['45134802','BCA','VISA','DEBIT']
  ].map(([prefix, bank, brand, sourceType]) => ({ prefix, bank, brand, sourceType }));

  const sortedRecords = records.slice().sort((a, b) => b.prefix.length - a.prefix.length);
  const digitsOnly = value => String(value == null ? '' : value).replace(/\D/g, '');
  const normalizeBrand = value => {
    const v = String(value || '').toUpperCase();
    if (v.includes('VISA')) return 'Visa';
    if (v.includes('MASTER')) return 'Mastercard';
    if (v.includes('JCB')) return 'JCB';
    if (v.includes('AMEX') || v.includes('AMERICAN')) return 'American Express';
    if (v.includes('GPN')) return 'GPN';
    return value ? 'Lainnya' : '';
  };

  function identify(value) {
    const digits = digitsOnly(value);
    if (digits.length < 6) return null;
    const match = sortedRecords.find(row => digits.startsWith(row.prefix));
    if (!match) return null;
    const type = /(^|\s|\/)DEBIT($|\s|\/)/.test(match.sourceType) && !/CREDIT/.test(match.sourceType)
      ? 'Debit'
      : (/CREDIT/.test(match.sourceType) && !/DEBIT/.test(match.sourceType) ? 'Kredit' : '');
    return { bank: match.bank, brand: normalizeBrand(match.brand), sourceType: match.sourceType, suggestedType: type, matchedPrefix: match.prefix };
  }

  function mask(value) {
    const digits = digitsOnly(value);
    if (!digits) return '';
    if (digits.length <= 10) return '*'.repeat(Math.max(0, digits.length - 4)) + digits.slice(-4);
    return digits.slice(0, 6) + '*'.repeat(digits.length - 10) + digits.slice(-4);
  }

  function validateLength(value) {
    const n = digitsOnly(value).length;
    return n >= 12 && n <= 19;
  }

  const api = { identify, mask, digitsOnly, validateLength, normalizeBrand, records: records.slice() };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PosMiniPayment = api;
})(typeof window !== 'undefined' ? window : globalThis);
