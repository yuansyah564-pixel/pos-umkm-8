from pathlib import Path
import xml.etree.ElementTree as ET
from PIL import Image

ROOT = Path('android/app/src/main')
RES = ROOT / 'res'
SOURCE = Path('branding/umkm-pos-logo.png')
if not SOURCE.exists():
    raise SystemExit('Brand logo not found: branding/umkm-pos-logo.png')

image = Image.open(SOURCE).convert('RGBA')
# Center-crop the bright-yellow UMKM POS mark to a square.
w, h = image.size
side = min(w, h)
left, top = (w-side)//2, (h-side)//2
image = image.crop((left, top, left+side, top+side))

# Web favicon and Android legacy launcher icons.
web_icon = Path('www/assets/umkm-pos-icon.png')
web_icon.parent.mkdir(parents=True, exist_ok=True)
image.resize((512, 512), Image.Resampling.LANCZOS).save(web_icon, optimize=True)
for density, size in [('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)]:
    folder = RES / f'mipmap-{density}'
    folder.mkdir(parents=True, exist_ok=True)
    image.resize((size,size), Image.Resampling.LANCZOS).save(folder/'ic_launcher.png', optimize=True)
    image.resize((size,size), Image.Resampling.LANCZOS).save(folder/'ic_launcher_round.png', optimize=True)

# Adaptive icon assets for Android 8+.
adaptive_dir = RES / 'mipmap-anydpi-v26'
adaptive_dir.mkdir(parents=True, exist_ok=True)
foreground_dir = RES / 'drawable'
foreground_dir.mkdir(parents=True, exist_ok=True)
# Adaptive icon safe zone: artwork is scaled down inside a 432px canvas.
canvas = Image.new('RGBA', (432,432), (255,255,255,0))
art = image.resize((324,324), Image.Resampling.LANCZOS)
canvas.alpha_composite(art, ((432-324)//2,(432-324)//2))
canvas.save(foreground_dir/'posmini_launcher_foreground.png', optimize=True)
(adaptive_dir/'ic_launcher.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/posmini_icon_background" />\n    <foreground android:drawable="@drawable/posmini_launcher_foreground" />\n</adaptive-icon>\n''', encoding='utf-8')
(adaptive_dir/'ic_launcher_round.xml').write_text((adaptive_dir/'ic_launcher.xml').read_text(encoding='utf-8'), encoding='utf-8')
values = RES/'values'
values.mkdir(parents=True, exist_ok=True)
colors = values/'colors.xml'
if colors.exists():
    tree = ET.parse(colors); root = tree.getroot()
else:
    root = ET.Element('resources'); tree = ET.ElementTree(root)
for old in list(root):
    if old.attrib.get('name') == 'posmini_icon_background': root.remove(old)
ET.SubElement(root, 'color', {'name':'posmini_icon_background'}).text = '#FFD42A'
tree.write(colors, encoding='utf-8', xml_declaration=True)

# Use a warm yellow native launch window until the animated WebView splash is ready.
launch = RES/'drawable'/'posmini_launch_background.xml'
launch.write_text('''<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n    <solid android:color="#FFF5C8" />\n</shape>\n''', encoding='utf-8')
styles = values/'styles.xml'
if styles.exists():
    text = styles.read_text(encoding='utf-8')
    import re
    pattern = r'(<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>)(.*?)(</style>)'
    match = re.search(pattern, text, flags=re.S)
    if match:
        body = match.group(2)
        body = re.sub(r'<item\s+name="android:windowBackground">.*?</item>', '', body, flags=re.S)
        body += '\n        <item name="android:windowBackground">@drawable/posmini_launch_background</item>\n        <item name="android:statusBarColor">#FFF5C8</item>\n        <item name="android:navigationBarColor">#FFF5C8</item>\n        <item name="android:windowLightStatusBar">true</item>\n        '
        text = text[:match.start(2)] + body + text[match.end(2):]
        styles.write_text(text, encoding='utf-8')

print('UMKM POS yellow launcher icon and launch background installed.')
