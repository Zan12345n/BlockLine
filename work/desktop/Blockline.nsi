; Build with NSIS 3.11 from the prepared Windows release.
; PAYLOAD and SETUP may be overridden at compile time for packaging tests.
Target amd64-unicode
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all
SetCompressor /SOLID zlib
CRCCheck force
!include "MUI2.nsh"
!include "WinVer.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"

!define /ifndef PAYLOAD "..\desktop-cache\win32"
!define /ifndef SETUP "..\desktop-cache\Blockline-Setup.exe"
!define INSTALLROOT "$LOCALAPPDATA\Programs\Blockline"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.blockline.game"
!define APPID "com.blockline.game"
!define VERSION "1.11.1"
!define MARKER "$INSTDIR\Blockline-install.ini"

Name "BLOCKLINE"
Caption "BLOCKLINE ${VERSION} Setup"
OutFile "${SETUP}"
InstallDir "${INSTALLROOT}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "BLOCKLINE"
VIAddVersionKey "FileDescription" "BLOCKLINE Desktop Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "BLOCKLINE"
BrandingText "BLOCKLINE    /    WINDOWS x64    /    ${VERSION}"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install BLOCKLINE"
!define MUI_WELCOMEPAGE_TEXT "Play solo, join friends or host a match on this computer.$\r$\n$\r$\nSetup installs the game for your Windows account and adds it to the Start menu.$\r$\n$\r$\nClose any running copy of BLOCKLINE before you continue."
!insertmacro MUI_PAGE_WELCOME
!define MUI_COMPONENTSPAGE_TEXT_TOP "Choose your shortcuts. The game will be installed in $INSTDIR."
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "BLOCKLINE is ready"
!define MUI_FINISHPAGE_TEXT "Launch the game from the Start menu. To play online, choose Host Lobby or Find Lobby and share a private invite code with your friends."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Blockline.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Play BLOCKLINE"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove BLOCKLINE and its shortcuts from this account? Your local profile, controls and saved settings will be kept."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

; Restrict changes to our own installation and never traverse junctions
; in the managed folders.
!macro CheckDirectory folder
  System::Call 'kernel32::GetFileAttributesW(w "${folder}")i.r0'
  ${If} $0 <> -1
    IntOp $0 $0 & 0x410
    ${If} $0 <> 0x10
      MessageBox MB_ICONSTOP|MB_OK "Setup needs a regular directory at ${folder}." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
!macroend

!macro CheckClosed filename
  ${If} ${FileExists} "$INSTDIR\${filename}"
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\${filename}", i 0x40000000, i 0, p 0, i 3, i 0, p 0)p.r0'
    ${If} $0 P= -1
      MessageBox MB_ICONSTOP|MB_OK "Close BLOCKLINE and run setup again. The file ${filename} is in use or unavailable." /SD IDOK
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
  ${EndIf}
!macroend

!macro CheckLocation
  SetShellVarContext current
  SetRegView 64
  !insertmacro CheckDirectory "$LOCALAPPDATA\Programs"
  !insertmacro CheckDirectory "$INSTDIR"
  !insertmacro CheckDirectory "$INSTDIR\resources"
  !insertmacro CheckDirectory "$INSTDIR\resources\server"
  !insertmacro CheckDirectory "$INSTDIR\locales"
  !insertmacro CheckClosed "Blockline.exe"
  !insertmacro CheckClosed "resources\alt-space.node"
  !insertmacro CheckClosed "resources\server\Blockline-Server.exe"
  !insertmacro CheckClosed "resources\server\cloudflared.exe"
!macroend

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_OK "BLOCKLINE requires Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  StrCpy $INSTDIR "${INSTALLROOT}"
  !insertmacro CheckLocation
  ${If} ${FileExists} "$INSTDIR\*.*"
    ReadINIStr $0 "${MARKER}" "Game" "Id"
    ${If} $0 != "${APPID}"
      MessageBox MB_ICONSTOP|MB_OK "The folder $INSTDIR already exists. Move that folder to a safe place before installing BLOCKLINE." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  ${If} $INSTDIR != "${INSTALLROOT}"
    MessageBox MB_ICONSTOP|MB_OK "Run Uninstall.exe from the original BLOCKLINE installation." /SD IDOK
    Abort
  ${EndIf}
  !insertmacro CheckLocation
  ReadINIStr $0 "${MARKER}" "Game" "Id"
  ${If} $0 != "${APPID}"
    MessageBox MB_ICONSTOP|MB_OK "The BLOCKLINE installation record is missing. No files have been removed." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

