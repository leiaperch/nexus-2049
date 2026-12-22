#!/usr/bin/env bash
# Regenere des familles de modeles puis le paquet du site : monter.sh <dossier de travail> [familles...]
set -euo pipefail
ici="$(cd "$(dirname "$0")" && pwd)"; sp="$1"; shift
familles=("$@"); [ ${#familles[@]} -gt 0 ] || familles=(affaires residentiel historique mixte portuaire humide engins)
bl="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"
cd "$ici"
printf '%s\n' "${familles[@]}" | xargs -P 4 -I{} sh -c '"$0" -b --factory-startup -t 2 -P immeubles.py -- "$1/kit" {} < /dev/null > "$1/kit-{}.log" 2>&1' "$bl" "$sp"
grep -hE "KIT|Error" "${familles[@]/#/$sp/kit-}" 2>/dev/null || for f in "${familles[@]}"; do grep -hE "KIT|Error" "$sp/kit-$f.log" || true; done
python emballer.py "$sp" ../../public/ville
