#ifndef AppVersion
  #define AppVersion "0.1.1"
#endif
#ifndef SourceDistDir
  #define SourceDistDir "..\..\dist-standalone\__main__.dist"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\release-dist"
#endif
#ifndef OutputBaseName
  #define OutputBaseName "lustyx-setup-windows-x64"
#endif

[Setup]
AppId={{8F6D3C9A-4E2B-4B7A-9C1F-5A3D8E7B2C14}
AppName=Lustyx
AppVersion={#AppVersion}
AppVerName=Lustyx {#AppVersion}
AppPublisher=ZEUN-B174
AppPublisherURL=https://zeun-b174.github.io/Lustyx/
AppSupportURL=https://github.com/ZEUN-B174/Lustyx/issues
AppUpdatesURL=https://github.com/ZEUN-B174/Lustyx/releases
DefaultDirName={autopf}\Lustyx
DefaultGroupName=Lustyx
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableWelcomePage=no
DisableProgramGroupPage=yes
LicenseFile=..\..\LICENSE
SetupIconFile=..\..\assets\lustyx.ico
UninstallDisplayIcon={app}\assets\lustyx.ico
UninstallDisplayName=Lustyx ({#AppVersion})
LanguageDetectionMethod=uilanguage
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ChangesEnvironment=yes
ChangesAssociations=yes
CloseApplications=yes
CloseApplicationsFilter=*.exe,*.dll,*.pyd
OutputDir={#OutputDir}
OutputBaseFilename={#OutputBaseName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[CustomMessages]
korean.GroupAdditional=추가 옵션:
korean.TaskAddPath=PATH 환경 변수에 Lustyx 추가 (터미널에서 lustyx 명령 사용)
korean.TaskAssocLx=.lx 파일 연결 및 더블클릭 실행 등록
korean.TaskDesktopIcon=바탕 화면에 Lustyx REPL 바로 가기 만들기
korean.RunRepl=Lustyx REPL 지금 실행
korean.OpenDocs=Lustyx 공식 문서 열기
korean.CtxRunLustyx=Lustyx로 실행
korean.LxFileTypeDesc=Lustyx 스크립트
korean.UpdateNoticeUpgrade=이미 Lustyx %1 버전이 설치되어 있습니다.%n%n계속 진행하면 기존 설정을 유지한 채 %2 버전으로 업데이트합니다.
korean.UpdateNoticeReinstall=이미 동일한 Lustyx %1 버전이 설치되어 있습니다.%n%n계속 진행하면 기존 설치를 복구하거나 선택한 옵션으로 다시 설정합니다.
korean.UpdateNoticeDowngrade=현재 더 최신 버전인 Lustyx %1 버전이 설치되어 있습니다.%n%n계속 진행하면 %2 버전으로 덮어씁니다.
korean.ReadyModeHeader=설치 모드:
korean.ReadyModeUpgrade=업데이트 (%1 -> %2)
korean.ReadyModeReinstall=재설치 / 옵션 변경 (%1)
korean.ReadyModeDowngrade=이전 버전으로 덮어쓰기 (%1 -> %2)

english.GroupAdditional=Additional options:
english.TaskAddPath=Add Lustyx to PATH (use the lustyx command in the terminal)
english.TaskAssocLx=Associate .lx files and enable double-click execution
english.TaskDesktopIcon=Create a desktop shortcut for Lustyx REPL
english.RunRepl=Launch Lustyx REPL now
english.OpenDocs=Open Lustyx Documentation
english.CtxRunLustyx=Run with Lustyx
english.LxFileTypeDesc=Lustyx Script
english.UpdateNoticeUpgrade=Lustyx %1 is already installed.%n%nContinuing will update your existing installation to version %2 while preserving your existing settings.
english.UpdateNoticeReinstall=Lustyx %1 (the same version) is already installed.%n%nContinuing will repair the existing installation or reconfigure your selected options.
english.UpdateNoticeDowngrade=A newer version (Lustyx %1) is already installed.%n%nContinuing will overwrite it with version %2.
english.ReadyModeHeader=Install mode:
english.ReadyModeUpgrade=Update (%1 -> %2)
english.ReadyModeReinstall=Reinstall / Modify options (%1)
english.ReadyModeDowngrade=Overwrite with older version (%1 -> %2)

[Tasks]
Name: "addtopath"; Description: "{cm:TaskAddPath}"; GroupDescription: "{cm:GroupAdditional}"
Name: "associatelx"; Description: "{cm:TaskAssocLx}"; GroupDescription: "{cm:GroupAdditional}"
Name: "desktopicon"; Description: "{cm:TaskDesktopIcon}"; GroupDescription: "{cm:GroupAdditional}"; Flags: unchecked

[Files]
Source: "{#SourceDistDir}\*"; DestDir: "{app}\bin"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "lustyx-run.cmd"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\..\assets\lustyx.ico"; DestDir: "{app}\assets"; Flags: ignoreversion
Source: "..\..\assets\lustyx-file.ico"; DestDir: "{app}\assets"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Registry]
Root: HKA; Subkey: "Software\Classes\.lx"; ValueType: string; ValueName: ""; ValueData: "Lustyx.Script"; Flags: uninsdeletevalue uninsdeletekeyifempty; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\.lx"; ValueType: string; ValueName: "Content Type"; ValueData: "text/plain"; Flags: uninsdeletevalue uninsdeletekeyifempty; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\.lx"; ValueType: string; ValueName: "PerceivedType"; ValueData: "text"; Flags: uninsdeletevalue uninsdeletekeyifempty; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\Lustyx.Script"; ValueType: string; ValueName: ""; ValueData: "{cm:LxFileTypeDesc}"; Flags: uninsdeletekey; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\Lustyx.Script\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\assets\lustyx-file.ico"",0"; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\Lustyx.Script\shell\open"; ValueType: string; ValueName: ""; ValueData: "{cm:CtxRunLustyx}"; Tasks: associatelx
Root: HKA; Subkey: "Software\Classes\Lustyx.Script\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\bin\lustyx-run.cmd"" ""%1"" %*"; Tasks: associatelx

[Icons]
Name: "{group}\Lustyx REPL"; Filename: "{app}\bin\lustyx.exe"; IconFilename: "{app}\assets\lustyx.ico"
Name: "{group}\{cm:OpenDocs}"; Filename: "https://zeun-b174.github.io/Lustyx/"; IconFilename: "{app}\assets\lustyx.ico"; Languages: korean
Name: "{group}\{cm:OpenDocs}"; Filename: "https://zeun-b174.github.io/Lustyx/en/"; IconFilename: "{app}\assets\lustyx.ico"; Languages: english
Name: "{group}\{cm:UninstallProgram,Lustyx}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Lustyx REPL"; Filename: "{app}\bin\lustyx.exe"; IconFilename: "{app}\assets\lustyx.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\bin\lustyx.exe"; Description: "{cm:RunRepl}"; Flags: nowait postinstall skipifsilent unchecked; Languages: korean
Filename: "{app}\bin\lustyx.exe"; Parameters: "--lang en"; Description: "{cm:RunRepl}"; Flags: nowait postinstall skipifsilent unchecked; Languages: english

[InstallDelete]
Type: filesandordirs; Name: "{localappdata}\Lustyx\cache"
Type: dirifempty; Name: "{localappdata}\Lustyx"
Type: files; Name: "{app}\bin\*.dll"
Type: files; Name: "{app}\bin\*.pyd"
Type: files; Name: "{group}\Lustyx 공식 문서 열기.url"; Languages: english
Type: files; Name: "{group}\Lustyx 제거.lnk"; Languages: english
Type: files; Name: "{group}\Open Lustyx Documentation.url"; Languages: korean
Type: files; Name: "{group}\Uninstall Lustyx.lnk"; Languages: korean

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\Lustyx\cache"
Type: dirifempty; Name: "{localappdata}\Lustyx"

[Code]
const
  UninstallRegKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8F6D3C9A-4E2B-4B7A-9C1F-5A3D8E7B2C14}_is1';

var
  InstalledVersion: string;
  VersionCompareResult: Integer;
  LegacyScriptCleaned: Boolean;

function NormalizePathEntry(S: string): string;
begin
  Result := Trim(S);
  while (Length(Result) > 1) and (Result[Length(Result)] = '\') do
    Delete(Result, Length(Result), 1);
end;

procedure GetPathRootAndKey(var RootKey: Integer; var SubKey: string);
begin
  if IsAdminInstallMode then
  begin
    RootKey := HKLM;
    SubKey := 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment';
  end
  else
  begin
    RootKey := HKCU;
    SubKey := 'Environment';
  end;
end;

function GetInstalledVersion: string;
var
  RootKey: Integer;
  Ver: string;
begin
  Result := '';
  if IsAdminInstallMode then
    RootKey := HKLM
  else
    RootKey := HKCU;

  if RegQueryStringValue(RootKey, UninstallRegKey, 'DisplayVersion', Ver) then
    Result := Trim(Ver);
end;

procedure AppendMemoSection(var Target: string; const Section, NewLine: string);
begin
  if Section = '' then
    Exit;
  if Target <> '' then
    Target := Target + NewLine + NewLine;
  Target := Target + Section;
end;

procedure InitializeWizard;
var
  InstalledPacked, TargetPacked: Int64;
  Notice: string;
begin
  InstalledVersion := GetInstalledVersion;
  if InstalledVersion = '' then
    Exit;

  if StrToVersion(InstalledVersion, InstalledPacked) and
     StrToVersion('{#AppVersion}', TargetPacked) then
    VersionCompareResult := ComparePackedVersion(InstalledPacked, TargetPacked)
  else if CompareText(InstalledVersion, '{#AppVersion}') = 0 then
    VersionCompareResult := 0
  else
    VersionCompareResult := -1;

  if VersionCompareResult < 0 then
    Notice := FmtMessage(CustomMessage('UpdateNoticeUpgrade'), [InstalledVersion, '{#AppVersion}'])
  else if VersionCompareResult = 0 then
    Notice := FmtMessage(CustomMessage('UpdateNoticeReinstall'), [InstalledVersion])
  else
    Notice := FmtMessage(CustomMessage('UpdateNoticeDowngrade'), [InstalledVersion, '{#AppVersion}']);

  WizardForm.WelcomeLabel2.Caption := Notice;
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo,
  MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: string): string;
var
  S, ModeLine: string;
begin
  S := '';
  if InstalledVersion <> '' then
  begin
    if VersionCompareResult < 0 then
      ModeLine := FmtMessage(CustomMessage('ReadyModeUpgrade'), [InstalledVersion, '{#AppVersion}'])
    else if VersionCompareResult = 0 then
      ModeLine := FmtMessage(CustomMessage('ReadyModeReinstall'), [InstalledVersion])
    else
      ModeLine := FmtMessage(CustomMessage('ReadyModeDowngrade'), [InstalledVersion, '{#AppVersion}']);

    AppendMemoSection(S, CustomMessage('ReadyModeHeader') + NewLine + Space + ModeLine, NewLine);
  end;

  AppendMemoSection(S, MemoUserInfoInfo, NewLine);
  AppendMemoSection(S, MemoDirInfo, NewLine);
  AppendMemoSection(S, MemoTypeInfo, NewLine);
  AppendMemoSection(S, MemoComponentsInfo, NewLine);
  AppendMemoSection(S, MemoGroupInfo, NewLine);
  AppendMemoSection(S, MemoTasksInfo, NewLine);

  Result := S;
end;

procedure AddDirToPath(Dir: string);
var
  RootKey: Integer;
  SubKey, Paths, Remaining, Entry, NormDir, NewPaths: string;
  SepPos: Integer;
  Found: Boolean;
begin
  NormDir := NormalizePathEntry(Dir);
  if NormDir = '' then
    Exit;

  GetPathRootAndKey(RootKey, SubKey);
  if not RegQueryStringValue(RootKey, SubKey, 'Path', Paths) then
    Paths := '';

  Found := False;
  NewPaths := '';
  Remaining := Paths;
  while Remaining <> '' do
  begin
    SepPos := Pos(';', Remaining);
    if SepPos > 0 then
    begin
      Entry := Copy(Remaining, 1, SepPos - 1);
      Delete(Remaining, 1, SepPos);
    end
    else
    begin
      Entry := Remaining;
      Remaining := '';
    end;

    if Trim(Entry) <> '' then
    begin
      if CompareText(NormalizePathEntry(Entry), NormDir) = 0 then
        Found := True;
      if NewPaths <> '' then
        NewPaths := NewPaths + ';';
      NewPaths := NewPaths + Trim(Entry);
    end;
  end;

  if not Found then
  begin
    if NewPaths <> '' then
      NewPaths := NewPaths + ';';
    NewPaths := NewPaths + Dir;
    RegWriteExpandStringValue(RootKey, SubKey, 'Path', NewPaths);
  end;
end;

procedure RemoveDirFromSpecificPath(RootKey: Integer; SubKey, Dir: string);
var
  Paths, Remaining, Entry, NormDir, NewPaths: string;
  SepPos: Integer;
  Changed: Boolean;
begin
  NormDir := NormalizePathEntry(Dir);
  if NormDir = '' then
    Exit;

  if not RegQueryStringValue(RootKey, SubKey, 'Path', Paths) then
    Exit;

  Changed := False;
  NewPaths := '';
  Remaining := Paths;
  while Remaining <> '' do
  begin
    SepPos := Pos(';', Remaining);
    if SepPos > 0 then
    begin
      Entry := Copy(Remaining, 1, SepPos - 1);
      Delete(Remaining, 1, SepPos);
    end
    else
    begin
      Entry := Remaining;
      Remaining := '';
    end;

    if Trim(Entry) <> '' then
    begin
      if CompareText(NormalizePathEntry(Entry), NormDir) = 0 then
        Changed := True
      else
      begin
        if NewPaths <> '' then
          NewPaths := NewPaths + ';';
        NewPaths := NewPaths + Trim(Entry);
      end;
    end;
  end;

  if Changed then
    RegWriteExpandStringValue(RootKey, SubKey, 'Path', NewPaths);
end;

procedure RemoveDirFromPath(Dir: string);
var
  RootKey: Integer;
  SubKey: string;
begin
  GetPathRootAndKey(RootKey, SubKey);
  RemoveDirFromSpecificPath(RootKey, SubKey, Dir);
end;

procedure CleanupLegacyScriptInstall;
var
  LegacyBinDir, TargetBinDir, LegacyExe: string;
begin
  LegacyScriptCleaned := False;
  LegacyBinDir := ExpandConstant('{localappdata}\Lustyx\bin');
  TargetBinDir := ExpandConstant('{app}\bin');
  if CompareText(NormalizePathEntry(LegacyBinDir), NormalizePathEntry(TargetBinDir)) = 0 then
    Exit;
  LegacyExe := LegacyBinDir + '\lustyx.exe';
  if FileExists(LegacyExe) then
  begin
    LegacyScriptCleaned := True;
    DeleteFile(LegacyExe);
    RemoveDir(LegacyBinDir);
    RemoveDirFromSpecificPath(HKCU, 'Environment', LegacyBinDir);
  end;
end;

procedure RemoveLxFileAssociation;
var
  AssocRootKey: Integer;
  CurProgId: string;
begin
  if IsAdminInstallMode then
    AssocRootKey := HKLM
  else
    AssocRootKey := HKCU;

  if RegQueryStringValue(AssocRootKey, 'Software\Classes\.lx', '', CurProgId) and
     (CompareText(Trim(CurProgId), 'Lustyx.Script') = 0) then
  begin
    RegDeleteValue(AssocRootKey, 'Software\Classes\.lx', '');
    RegDeleteValue(AssocRootKey, 'Software\Classes\.lx', 'Content Type');
    RegDeleteValue(AssocRootKey, 'Software\Classes\.lx', 'PerceivedType');
    RegDeleteKeyIfEmpty(AssocRootKey, 'Software\Classes\.lx');
  end;
  RegDeleteKeyIncludingSubkeys(AssocRootKey, 'Software\Classes\Lustyx.Script');
end;

procedure GetStateRootAndKey(var RootKey: Integer; var SubKey: string);
begin
  if IsAdminInstallMode then
    RootKey := HKLM
  else
    RootKey := HKCU;
  SubKey := 'Software\Lustyx';
end;

procedure CleanupWizardInstallLanguage;
var
  EnvRootKey, StateRootKey: Integer;
  EnvSubKey, StateSubKey, ExistingLang: string;
  ManagedFlag: Cardinal;
begin
  GetPathRootAndKey(EnvRootKey, EnvSubKey);
  GetStateRootAndKey(StateRootKey, StateSubKey);

  if RegQueryDWordValue(StateRootKey, StateSubKey, 'ManagedLang', ManagedFlag) and (ManagedFlag = 1) then
  begin
    if RegQueryStringValue(EnvRootKey, EnvSubKey, 'LUSTYX_LANG', ExistingLang) and (CompareText(Trim(ExistingLang), 'en') = 0) then
      RegDeleteValue(EnvRootKey, EnvSubKey, 'LUSTYX_LANG');
    RegDeleteValue(StateRootKey, StateSubKey, 'ManagedLang');
    RegDeleteKeyIfEmpty(StateRootKey, StateSubKey);
  end;
end;

procedure CleanupLegacyScriptLang;
var
  ExistingLang, ScriptManagedLang: string;
begin
  if RegQueryStringValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang', ScriptManagedLang) then
  begin
    if RegQueryStringValue(HKCU, 'Environment', 'LUSTYX_LANG', ExistingLang) and (CompareText(Trim(ExistingLang), Trim(ScriptManagedLang)) = 0) then
      RegDeleteValue(HKCU, 'Environment', 'LUSTYX_LANG');
    RegDeleteValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang');
    RegDeleteKeyIfEmpty(HKCU, 'Software\Lustyx');
  end;
end;

procedure ConfigureInstallLanguage;
var
  EnvRootKey, StateRootKey: Integer;
  EnvSubKey, StateSubKey, ExistingLang, ExistingUserLang, ScriptManagedLang: string;
  HasExisting, OwnedByScript: Boolean;
begin
  if CompareText(ActiveLanguage, 'english') = 0 then
  begin
    GetPathRootAndKey(EnvRootKey, EnvSubKey);
    GetStateRootAndKey(StateRootKey, StateSubKey);
    HasExisting := RegQueryStringValue(EnvRootKey, EnvSubKey, 'LUSTYX_LANG', ExistingLang) and (Trim(ExistingLang) <> '');
    OwnedByScript := False;
    if HasExisting and (not IsAdminInstallMode) and RegQueryStringValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang', ScriptManagedLang) then
      OwnedByScript := CompareText(Trim(ExistingLang), Trim(ScriptManagedLang)) = 0;
    if (not HasExisting) or OwnedByScript then
    begin
      if RegWriteStringValue(EnvRootKey, EnvSubKey, 'LUSTYX_LANG', 'en') then
      begin
        RegWriteDWordValue(StateRootKey, StateSubKey, 'ManagedLang', 1);
        if OwnedByScript then
        begin
          RegDeleteValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang');
          RegDeleteKeyIfEmpty(HKCU, 'Software\Lustyx');
        end;
      end;
    end;
    if IsAdminInstallMode and RegQueryStringValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang', ScriptManagedLang) then
    begin
      if RegQueryStringValue(HKCU, 'Environment', 'LUSTYX_LANG', ExistingUserLang) and (CompareText(Trim(ExistingUserLang), Trim(ScriptManagedLang)) = 0) then
        RegDeleteValue(HKCU, 'Environment', 'LUSTYX_LANG');
      RegDeleteValue(HKCU, 'Software\Lustyx', 'ScriptManagedLang');
      RegDeleteKeyIfEmpty(HKCU, 'Software\Lustyx');
    end;
  end
  else
  begin
    CleanupWizardInstallLanguage;
    if LegacyScriptCleaned then
      CleanupLegacyScriptLang;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    CleanupLegacyScriptInstall;
    if WizardIsTaskSelected('addtopath') then
      AddDirToPath(ExpandConstant('{app}\bin'))
    else
      RemoveDirFromPath(ExpandConstant('{app}\bin'));
    if not WizardIsTaskSelected('associatelx') then
      RemoveLxFileAssociation;
    ConfigureInstallLanguage;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
  begin
    RemoveDirFromPath(ExpandConstant('{app}\bin'));
    CleanupWizardInstallLanguage;
  end;
end;