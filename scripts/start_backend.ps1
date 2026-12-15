param(
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$venvDir = Join-Path $projectRoot '.venv'
$venvPython = Join-Path $venvDir 'Scripts\python.exe'
$requirements = Join-Path $backendDir 'requirements.txt'

if (-not (Test-Path -LiteralPath $venvPython)) {
    $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
    if (-not $pythonCommand) {
        throw '未找到 Python。请先安装 Python 3.11 或更高版本。'
    }
    Write-Host '首次运行：正在创建项目虚拟环境...'
    & $pythonCommand.Source -m venv $venvDir
    if ($LASTEXITCODE -ne 0) {
        throw '创建虚拟环境失败。'
    }
    Write-Host '首次运行：正在安装后端依赖...'
    & $venvPython -m pip install -r $requirements
    if ($LASTEXITCODE -ne 0) {
        throw '安装后端依赖失败，请检查网络后重试。'
    }
}

$dataDir = Join-Path $backendDir 'data'
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null

if (-not $env:LEDGER_DB_PATH) {
    $env:LEDGER_DB_PATH = Join-Path $dataDir 'ledger.db'
}
if (-not $env:LEDGER_JWT_SECRET) {
    $env:LEDGER_JWT_SECRET = 'local-demo-ledger-secret-change-in-production'
}

Write-Host "轻记账后端启动中"
Write-Host "  接口地址: http://127.0.0.1:$Port"
Write-Host "  接口文档: http://127.0.0.1:$Port/docs"
Write-Host "  数据库:   $env:LEDGER_DB_PATH"
Write-Host '按 Ctrl+C 停止服务。'

Push-Location $backendDir
try {
    & $venvPython -m uvicorn app.main:app --host 0.0.0.0 --port $Port
}
finally {
    Pop-Location
}

