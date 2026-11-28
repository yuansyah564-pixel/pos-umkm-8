# Build Fix APK + EXE (20 November 2026)

## Windows EXE
- Removed unsupported electron-builder `${target}` artifact-name macro.
- NSIS installer and portable EXE now have distinct artifact names using supported `${version}`, `${arch}`, and `${ext}` macros.
- Added package author metadata.

## Android APK
- Restored `native/android/src/main/java/id/posmini/tokokelontong/PosMiniPrinterPlugin.java`.
- Restored `native/android/AndroidManifest.permissions.xml`, needed by the native printer install script.
- The Android workflow can now copy/register both the printer and Server native plugins.

## Build outputs
GitHub Actions uploads two independent artifacts: `POSMini-Android-APK` and `POSMini-Windows-EXE`. This workflow does not deploy GitHub Pages.

## Verification boundary
The source archive and workflow were statically inspected. Actual Android/Windows compilation must be confirmed by running GitHub Actions in the target repository.
