param([Parameter(Mandatory=$true)][string]$BuildDirectory)
$ErrorActionPreference='Stop'
$compiler="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
function Invoke-SupportCompiler {
 & $compiler /nologo /codepage:65001 /platform:x64 /optimize+ @args
 if($LASTEXITCODE){throw 'Compilation failed'}
}
function Test-SupportBinary($path){
 $test=Start-Process -FilePath $path -ArgumentList '--check' -WindowStyle Hidden -Wait -PassThru
 if($test.ExitCode){throw "Check failed for $path"}
}
$dest=Join-Path $PSScriptRoot '..\..\public\online-support'
$pkg='HamNafasSupport-1.0.0.exe'
New-Item -ItemType Directory -Force -Path $BuildDirectory | Out-Null
Push-Location $BuildDirectory
try{
 Invoke-SupportCompiler /out:Interop.exe "$PSScriptRoot\Interop.cs"
 & .\Interop.exe
 if($LASTEXITCODE){throw 'Windows sharing library import failed'}
 Invoke-SupportCompiler /target:winexe /r:WindowsSharing.dll /r:System.Web.Extensions.dll /out:HamNafasSupport.exe "$PSScriptRoot\Agent.cs"
 Invoke-SupportCompiler /target:winexe /r:Microsoft.CSharp.dll /resource:HamNafasSupport.exe /resource:WindowsSharing.dll "/out:$pkg" "$PSScriptRoot\Setup.cs"
 Test-SupportBinary (Resolve-Path .\HamNafasSupport.exe).Path
 Test-SupportBinary (Resolve-Path $pkg).Path
 New-Item -ItemType Directory -Path $dest -Force | Out-Null
 Copy-Item -LiteralPath $pkg -Destination $dest
 Get-FileHash (Join-Path $dest $pkg)
}finally{Pop-Location}
