; Duovra 1.0.14 · Identidad de las notificaciones de Windows.
;
; Las notificaciones usan como AUMID el identificador de la aplicación (`dev.duovra.studio.beta`, que no
; cambia para conservar los datos). Windows toma el nombre y el icono del acceso directo del menú Inicio
; con ese AUMID. Las instalaciones que empezaron con la beta conservan además «Duovra Studio Beta.lnk»,
; con el mismo AUMID y el ejecutable y logotipo antiguos: Windows podía elegirlo y mostrar ese nombre.
;
; Al instalar o actualizar:
; - se retira solo ese acceso directo heredado del menú Inicio (el programa antiguo y sus archivos no se
;   tocan; sigue en «Aplicaciones instaladas» para desinstalarlo);
; - se registra la identidad del AUMID (nombre «Duovra» e icono actual), el mecanismo de Windows para
;   aplicaciones de escritorio sin paquete.
; Al desinstalar (no en una actualización) se elimina ese registro.

!define DUOVRA_AUMID_KEY "Software\Classes\AppUserModelId\${BUNDLEID}"

!macro NSIS_HOOK_POSTINSTALL
  ${If} ${FileExists} "$SMPROGRAMS\Duovra Studio Beta.lnk"
    ; Consulta de solo lectura y sin interpolar rutas del usuario en código PowerShell. Ante un error,
    ; timeout o AUMID distinto se conserva el acceso directo. nsExec mantiene la ventana oculta.
    Push $0
    Push $1
    nsExec::ExecToStack /TIMEOUT=10000 `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "$$ErrorActionPreference='Stop'; try { $$shell=New-Object -ComObject Shell.Application; $$folder=$$shell.NameSpace([Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)); $$link=$$folder.ParseName('Duovra Studio Beta.lnk'); if ($$link -and $$link.ExtendedProperty('System.AppUserModel.ID') -ceq '${BUNDLEID}') { exit 0 } } catch {}; exit 1"`
    Pop $0
    Pop $1
    ${If} $0 == 0
      Delete "$SMPROGRAMS\Duovra Studio Beta.lnk"
    ${EndIf}
    Pop $1
    Pop $0
  ${EndIf}
  WriteRegStr HKCU "${DUOVRA_AUMID_KEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr HKCU "${DUOVRA_AUMID_KEY}" "IconUri" "$INSTDIR\notification-icon.png"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegKey HKCU "${DUOVRA_AUMID_KEY}"
  ${EndIf}
!macroend
