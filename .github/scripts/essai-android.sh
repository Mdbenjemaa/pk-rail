#!/usr/bin/env bash
# Lance l'APK de test dans l'émulateur : position près des voies, « J'ai compris », « Me repérer »,
# « Utiliser cette position », puis captures d'écran et journal de la vue web.
set -u
out=../captures/android
mkdir -p "$out"
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant fr.pkrail.app android.permission.ACCESS_FINE_LOCATION || true
adb shell pm grant fr.pkrail.app android.permission.ACCESS_COARSE_LOCATION || true
adb emu geo fix 2.56256 48.64362 || true
adb logcat -c
adb shell am start -n fr.pkrail.app/.MainActivity
sleep 15
adb exec-out screencap -p > "$out/1-lancement.png"

# Toucher un bouton par son texte (arbre d'accessibilité de la vue web).
toucher() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1].lower()
nodes = list(ET.parse('/tmp/ui.xml').iter('node'))
def texte(n): return [(n.get('text') or '').strip().lower(), (n.get('content-desc') or '').strip().lower()]
# D'abord un bouton dont le texte est exactement celui cherché, puis un texte qui le contient.
hits = [n for n in nodes if want in texte(n)] or [n for n in nodes if any(want in t for t in texte(n))]
if hits:
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', hits[0].get('bounds')))
    print((x1 + x2) // 2, (y1 + y2) // 2)
PY
}
for texte in "j’ai compris" "me repérer" "utiliser cette position"; do
  pos=$(toucher "$texte")
  echo "$texte -> $pos"
  [ -n "$pos" ] && adb shell input tap $pos
  sleep 6
done
adb emu geo fix 2.56256 48.64362 || true
sleep 8
adb exec-out screencap -p > "$out/2-repere.png"
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml "$out/ecran.xml" >/dev/null 2>&1
adb logcat -d | grep -E "Capacitor|chromium|Console" | tail -300 > "$out/journal.txt"
exit 0