; A shared allowlist means setup and uninstall manage exactly the same files.
; Every Delete operates on a literal filename. All directory removals are
; nonrecursive, so extra files and the separate profile are preserved.
!macro Put path
  File "${PAYLOAD}\${path}"
!macroend
!macro Remove path
  Delete "$INSTDIR\${path}"
!macroend
!macro Files action
  !define Item "!insertmacro ${action}"
  !if "${action}" == "Put"
    SetOutPath "$INSTDIR"
  !endif
  ${Item} "Blockline.exe"
  ${Item} "LICENSE"
  ${Item} "LICENSES.chromium.html"
  ${Item} "chrome_100_percent.pak"
  ${Item} "chrome_200_percent.pak"
  ${Item} "d3dcompiler_47.dll"
  ${Item} "dxcompiler.dll"
  ${Item} "electron_wer.dll"
  ${Item} "ffmpeg.dll"
  ${Item} "icudtl.dat"
  ${Item} "resources.pak"
  ${Item} "snapshot_blob.bin"
  ${Item} "v8_context_snapshot.bin"
  ${Item} "version"
  ${Item} "vk_swiftshader.dll"
  ${Item} "vk_swiftshader_icd.json"
  ${Item} "vulkan-1.dll"
  ${Item} "Host-Readme.txt"
  ${Item} "Third-party-licenses.txt"
  ${Item} "Cloudflared-notices.txt"
  !if "${action}" == "Put"
    SetOutPath "$INSTDIR\locales"
  !endif
  ${Item} "locales\af.pak"
  ${Item} "locales\am.pak"
  ${Item} "locales\ar.pak"
  ${Item} "locales\bg.pak"
  ${Item} "locales\bn.pak"
  ${Item} "locales\ca.pak"
  ${Item} "locales\cs.pak"
  ${Item} "locales\da.pak"
  ${Item} "locales\de.pak"
  ${Item} "locales\el.pak"
  ${Item} "locales\en-GB.pak"
  ${Item} "locales\en-US.pak"
  ${Item} "locales\es-419.pak"
  ${Item} "locales\es.pak"
  ${Item} "locales\et.pak"
  ${Item} "locales\fa.pak"
  ${Item} "locales\fi.pak"
  ${Item} "locales\fil.pak"
  ${Item} "locales\fr.pak"
  ${Item} "locales\gu.pak"
  ${Item} "locales\he.pak"
  ${Item} "locales\hi.pak"
  ${Item} "locales\hr.pak"
  ${Item} "locales\hu.pak"
  ${Item} "locales\id.pak"
  ${Item} "locales\it.pak"
  ${Item} "locales\ja.pak"
  ${Item} "locales\kn.pak"
  ${Item} "locales\ko.pak"
  ${Item} "locales\lt.pak"
  ${Item} "locales\lv.pak"
  ${Item} "locales\ml.pak"
  ${Item} "locales\mr.pak"
  ${Item} "locales\ms.pak"
  ${Item} "locales\nb.pak"
  ${Item} "locales\nl.pak"
  ${Item} "locales\pl.pak"
  ${Item} "locales\pt-BR.pak"
  ${Item} "locales\pt-PT.pak"
  ${Item} "locales\ro.pak"
  ${Item} "locales\ru.pak"
  ${Item} "locales\sk.pak"
  ${Item} "locales\sl.pak"
  ${Item} "locales\sr.pak"
  ${Item} "locales\sv.pak"
  ${Item} "locales\sw.pak"
  ${Item} "locales\ta.pak"
  ${Item} "locales\te.pak"
  ${Item} "locales\th.pak"
  ${Item} "locales\tr.pak"
  ${Item} "locales\uk.pak"
  ${Item} "locales\ur.pak"
  ${Item} "locales\vi.pak"
  ${Item} "locales\zh-CN.pak"
  ${Item} "locales\zh-TW.pak"
  !if "${action}" == "Put"
    SetOutPath "$INSTDIR\resources"
  !endif
  ${Item} "resources\app.asar"
  ${Item} "resources\alt-space.node"
  !if "${action}" == "Put"
    SetOutPath "$INSTDIR\resources\server"
  !endif
  ${Item} "resources\server\Blockline-Server.exe"
  ${Item} "resources\server\cloudflared.exe"
  !undef Item
