!if /FileExists "${PROJECT_DIR}\electron\installer\protect-calendar-data.ps1"
  !define CALENDAR_PROTECT_SCRIPT "${PROJECT_DIR}\electron\installer\protect-calendar-data.ps1"
  !define CALENDAR_REPAIR_SCRIPT "${PROJECT_DIR}\electron\installer\repair-015.ps1"
!else
  !define CALENDAR_PROTECT_SCRIPT "${PROJECT_DIR}/electron/installer/protect-calendar-data.ps1"
  !define CALENDAR_REPAIR_SCRIPT "${PROJECT_DIR}/electron/installer/repair-015.ps1"
!endif

; The macOS uninstaller reader reuses the installer stub. Different default
; icons invalidate the checksum of the embedded uninstaller.
!ifndef MUI_UNICON
  !define MUI_UNICON "${NSISDIR}\Contrib\Graphics\Icons\modern-install.ico"
!endif

!ifndef BUILD_UNINSTALLER
!macro customCheckAppRunning
  InitPluginsDir
  File /oname=$PLUGINSDIR\protect-calendar-data.ps1 "${CALENDAR_PROTECT_SCRIPT}"
  calendar_backup_retry:
  DetailPrint "更新前に保存データを保護しています..."
  nsExec::ExecToStack '"$PowerShellPath" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\protect-calendar-data.ps1" -InstallDirectory "$INSTDIR" -Product "${PRODUCT_FILENAME}"'
  Pop $0
  Pop $1
  DetailPrint $1
  ${If} $0 == 20
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${PRODUCT_FILENAME}で編集中の内容を保存し、アプリを終了してください。旧版やZIP版もすべて終了してから再試行してください。強制終了は行いません。" /SD IDCANCEL IDRETRY calendar_backup_retry
    SetErrorLevel 20
    Quit
  ${ElseIf} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "保存データの保護に失敗したため更新を中止しました。旧版と保存データは変更していません。空き容量・アクセス権を確認してください。保存データとアプリ本体が重なる場所にはインストールできません。" /SD IDOK
    SetErrorLevel 21
    Quit
  ${EndIf}
  !if "${APP_ID}" == "com.reidevai.calender"
  !if "${PRODUCT_FILENAME}" == "Calender"
  File /oname=$PLUGINSDIR\repair-015.ps1 "${CALENDAR_REPAIR_SCRIPT}"
  File /oname=$PLUGINSDIR\replacement.exe "${UNINSTALLER_OUT_FILE}"
  nsExec::ExecToStack '"$PowerShellPath" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\repair-015.ps1" -InstallDirectory "$INSTDIR"'
  Pop $0
  Pop $1
  DetailPrint $1
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "旧版のアンインストーラーを修復できなかったため更新を中止しました。" /SD IDOK
    SetErrorLevel 23
    Quit
  ${EndIf}
  !endif
  !endif
!macroend
!endif

!ifndef BUILD_UNINSTALLER
; Both electron-builder uninstall paths return the previous uninstaller status in $R0.
; A session without a desktop must be able to return a failure without user input.
!macro calendarCheckUninstall
  ${If} ${Errors}
    StrCpy $R0 22
  ${EndIf}
  ${If} $R0 != 0
    DetailPrint "Calender uninstall failed ($R0)"
    MessageBox MB_OK|MB_ICONSTOP "旧版の削除に失敗したため更新を中止しました。エラーコード $R0" /SD IDOK
    SetErrorLevel $R0
    Quit
  ${EndIf}
!macroend
!macro customUnInstallCheck
  !insertmacro calendarCheckUninstall
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro calendarCheckUninstall
!macroend
!endif
