; Nakkaş 1.0.1 — Modern UI 2 Windows 10/11 Setup Script
Unicode True
SetCompressor /SOLID lzma
SetCompressorDictSize 32

!define APP_NAME "Nakkaş"
!define APP_EXE "Nakkas.exe"
!define APP_VERSION "1.0.1"
!define APP_PUBLISHER "Nakkaş Studio"
!define APP_URL "https://github.com/jigerdev/nakkas-photo"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Nakkas"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_EXE}"
InstallDir "$LOCALAPPDATA\Programs\Nakkas"
InstallDirRegKey HKCU "Software\Nakkas" "InstallLocation"
RequestExecutionLevel user
BrandingText "${APP_PUBLISHER} — github.com/jigerdev/nakkas-photo"

VIProductVersion "1.0.1.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 ${APP_PUBLISHER}"
VIAddVersionKey "FileDescription" "${APP_NAME} Windows Kurulum Paketi"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"

!include "MUI2.nsh"

!define MUI_ABORTWARNING
!define MUI_ICON "${BUILD_DIR}\icon.ico"
!define MUI_UNICON "${BUILD_DIR}\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BUILD_DIR}\welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${BUILD_DIR}\welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${BUILD_DIR}\header.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "${BUILD_DIR}\header.bmp"

!define MUI_WELCOMEPAGE_TITLE "Nakkaş ${APP_VERSION} Kurulumuna Hoş Geldiniz"
!define MUI_WELCOMEPAGE_TEXT "Bu sihirbaz bilgisayarınıza Nakkaş Before/After Yapay Zekâ İzi Temizleyici & 9 Format Toplu Dönüşüm Stüdyosunu kuracaktır.$\r$\n$\r$\n• Tek Tuşla Dilimli Çark Menü (Varsayılan: Ctrl + Shift + H)$\r$\n• Tek Bırakışta Tam Paket (CMS WebP + Kamera JPG + Birleşik + ZIP)$\r$\n• Sağ Alt Köşede Kesintisiz Arka Plan İşlem Kapsülü$\r$\n• Masaüstü & Sağ Tık 'Gönder' Sürükle-Bırak Desteği$\r$\n• Python ve ExifTool Gömülüdür (Ek Kurulum Gerektirmez)$\r$\n$\r$\nDevam etmek için İleri'ye tıklayın."

!define MUI_FINISHPAGE_TITLE "Nakkaş Kurulumu Tamamlandı"
!define MUI_FINISHPAGE_TEXT "Nakkaş bilgisayarınıza başarıyla kuruldu.$\r$\n$\r$\n• İstediğiniz ekranda Ctrl + Shift + H tuşlarına basarak dilimli çark menüyü açabilirsiniz.$\r$\n• Masaüstündeki 'Nakkaş' kısayolunun üstüne doğrudan klasör veya .ZIP sürükleyip bırakabilirsiniz."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_PARAMETERS "--guide"
!define MUI_FINISHPAGE_RUN_TEXT "Nakkaş'ı ve Adım Adım Akıllı Kurulum Kılavuzunu başlat"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "English"

Section "Nakkaş" SecMain
  SectionIn RO

  nsExec::ExecToLog 'taskkill /F /IM "${APP_EXE}"'

  SetOutPath "$INSTDIR"
  File /r "${UNPACKED_DIR}\*.*"

  WriteRegStr HKCU "Software\Nakkas" "InstallLocation" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall Nakkas.exe"

  CreateDirectory "$SMPROGRAMS\Nakkaş"
  CreateShortCut "$SMPROGRAMS\Nakkaş\Nakkaş.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\Nakkaş\Kullanım Kılavuzu & Akıllı Asistan.lnk" "$INSTDIR\${APP_EXE}" "--guide" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\Nakkaş\Nakkaş Kaldır.lnk" "$INSTDIR\Uninstall Nakkas.exe" "" "$INSTDIR\Uninstall Nakkas.exe" 0
  CreateShortCut "$DESKTOP\Nakkaş.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SENDTO\Nakkaş (Tam Paket).lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE},0"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall Nakkas.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::ExecToLog 'taskkill /F /IM "${APP_EXE}"'

  Delete "$DESKTOP\Nakkaş.lnk"
  Delete "$SENDTO\Nakkaş (Tam Paket).lnk"
  RMDir /r "$SMPROGRAMS\Nakkaş"
  StrCpy $0 "$INSTDIR" "" -6
  StrCmp $0 "Nakkas" 0 nk_partial_remove
  RMDir /r "$INSTDIR"
  Goto nk_remove_done
  nk_partial_remove:
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\Uninstall Nakkas.exe"
  RMDir "$INSTDIR"
  nk_remove_done:

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\Nakkas"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Nakkaş"
SectionEnd
