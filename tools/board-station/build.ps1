param([Parameter(Mandatory=$true)][string]$Out)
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
 [IO.File]::WriteAllLines("$Out\reviewed.txt",[string[]]@($hashes))
 $argsBase=@("/resource:$Out\reviewed.txt,reviewed.txt",'/nologo','/codepage:65001','/platform:x64','/optimize+',"/lib:$fx\WPF",'/r:PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll,System.Web.Extensions.dll','/resource:Window.xaml,Window.xaml','/resource:..\..\public\brand\hamnafas-192.png,logo.png','Station.cs','Link.cs','App.cs')
 & $compiler /target:winexe "/out:$Out\HamNafasStation.exe" @argsBase
 if($LASTEXITCODE){throw 'compile'}
 & $compiler /target:exe /define:STATION_TEST /main:HamNafas.Tests "/out:$Out\Tests.exe" @argsBase Tests.cs
 if($LASTEXITCODE){throw 'tests compile'}
 & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /r:System.Windows.Forms.dll "/resource:$Out\HamNafasStation.exe,station.exe" "/out:$Out\HamNafasStationSetup.exe" Setup.cs
 if($LASTEXITCODE){throw 'installer compile'}
 Set-Location -LiteralPath $Out
 & .\Tests.exe
 if($LASTEXITCODE){throw 'tests'}
 $test=Start-Process -FilePath "$Out\HamNafasStationSetup.exe" -ArgumentList '--check' -WindowStyle Hidden -Wait -PassThru
 if($test.ExitCode){throw 'installer check'}
 Write-Output 'PASS install and reinstall, Persian paths, shortcut readback, file association (sandbox)'
 Get-FileHash -LiteralPath "$Out\HamNafasStationSetup.exe" -Algorithm SHA256|Select-Object Hash
} finally {Pop-Location}
