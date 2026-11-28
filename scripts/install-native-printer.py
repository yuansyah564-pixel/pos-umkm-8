from pathlib import Path
import re

root = Path("android/app/src/main")
java = root / "java/id/umkmpos/multimode"
java.mkdir(parents=True, exist_ok=True)

source = Path("native/android/src/main/java/id/posmini/tokokelontong/PosMiniPrinterPlugin.java")
if not source.is_file():
    raise SystemExit(f"Native printer plugin source not found: {source}")
(java / "PosMiniPrinterPlugin.java").write_text(source.read_text(encoding="utf-8").replace("package id.posmini.tokokelontong;", "package id.umkmpos.multimode;"), encoding="utf-8")

server_source = Path("native/server/PosMiniServerPlugin.java")
if not server_source.is_file():
    raise SystemExit(f"Native Server plugin source not found: {server_source}")
(java / "PosMiniServerPlugin.java").write_text(server_source.read_text(encoding="utf-8").replace("package id.posmini.tokokelontong;", "package id.umkmpos.multimode;"), encoding="utf-8")
kdf_source = Path("native/server/Pbkdf2Sha256.java")
if not kdf_source.is_file():
    raise SystemExit(f"Android-compatible PBKDF2 source not found: {kdf_source}")
(java / "Pbkdf2Sha256.java").write_text(kdf_source.read_text(encoding="utf-8").replace("package id.posmini.tokokelontong;", "package id.umkmpos.multimode;"), encoding="utf-8")

activity = """package id.umkmpos.multimode;\n\nimport com.getcapacitor.BridgeActivity;\n\npublic class MainActivity extends BridgeActivity {\n @Override public void onCreate(android.os.Bundle savedInstanceState) {\n  registerPlugin(PosMiniPrinterPlugin.class);\n  registerPlugin(PosMiniServerPlugin.class);\n  super.onCreate(savedInstanceState);\n }\n}\n"""
(java / "MainActivity.java").write_text(activity, encoding="utf-8")

manifest = root / "AndroidManifest.xml"
if not manifest.is_file():
    raise SystemExit(f"Generated Android manifest not found: {manifest}")
manifest_text = manifest.read_text(encoding="utf-8")
manifest_text = re.sub(r'<application\b', '<application android:usesCleartextTraffic="true"', manifest_text, count=1)
for permission in [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'
]:
    if permission not in manifest_text:
        manifest_text = manifest_text.replace("<application", permission + "\n    <application", 1)
permissions = Path("native/android/AndroidManifest.permissions.xml").read_text(encoding="utf-8")
for line in permissions.splitlines():
    line = line.strip()
    if line.startswith("<uses-permission"):
        match = re.search(r'android:name="([^"]+)"', line)
        if match and match.group(1) not in manifest_text:
            manifest_text = manifest_text.replace("<application", line + "\n    <application", 1)
# ML Kit's on-device barcode model is declared in the Android application manifest.
mlkit_metadata = '<meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui" />'
if "com.google.mlkit.vision.DEPENDENCIES" not in manifest_text:
    manifest_text = manifest_text.replace("</application>", "    " + mlkit_metadata + "\n</application>", 1)
manifest.write_text(manifest_text, encoding="utf-8")

# The JS bridge is already included in www/. Do not read the nonexistent native/js copy.
index = Path("www/index.html")
html = index.read_text(encoding="utf-8")
bridge_tag = '<script src="posmini-printer-bridge.js"></script>'
if bridge_tag not in html:
    marker = '<script src="app.js"></script>'
    if marker not in html:
        raise SystemExit("Could not find app.js script tag in www/index.html")
    html = html.replace(marker, bridge_tag + marker, 1)
index.write_text(html, encoding="utf-8")

bridge = Path("www/posmini-printer-bridge.js")
if not bridge.is_file():
    raise SystemExit(f"WebView printer bridge is missing: {bridge}")
# Verify both native plugin sources are present in the generated Android project.
for required in (java / "PosMiniPrinterPlugin.java", java / "PosMiniServerPlugin.java", java / "Pbkdf2Sha256.java"):
    if not required.is_file():
        raise SystemExit(f"Native plugin registration failed: {required}")
if "registerPlugin(PosMiniServerPlugin.class)" not in (java / "MainActivity.java").read_text(encoding="utf-8"):
    raise SystemExit("PosMiniServerPlugin is not registered in MainActivity")
print("Native printer and Server plugin sources copied and registered.")

variables = Path("android/variables.gradle")
if variables.exists():
    content = variables.read_text(encoding="utf-8")
    content = re.sub(r"minSdkVersion\s*=\s*\d+", "minSdkVersion = 24", content)
    variables.write_text(content, encoding="utf-8")
