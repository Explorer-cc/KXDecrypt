# 生成单文件自解包 exe：stub + dist 压缩包 + 尾部索引
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$stub = Join-Path $PSScriptRoot 'src\Boot.exe'
$out = Join-Path $root 'dist\KXDecrypt-standalone.exe'
$zip = Join-Path $env:TEMP ('kxd_' + [guid]::NewGuid().ToString('N') + '.zip')

& $csc /nologo /win32icon:"$PSScriptRoot\src\app.ico" /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /optimize+ /target:winexe /main:Boot /out:$stub `
    "$PSScriptRoot\src\Launcher.cs" "$PSScriptRoot\src\Ui.cs" "$PSScriptRoot\src\AssemblyInfo.cs" "$PSScriptRoot\src\Boot.cs"
if ($LASTEXITCODE) { throw 'stub 编译失败' }

$dist = Join-Path $root 'dist'
$backup = Join-Path $env:TEMP ('kxd_old_' + [guid]::NewGuid().ToString('N') + '.exe')
if (Test-Path $out) { Move-Item $out $backup -Force }
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($dist, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
} finally {
    if (Test-Path $backup) { Remove-Item $backup -Force }
}

$stubLen = (Get-Item $stub).Length
$zipLen = (Get-Item $zip).Length
Copy-Item $stub $out -Force
$fs = [IO.File]::Open($out, 'Append')
$in = [IO.File]::OpenRead($zip)
$in.CopyTo($fs)
$in.Dispose()
$tail = [Text.Encoding]::ASCII.GetBytes('KXDZIP1' + [char]0)
$fs.Write([BitConverter]::GetBytes([int64]$stubLen), 0, 8)
$fs.Write([BitConverter]::GetBytes([int64]$zipLen), 0, 8)
$fs.Write($tail, 0, 8)
$fs.Dispose()
Remove-Item $zip -Force
$sha = [Security.Cryptography.SHA256]::Create()
$st = [IO.File]::OpenRead($out)
$h = ([BitConverter]::ToString($sha.ComputeHash($st)) -replace '-', '').ToLower()
$st.Dispose()
"built $out"
"size  {0:N0}" -f (Get-Item $out).Length
"sha256 $h"
