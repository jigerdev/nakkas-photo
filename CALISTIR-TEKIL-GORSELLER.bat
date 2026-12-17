@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo  Nakkas Studio - Tekil / Ayri Gorsel Donusturucu
echo  (Zaten Ayri Olan Before/After veya Genel Site Gorselleri)
echo ========================================================
echo.

where uv >nul 2>&1
if errorlevel 1 (
    echo [Kurulum] uv bulunamadi, winget ile kuruluyor...
    winget install --id=astral-sh.uv -e --accept-source-agreements --accept-package-agreements
    set "PATH=%USERPROFILE%\.local\bin;%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
)

where exiftool >nul 2>&1
if errorlevel 1 (
    echo [Kurulum] exiftool bulunamadi, winget ile kuruluyor...
    winget install --id=OliverBetz.ExifTool -e --accept-source-agreements --accept-package-agreements
    set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
)

set "INPUT_PATH=%~1"
if "%INPUT_PATH%"=="" (
    echo Donusturulecek klasoru veya Drive .zip dosyasini bu pencereye surukleyip ENTER'a basin:
    set /p INPUT_PATH="> "
)
set "INPUT_PATH=%INPUT_PATH:"=%"

if "%INPUT_PATH%"=="" (
    echo HATA: Dosya veya klasor secilmedi.
    pause
    exit /b 1
)

echo.
echo [1/2] JPG paketi uretiliyor (orijinal oran korunuyor, AI izleri siliniyor + EXIF yaziliyor)...
uv run --project "%~dp0" hh-photo "%INPUT_PATH%" --fit keep --max-edge 2000 --zip
if errorlevel 1 (
    echo.
    echo HATA olustu! Yukaridaki mesaji kontrol edin.
    pause
    exit /b 1
)

echo.
echo [2/2] Site/CMS yuklemesine hazir WebP paketi uretiliyor...
uv run --project "%~dp0" hh-photo "%INPUT_PATH%" -o "%~dp0output\tekil-cms-webp" --fit keep --max-edge 2000 --format webp --no-camera --zip

echo.
echo TAMAMLANDI! Cikti klasoru aciliyor: %~dp0output
explorer "%~dp0output"
pause
