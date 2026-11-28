(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PrintPreviewUtils = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  function removeAutoPrint(html) {
    return String(html ?? '')
      .replace(/<script\b[^>]*>\s*window\.onload\s*=\s*\(\)\s*=>\s*window\.print\(\)\s*;?\s*<\/script>/gi, '')
      .replace(/<script\b[^>]*>\s*setTimeout\s*\(\s*\(\s*\)\s*=>\s*window\.print\(\)\s*,\s*\d+\s*\)\s*;?\s*<\/script>/gi, '')
      .replace(/setTimeout\(\(\)=>window\.print\(\),\s*\d+\)/g, '');
  }
  return { removeAutoPrint };
});
