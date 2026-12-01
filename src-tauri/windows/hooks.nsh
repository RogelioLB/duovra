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
  IfFileExists "$SMPROGRAMS\Duovra Studio Beta.lnk" 0 +2
    Delete "$SMPROGRAMS\Duovra Studio Beta.lnk"
  WriteRegStr HKCU "${DUOVRA_AUMID_KEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr HKCU "${DUOVRA_AUMID_KEY}" "IconUri" "$INSTDIR\notification-icon.png"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegKey HKCU "${DUOVRA_AUMID_KEY}"
  ${EndIf}
!macroend
