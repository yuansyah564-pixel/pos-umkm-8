# Windows EXE build fix

## Root cause

The Windows installer and portable EXE were both produced successfully. The job then failed because `electron-builder` detected the GitHub Actions CI environment and attempted its implicit publishing step. That publishing step requires a GitHub Personal Access Token (`GH_TOKEN`), which this project does not need because the expected delivery is a GitHub Actions Artifact, not a GitHub Release.

## Fix

The `desktop:build` npm script now runs:

```bash
electron-builder --win nsis portable --x64 --publish never
```

This explicitly disables electron-builder publishing. The existing `actions/upload-artifact@v4` step remains responsible for uploading the generated `.exe` files to the workflow run's Artifacts section.

## Expected result

The Windows build job should finish after producing:

- `POSMini-Windows-Installer-1.0.0-x64.exe`
- `POSMini-Windows-Portable-1.0.0-x64.exe`

No `GH_TOKEN` or GitHub Release configuration is required.
