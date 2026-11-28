from pathlib import Path

required = [
    Path("native/android/src/main/java/id/posmini/tokokelontong/PosMiniPrinterPlugin.java"),
    Path("native/android/AndroidManifest.permissions.xml"),
    Path("native/server/PosMiniServerPlugin.java"),
    Path("native/server/Pbkdf2Sha256.java"),
]
missing = [str(path) for path in required if not path.is_file()]
if missing:
    raise SystemExit("Missing native source files: " + ", ".join(missing))
print("Native Android printer and Server source bundle OK")

server_source = Path("native/server/PosMiniServerPlugin.java").read_text(encoding="utf-8")
assert "Pbkdf2Sha256.derive" in server_source, "Server plugin must use the Android-compatible PBKDF2 helper"
assert 'SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")' not in server_source, "Server plugin must not call the API-26-only SecretKeyFactory algorithm"
print("Android PBKDF2 compatibility source contract OK")
