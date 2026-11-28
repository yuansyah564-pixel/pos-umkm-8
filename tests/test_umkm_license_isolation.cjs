const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const posminiHash = '889c5807d56d10111295e870306507f8451429e2e813d107a516e90afd7e2096';
const match = app.match(/const UMKM_POS_LICENSE_SHA256='([a-f0-9]{64})';/);
assert.ok(match, 'UMKM POS license hash must exist');
const umkmHash = match[1];
assert.notEqual(umkmHash, posminiHash, 'UMKM license hash must not equal POS Mini hash');
assert.ok(!app.includes(posminiHash), 'POS Mini license hash must not remain in UMKM source');
assert.ok(app.includes("/^[A-Z0-9]{30}$/"), 'UMKM license must retain the 30-character format');
assert.ok(app.includes('function validateUmkmPosLicense'), 'UMKM-specific validator must exist');
assert.ok(app.includes('function startUmkmTrialMonitor'), 'UMKM-specific trial monitor must exist');
assert.ok(!app.includes('POSMINI_LICENSE_SHA256'), 'POS Mini license hash identifier must not remain in UMKM source');
assert.ok(!app.includes('window.posminiTrialLocked'), 'POS Mini trial lock global must not remain in UMKM source');
assert.ok(!app.includes('window.posminiTrialTimer'), 'POS Mini trial timer global must not remain in UMKM source');

function extractFunction(source, functionName) {
  const start = source.indexOf(`function ${functionName}(`);
  assert.notEqual(start, -1, `${functionName} must exist`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Could not parse ${functionName}`);
}

const migrationSource = extractFunction(app, 'migrateUmkmLicenseNamespace');
const store = {
  umkm_license_active: '1',
  umkm_license_activated_at: 'legacy-posmini-activation',
  umkm_trial_started_at: '1730000000000'
};
const localStorage = {
  getItem: key => Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null,
  setItem: (key, value) => { store[key] = String(value); },
  removeItem: key => { delete store[key]; }
};
const runMigration = new Function('localStorage', 'UMKM_POS_LICENSE_NAMESPACE_VERSION', `${migrationSource}; return migrateUmkmLicenseNamespace;`)(localStorage, '2');
runMigration();
assert.equal(store.umkm_license_active, undefined, 'Legacy shared-key activation must be cleared');
assert.equal(store.umkm_license_activated_at, undefined, 'Legacy activation timestamp must be cleared');
assert.equal(store.umkm_trial_started_at, '1730000000000', 'Existing trial start must be preserved');
assert.equal(store.umkm_license_namespace_version, '2', 'Namespace version must be recorded');
store.umkm_license_active = '1';
runMigration();
assert.equal(store.umkm_license_active, '1', 'Migration must run only once and preserve a new UMKM activation');

const keyFile = process.env.UMKM_POS_LICENSE_FILE;
if (keyFile && fs.existsSync(keyFile)) {
  const key = fs.readFileSync(keyFile, 'utf8').match(/(?:UMKM POS )?LICENSE CODE\s*:\s*([A-Z0-9]{30})/i)?.[1];
  assert.ok(key, 'Private UMKM license file must contain a 30-character license code');
  assert.ok(key.startsWith('UMKM'), 'UMKM product license must start with UMKM');
  const digest = crypto.createHash('sha256').update(key).digest('hex');
  assert.equal(digest, umkmHash, 'Private UMKM license must match the app hash');
  assert.notEqual(digest, posminiHash, 'UMKM license must not match POS Mini');
}
console.log('UMKM license isolation contract passed.');
