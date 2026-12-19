param([Parameter(Mandatory=$true)][string]$SdkFolder)
$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
$stage = Join-Path $env:TEMP ('hamnafas-print-build-'+[Guid]::NewGuid())
New-Item -ItemType Directory $stage | Out-Null
$core = Join-Path $SdkFolder 'lib/net462/Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $SdkFolder 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
Copy-Item -LiteralPath $core,$forms,(Join-Path $SdkFolder 'runtimes/win-x86/native/WebView2Loader.dll'),(Join-Path $SdkFolder 'LICENSE.txt'),(Join-Path $SdkFolder 'NOTICE.txt') -Destination $stage
& $compiler /nologo /platform:x86 /target:exe /codepage:65001 "/out:$stage/DocumentWorker.exe" "/r:$core" "/r:$forms" /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll (Join-Path $PSScriptRoot 'DocumentWorker.cs')
if ($LASTEXITCODE) { throw 'Document renderer build failed' }
$resources = Get-ChildItem -LiteralPath $stage -File | ForEach-Object { "/resource:$($_.FullName),$($_.Name)" }
& $compiler /nologo /target:winexe /codepage:65001 "/out:$stage/HamnafasPrintSetup.exe" /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Management.dll /r:System.Drawing.dll @resources (Join-Path $PSScriptRoot 'LabelPrinter.cs') (Join-Path $PSScriptRoot 'ZebraUsb.cs') (Join-Path $PSScriptRoot 'DeltaUsb.cs')
if ($LASTEXITCODE) { throw 'Bridge build failed' }
$test = Start-Process -FilePath (Join-Path $stage 'HamnafasPrintSetup.exe') -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
if ($test.ExitCode -ne 0) { throw 'Bridge self-test failed' }
Copy-Item -LiteralPath (Join-Path $stage 'HamnafasPrintSetup.exe') -Destination (Join-Path $PSScriptRoot '../../public/label-printer/HamnafasPrintSetup-1.2.3.exe') -Force
Write-Output $stage
