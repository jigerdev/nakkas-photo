@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo  Nakkas Studio - HEPSINI TOPLU YAP (Tam Paket)
echo  (CMS WebP + Kamera JPG + Birlesik/Tekil + Denetim + ZIP)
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
    echo Donusturulecek klasoru, gorseli veya Drive .zip dosyasini bu pencereye surukleyip ENTER'a basin:
    set /p INPUT_PATH="> "
)
set "INPUT_PATH=%INPUT_PATH:"=%"

if "%INPUT_PATH%"=="" (
    echo HATA: Dosya veya klasor secilmedi.
    pause
    exit /b 1
)

echo.
echo [TAM PAKET] Tum formatlar, bolme/birlesik varyantlar ve ZIP'ler toplu uretiliyor...
uv run --project "%~dp0" hh-photo "%INPUT_PATH%" --all --fit keep --zip
if errorlevel 1 (
    echo.
    echo HATA olustu! Yukaridaki mesaji kontrol edin.
    pause
    exit /b 1
)

echo.
echo TAMAMLANDI! Cikti klasoru aciliyor: %~dp0output
explorer "%~dp0output"
pause
