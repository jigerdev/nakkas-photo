#!/usr/bin/env bash
set -euo pipefail
cd "$(cd "$(dirname "$0")" && pwd)"

echo "========================================================"
echo " Nakkas Studio - Before/After Görsel Dönüştürücü"
echo "========================================================"
echo ""

if ! command -v uv >/dev/null 2>&1; then
  echo "[Kurulum] uv kuruluyor..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

if ! command -v exiftool >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "[Kurulum] Homebrew ile exiftool kuruluyor..."
    brew install exiftool
  else
    echo "HATA: exiftool bulunamadı. Mac'te 'brew install exiftool' komutuyla veya https://exiftool.org adresinden kurun."
    read -r -p "Kapatmak için Enter'a basın..."
    exit 1
  fi
fi

echo "Mod seçin:"
echo "  1) Yan yana birleşik Before/After görselleri ortadan ikiye ayır + temizle (Varsayılan)"
echo "  2) Zaten ayrı olan Before/After veya genel site görsellerini temizle"
read -r -p "Seçim [1/2, Enter=1]: " MODE
MODE="${MODE:-1}"

echo ""
echo "Dönüştürülecek klasörü veya .zip dosyasını bu pencereye sürükleyip ENTER'a basın:"
read -r INPUT_PATH
# Strip surrounding quotes/spaces added by macOS Terminal drag-and-drop
INPUT_PATH="$(python3 -c 'import sys, shlex; s=sys.argv[1].strip(); print(shlex.split(s)[0] if s else "")' "$INPUT_PATH")"

if [ -z "$INPUT_PATH" ]; then
  echo "HATA: Dosya veya klasör seçilmedi."
  exit 1
fi

if [ "$MODE" = "2" ]; then
  ./hh-photo "$INPUT_PATH" --fit keep --max-edge 2000 --zip
  ./hh-photo "$INPUT_PATH" -o ./output/tekil-cms-webp --fit keep --max-edge 2000 --format webp --no-camera --zip
else
  ./hh-photo "$INPUT_PATH" --split-side-by-side --fit keep --zip
  ./hh-photo "$INPUT_PATH" -o ./output/cms-webp --split-side-by-side --fit keep --format webp --no-camera --zip
fi

echo ""
echo "TAMAMLANDI! Çıktılar ./output klasöründe."
command -v open >/dev/null 2>&1 && open ./output || true
read -r -p "Kapatmak için Enter'a basın..."
