#!/usr/bin/env bash
# Essai dans le simulateur iPhone (l'appli est déjà installée) : lancement, « J'ai compris », « Me repérer »,
# « Utiliser cette position », avec des captures à chaque étape. Les touchers passent par idb (Meta).
set -u
UDID="$1"
out=../captures/${CAPT:-ios}
mkdir -p "$out"
xcrun simctl spawn "$UDID" log stream --style compact --predicate 'process == "App" AND (subsystem == "com.apple.WebKit" OR eventMessage CONTAINS "⚡")' > "$out/journal.txt" 2>&1 &
LOGPID=$!
xcrun simctl launch "$UDID" fr.pkrail.app
sleep 45
xcrun simctl io "$UDID" screenshot "$out/1-lancement.png"

toucher() {
  idb ui describe-all --udid "$UDID" --json 2>/dev/null > /tmp/ax.json
  python3 - "$1" <<'PY'
import json, sys
want = sys.argv[1].lower()
try:
    raw = open('/tmp/ax.json').read().strip()
    items = json.loads(raw) if raw.startswith('[') else [json.loads(l) for l in raw.splitlines() if l.strip()]
except Exception:
    items = []
def lab(e): return (e.get('AXLabel') or e.get('title') or '').strip().lower()
hits = [e for e in items if lab(e) == want] or [e for e in items if want in lab(e)]
if hits:
    f = hits[0].get('frame') or {}
    print(int(f.get('x', 0) + f.get('width', 0) / 2), int(f.get('y', 0) + f.get('height', 0) / 2))
PY
}
if command -v idb >/dev/null; then
  n=2
  for texte in "compris" "me repérer" "utiliser cette position"; do
    pos=""
    for essai in 1 2 3 4 5; do
      pos=$(toucher "$texte")
      [ -n "$pos" ] && break
      sleep 5
    done
    echo "$texte -> ${pos:-introuvable}"
    [ -n "$pos" ] && idb ui tap $pos --udid "$UDID"
    sleep 10
    xcrun simctl io "$UDID" screenshot "$out/$n-etape.png"
    n=$((n + 1))
  done
  idb ui describe-all --udid "$UDID" --json > "$out/ecran.json" 2>/dev/null || true
else
  echo "idb absent : captures sans toucher"
fi
sleep 15
xcrun simctl io "$UDID" screenshot "$out/9-fin.png"
kill $LOGPID 2>/dev/null || true
exit 0