!macroend

; Existing shortcuts with the same name are left alone. Mark new links with
; the same AppUserModelID as the game so Windows groups them on the taskbar.
!macro AddShortcut folder
  ${IfNot} ${FileExists} "${folder}\BLOCKLINE.lnk"
    CreateShortcut "${folder}\BLOCKLINE.lnk" "$INSTDIR\Blockline.exe" "" "$INSTDIR\Blockline.exe" 0 SW_SHOWNORMAL "" "Play BLOCKLINE"
    System::Call 'shell32::SHGetPropertyStoreFromParsingName(w "${folder}\BLOCKLINE.lnk",p 0,i 2,g "${IID_IPropertyStore}",*p0.r0)i.r1'
    ${If} $1 = 0
      System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r2'
      System::Call 'shlwapi::SHStrDupW(w "${APPID}",*p0.r3)i.r1'
      ${If} $1 = 0
        System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_LPWSTR},,p r3)p.r4'
        ${IPropertyStore::SetValue} $0 '($2,$4)'
        ${IPropertyStore::Commit} $0 ""
        System::Call 'ole32::CoTaskMemFree(p r3)'
        System::Free $4
      ${EndIf}
      System::Free $2
      ${IUnknown::Release} $0 ""
    ${EndIf}
  ${EndIf}
!macroend

; Only remove shortcuts which still point to this installation.
!macro DropShortcut folder
  ${If} ${FileExists} "${folder}\BLOCKLINE.lnk"
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
    ${If} $0 P<> 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
      ${If} $1 P<> 0
        ${IPersistFile::Load} $1 '("${folder}\BLOCKLINE.lnk",0).r2'
        ${If} $2 = 0
          ${IShellLink::GetPath} $0 '(.r3,${NSIS_MAX_STRLEN},0,0).r2'
          ${If} $2 = 0
          ${AndIf} $3 == "$INSTDIR\Blockline.exe"
            Delete "${folder}\BLOCKLINE.lnk"
          ${EndIf}
        ${EndIf}
        ${IUnknown::Release} $1 ""
      ${EndIf}
      ${IUnknown::Release} $0 ""
    ${EndIf}
  ${EndIf}
!macroend

Section "BLOCKLINE and Start menu shortcut" Main
  SectionIn RO
  SetOutPath "$INSTDIR"
  ClearErrors
  WriteINIStr "${MARKER}" "Game" "Id" "${APPID}"
  ${If} ${Errors}
    Abort "Setup could not write to the installation folder."
  ${EndIf}
  !insertmacro Files Put
  SetOutPath "$INSTDIR"
  ClearErrors
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ${If} ${Errors}
    Abort "Setup could not create the uninstaller."
  ${EndIf}
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "BLOCKLINE"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" '"$INSTDIR\Blockline.exe",0'
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  SectionGetSize ${Main} $0
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" "$0"
  !insertmacro AddShortcut "$SMPROGRAMS"
SectionEnd

Section "Desktop shortcut" DesktopLink
  !insertmacro AddShortcut "$DESKTOP"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Main} "Install BLOCKLINE and its multiplayer server for this Windows account."
  !insertmacro MUI_DESCRIPTION_TEXT ${DesktopLink} "Add a shortcut to your desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  !insertmacro DropShortcut "$SMPROGRAMS"
  !insertmacro DropShortcut "$DESKTOP"
  !insertmacro Files Remove
  DeleteRegKey HKCU "${APPKEY}"
  Delete "${MARKER}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR\resources\server"
  RMDir "$INSTDIR\resources"
  RMDir "$INSTDIR\locales"
  RMDir "$INSTDIR"
SectionEnd
