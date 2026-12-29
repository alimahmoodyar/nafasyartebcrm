param([Parameter(Mandatory=$true)][string]$Out,[switch]$WithSt,[string]$PanelRoot,[string]$Runtime)
$ErrorActionPreference='Stop'
$Out=[IO.Path]::GetFullPath($Out)
[IO.Directory]::CreateDirectory($Out)|Out-Null
$fx="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$compiler=Join-Path $fx 'csc.exe'
Push-Location $PSScriptRoot
try {
 $approved=Get-Content -Raw -Encoding utf8 -LiteralPath '..\..\lib\board-station-approved.json' | ConvertFrom-Json
 $hashes=foreach($item in $approved){
  if($item.sha256 -cnotmatch '^[a-f0-9]{64}$' -or !$item.board -or !$item.productId -or !$item.versionId -or !$item.deviceModel){throw 'Invalid reviewed release'}
  $item.sha256
 }
 $lab=Get-Content -Raw -Encoding utf8 -LiteralPath '..\..\lib\board-station-lab.json' | ConvertFrom-Json
 $trialHashes=foreach($item in $lab){
  if($item.protocol -cne 'HN-SWD-2' -or $item.sha256 -cnotmatch '^[a-f0-9]{64}$' -or !$item.board -or !$item.productId -or !$item.versionId -or !$item.deviceModel){throw 'Invalid trial image'}
  if(!$item.adminOnly){'lab:'+$item.sha256}
 }
 [IO.File]::WriteAllLines("$Out\reviewed.txt",[string[]](@($hashes)+@($trialHashes)))
 $argsBase=@("/resource:$Out\reviewed.txt,reviewed.txt",'/nologo','/codepage:65001','/platform:x64','/optimize+',"/lib:$fx\WPF",'/r:System.Security.dll,System.ServiceProcess.dll,PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll,System.Web.Extensions.dll,System.Management.dll','/resource:Window.xaml,Window.xaml','/resource:..\..\public\brand\hamnafas-192.png,logo.png','Station.cs','Agent.cs','StationDriver.cs','Link.cs','OxygenPort.cs','OxygenSession.cs','Oxygen83.cs','App.cs')
 $argsBase+='Oxygen213.cs'
 $serviceArgs=@($argsBase | Where-Object {$_ -ne 'App.cs' -and $_ -notmatch ',(Window\.xaml|logo\.png)$'})
 & $compiler /target:winexe /main:HamNafas.AgentService "/out:$Out\HamNafasStation.exe" @serviceArgs
 if($LASTEXITCODE){throw 'compile'}
 & $compiler /target:exe /define:STATION_TEST /main:HamNafas.Tests "/out:$Out\Tests.exe" @argsBase Tests.cs ..\..\tests\oxygen83-native.cs
 if($LASTEXITCODE){throw 'tests compile'}
 $extra=@()
 if($WithSt){
  # Full offline station: include ST tools, driver and notices, never board firmware.
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $root=Join-Path $env:ProgramFiles 'STMicroelectronics\STM32Cube\STM32CubeProgrammer'
  $driver=(Get-ChildItem "$env:WINDIR\System32\DriverStore\FileRepository" -Directory -Filter 'stlink_dbg_winusb.inf_amd64*'|Sort-Object LastWriteTime -Descending|Select-Object -First 1).FullName
  if(!$driver -or (Get-Content "$root\bin\version" -Raw).Trim() -ne '2.24.0'){throw 'Expected STM32CubeProgrammer 2.24.0 and ST-LINK debug driver'}
  foreach($source in @("$root\bin\STM32_Programmer_CLI.exe","$driver\STLinkDbgWinUSB_x64.cat")){
   $sig=Get-AuthenticodeSignature -LiteralPath $source
   if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '^CN=STMicroelectronics '){throw 'ST signature check failed'}
  }
  $zip="$Out\st-"+[Guid]::NewGuid().ToString('N')+'.zip'
  $archive=[IO.Compression.ZipFile]::Open($zip,'Create')
  try{
   foreach($file in Get-ChildItem -LiteralPath $root -File -Recurse){
    $name=$file.FullName.Substring($root.Length+1).Replace('\','/')
    if($name -match '^(bin/FlashLoader/|Data_Base/|LICENSE$|LICENSE.THIRDPARTY$|CubeBundle.json$|bin/[^/]+$)' -and $name -notmatch 'JLink'){
     [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$name)|Out-Null
    }
   }
   foreach($name in @('stlink_dbg_winusb.inf','STLinkDbgWinUSB_x64.cat','amd64/WdfCoInstaller01009.dll','amd64/WinUSBCoInstaller2.dll')){
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $driver $name),"driver/$name")|Out-Null
   }
  }finally{$archive.Dispose()}
  $extra=@("/resource:$zip,st.zip")
 }
 if($PanelRoot){
  & "$PSScriptRoot\pack213.ps1" -PanelRoot $PanelRoot -Runtime $Runtime -Out $Out
  $extra+="/resource:$Out\panel213.zip,panel213.zip"
 }
 & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /r:System.ServiceProcess.dll,System.Windows.Forms.dll,System.Management.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll "/resource:$Out\HamNafasStation.exe,station.exe" "/out:$Out\HamNafasStationSetup.exe" @extra Setup.cs StationDriver.cs
 if($LASTEXITCODE){throw 'installer compile'}
 if($WithSt){Remove-Item -LiteralPath $zip}
 Set-Location -LiteralPath $Out
 & .\Tests.exe
 if($LASTEXITCODE){throw 'tests'}
 $test=Start-Process -FilePath "$Out\HamNafasStationSetup.exe" -ArgumentList '--check' -WindowStyle Hidden -Wait -PassThru
 if($test.ExitCode){throw 'installer check'}
 Write-Output 'PASS install and reinstall, Persian paths, service package (sandbox)'
 Get-FileHash -LiteralPath "$Out\HamNafasStationSetup.exe" -Algorithm SHA256|Select-Object Hash
} finally {Pop-Location}
