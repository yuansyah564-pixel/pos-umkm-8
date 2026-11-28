#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const projectRoot = path.resolve(__dirname, '..');
const vendorDir = path.join(projectRoot, 'www', 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });

// Build QR Code from the npm module itself. qrcode@1.5.2+ no longer ships
// build/qrcode.min.js in its npm tarball, so do not copy that missing file.
esbuild.buildSync({
  absWorkingDir: projectRoot,
  entryPoints: ['scripts/qrcode-browser-entry.js'],
  outfile: path.join(vendorDir, 'qrcode.min.js'),
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2020'],
  mainFields: ['browser', 'module', 'main'],
  legalComments: 'none'
});

// Bundle the Capacitor ML Kit JS registration bridge for this no-bundler app.
// The native Android implementation is installed by `npx cap sync android`.
esbuild.buildSync({
  absWorkingDir: projectRoot,
  entryPoints: ['scripts/barcode-scanner-entry.js'],
  outfile: path.join(vendorDir, 'barcode-scanner.js'),
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2020'],
  mainFields: ['browser', 'module', 'main'],
  legalComments: 'none'
});
console.log('Aset QR lokal dan bridge ML Kit Barcode Scanner berhasil dibuat.');
