#!/bin/sh
# Construit l'archive de livraison (sans node_modules ni dist).
set -e
cd "$(dirname "$0")/.."
rm -f /mnt/user-data/outputs/lune-rouge-multi.zip 2>/dev/null || true
OUT="${1:-/mnt/user-data/outputs/lune-rouge-multi.zip}"
zip -qr "$OUT" . -x 'node_modules/*' -x 'dist/*' -x '*.sqlite*' -x 'tests/e2e/shots/*' -x '.env'
echo "archive : $OUT"
unzip -l "$OUT" | tail -1
