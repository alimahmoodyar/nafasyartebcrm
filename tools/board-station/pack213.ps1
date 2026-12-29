param([string]$PanelRoot,[string]$Runtime,[string]$Out)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$panel=Join-Path $PanelRoot 'Panel-2.13.0'
if(!$Runtime -or !(Test-Path -LiteralPath "$Runtime/python314.zip")){throw 'Supply the isolated OxygenBench Python 3.14/Tk Runtime directory'}
$package=[IO.Compression.ZipFile]::Open("$Out\panel213.zip",[IO.Compression.ZipArchiveMode]::Create)
try{
 function Add-PanelEntry([string]$file,[string]$name){
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($package,$file,$name)|Out-Null
 }
 $launcher=Join-Path $PSScriptRoot 'bridge.pyw'
 $manifest=Get-Content -LiteralPath $launcher -Raw -Encoding UTF8
 foreach($name in @('cycle.py','desk.py','probe.py','station.py','Panel.pyw')){
  $path=Join-Path $panel $name
  $sha=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
  if(!$manifest.Contains("'$name': '$sha'")){throw "Not the approved Panel 2.13.0 file: $name"}
  Add-PanelEntry $path "Panel-2.13.0/$name"
 }
 Add-PanelEntry $launcher 'bridge.pyw'
 foreach($n in 1..16){
  $clip="voice-fa/"+$n.ToString('00')+".wav"
  Add-PanelEntry (Join-Path $PSScriptRoot $clip) $clip
 }
 foreach($name in @('pythonw.exe','python314.dll','python3.dll','python314.zip','vcruntime140.dll','vcruntime140_1.dll','LICENSE.txt')){
  Add-PanelEntry (Join-Path $Runtime $name) "Runtime/$name"
 }
 foreach($file in Get-ChildItem -LiteralPath "$Runtime/DLLs" -File){
  if($file.Extension -in '.dll','.pyd'){Add-PanelEntry $file.FullName ("Runtime/DLLs/"+$file.Name)}
 }
 $writer=[IO.StreamWriter]::new($package.CreateEntry('Runtime/python314._pth').Open(),[Text.Encoding]::ASCII)
 try{$writer.WriteLine("python314.zip");$writer.WriteLine("DLLs")}finally{$writer.Dispose()}
}finally{$package.Dispose()}
