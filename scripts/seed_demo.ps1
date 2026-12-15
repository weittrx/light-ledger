$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$venvPython = Join-Path $projectRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $venvPython)) {
    throw '请先运行 scripts\start_backend.bat 完成环境初始化，再写入演示数据。'
}

& $venvPython (Join-Path $PSScriptRoot 'seed_demo.py')
if ($LASTEXITCODE -ne 0) {
    throw '写入演示数据失败。'
}

