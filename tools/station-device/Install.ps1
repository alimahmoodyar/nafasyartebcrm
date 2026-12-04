param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-fA-F0-9]{40}$')]
    [string]$CertificateThumbprint
)
$ErrorActionPreference = 'Stop'
$directory = Join-Path $env:LOCALAPPDATA 'Nafasyar/StationDevice'
$framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$executable = Join-Path $directory 'StationDevice.exe'
& $compiler /nologo /target:exe "/out:$executable" "/reference:$(Join-Path $framework 'System.Web.Extensions.dll')" (Join-Path $PSScriptRoot 'StationDevice.cs')
if ($LASTEXITCODE -ne 0) { throw 'Station device host could not be compiled.' }
$fingerprint = & $executable --inspect $CertificateThumbprint
if ($LASTEXITCODE -ne 0 -or $fingerprint -notmatch '^[a-f0-9]{64}$') { throw 'The certificate does not have a usable TPM key.' }
Set-Content -LiteralPath (Join-Path $directory 'certificate.txt') -Value $CertificateThumbprint -Encoding ascii
$manifestFile = Join-Path $directory 'native-host.json'
$manifest = @{
    name = 'com.nafasyar.attendance'
    description = 'Hamnafas attendance station TPM'
    path = $executable
    type = 'stdio'
    allowed_origins = @('chrome-extension://kloniieifgpiopchnggjglmcdkbggkde/')
}
[System.IO.File]::WriteAllText($manifestFile, ($manifest | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
foreach ($browser in @('Google\Chrome', 'Microsoft\Edge')) {
    $registryPath = "HKCU:\Software\$browser\NativeMessagingHosts\com.nafasyar.attendance"
    New-Item -Path $registryPath -Force | Out-Null
    Set-Item -Path $registryPath -Value $manifestFile
}
Write-Output "Station certificate SHA-256: $fingerprint"
