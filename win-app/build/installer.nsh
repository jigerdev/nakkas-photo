!macro customInstall
  CreateShortCut "$SENDTO\Nakkaş (Tam Paket).lnk" "$INSTDIR\Nakkas.exe" "" "$INSTDIR\Nakkas.exe" 0
!macroend

!macro customUnInstall
  Delete "$SENDTO\Nakkaş (Tam Paket).lnk"
!macroend
