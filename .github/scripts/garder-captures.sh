#!/usr/bin/env bash
# Range les captures et journaux d'un essai (ios ou android) dans la branche « natif-captures ».
set -u
quoi="$1"
[ -d captures ] || { echo "pas de captures"; exit 0; }
cp -r captures /tmp/captures-essai
git config user.name "essai-natif"
git config user.email "essai-natif@users.noreply.github.com"
if git fetch -q origin natif-captures 2>/dev/null; then
  git checkout -q -f -B natif-captures origin/natif-captures
else
  git checkout -q --orphan natif-captures
  git rm -rqf --cached . >/dev/null 2>&1 || true
fi
rm -rf "$quoi"
cp -r "/tmp/captures-essai/$quoi" "$quoi"
git add "$quoi"
git commit -qm "Essai $quoi : $(date -u +%Y-%m-%dT%H:%MZ) (${GITHUB_SHA:0:7})" || exit 0
for i in 1 2 3; do git push -q origin natif-captures && break; sleep 5; git pull -q --rebase origin natif-captures; done
