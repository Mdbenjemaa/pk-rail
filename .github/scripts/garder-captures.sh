#!/usr/bin/env bash
# Range les captures et journaux d'un essai (ios ou android) dans la branche « natif-captures »,
# à côté de ceux de l'autre plateforme. Travaille dans un arbre à part pour ne rien toucher au dépôt.
set -eu
quoi="$1"
src="$PWD/captures/$quoi"
[ -d "$src" ] || { echo "pas de captures $quoi"; exit 0; }
git config user.name "essai-natif"
git config user.email "essai-natif@users.noreply.github.com"
wt=/tmp/natif-captures
rm -rf "$wt"
if git fetch --depth 1 origin +refs/heads/natif-captures:refs/remotes/origin/natif-captures; then
  git worktree add --detach "$wt" origin/natif-captures
  cd "$wt"
else
  git worktree add --detach "$wt" HEAD
  cd "$wt"
  git checkout --orphan natif-captures
  git rm -rqf .
fi
rm -rf "$quoi"
cp -r "$src" "$quoi"
git add -A "$quoi"
git commit -m "Essai $quoi : $(date -u +%Y-%m-%dT%H:%MZ) (${GITHUB_SHA:0:7})" || { echo "rien de neuf"; exit 0; }
for i in 1 2 3 4; do
  git push origin HEAD:refs/heads/natif-captures && exit 0
  sleep 5
  git fetch --depth 5 origin +refs/heads/natif-captures:refs/remotes/origin/natif-captures
  git rebase origin/natif-captures
done
exit 1
