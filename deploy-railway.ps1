<# 
.SYNOPSIS
    Deploy Meta CRM to Railway - Automated git push + deploy instructions
.DESCRIPTION
    Commits all changes, pushes to GitHub, and provides Railway deploy steps.
    Run from project root: C:\Users\JORGE\Documents\Default Project
#>

param(
    [string]$CommitMessage = "Deploy to Railway $(Get-Date -Format 'yyyy-MM-dd HH:mm')",
    [switch]$ForcePush
)

$ErrorActionPreference = "Stop"

Write-Host "🚀 Meta CRM - Railway Deploy Script" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan

# 1. Verify we're in the right directory
$projectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
if ((Get-Location).Path -ne $projectRoot) {
    Write-Host "📁 Changing to project root..." -ForegroundColor Yellow
    Set-Location $projectRoot
}

# 2. Check git status
Write-Host "`n📋 Checking git status..." -ForegroundColor Yellow
$status = git status --porcelain
if (-not $status) {
    Write-Host "✅ Working tree clean" -ForegroundColor Green
} else {
    Write-Host "📝 Changes detected:" -ForegroundColor Yellow
    git status --short
}

# 3. Ensure railway.toml exists
if (-not (Test-Path "railway.toml")) {
    Write-Host "⚠️ railway.toml not found! Creating..." -ForegroundColor Yellow
    @"
[build]
builder = "dockerfile"
dockerfilePath = "Dockerfile"

[[services]]
name = "backend"
source = "."
dockerfilePath = "Dockerfile"
[services.variables]
PORT = "5001"

[[services]]
name = "frontend"
source = "."
dockerfilePath = "Dockerfile.frontend"
[services.variables]
PORT = "5173"
"@ | Set-Content -Encoding utf8 railway.toml
    Write-Host "✅ railway.toml created" -ForegroundColor Green
}

# 4. Generate JWT_SECRET if not in env
Write-Host "`n🔐 Generating JWT_SECRET..." -ForegroundColor Yellow
$jwtSecret = node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
Write-Host "JWT_SECRET: $jwtSecret" -ForegroundColor Green
Write-Host "⚠️  COPY THIS: $jwtSecret" -ForegroundColor Red
Write-Host "   You'll need it for Railway Variables → JWT_SECRET" -ForegroundColor Yellow

# 5. Git add, commit, push
Write-Host "`n📦 Committing changes..." -ForegroundColor Yellow
git add -A
git commit -m $CommitMessage -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0) {
    Write-Host "ℹ️ Nothing new to commit" -ForegroundColor Yellow
}

Write-Host "`n🚀 Pushing to GitHub..." -ForegroundColor Yellow
if ($ForcePush) {
    git push --force
} else {
    git push
}

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n✅ Push successful!" -ForegroundColor Green
} else {
    Write-Host "`n❌ Push failed" -ForegroundColor Red
    exit 1
}

# 6. Railway deploy instructions
Write-Host "`n" + "="*60 -ForegroundColor Cyan
Write-Host "🎯 RAILWAY DEPLOY STEPS (manual - web UI)" -ForegroundColor Cyan
Write-Host "="*60 -ForegroundColor Cyan

Write-Host @"
1. Abre: https://railway.app
2. Si existe proyecto viejo: Settings → Danger Zone → Delete Project
3. New Project → Deploy from GitHub repo
   → Selecciona: D4NT3K-DJ/meta-crm → Deploy Now
4. Railway creará: frontend, backend, Postgres (lee railway.toml)
5. Espera a que los 3 servicios estén Active (2-3 min)

4. VARIABLES (Shared Variables → Add cada una):
"@ -ForegroundColor Yellow

$vars = @(
    @{Name="NODE_ENV"; Value="production"},
    @{Name="PORT"; Value="5001"},
    @{Name="CLIENT_URL"; Value="https://TU-URL-RAILWAY.up.railway.app  # Actualiza después"},
    @{Name="JWT_SECRET"; Value=$jwtSecret},
    @{Name="JWT_EXPIRES_IN"; Value="7d"},
    @{Name="BCRYPT_ROUNDS"; Value="12"},
    @{Name="META_ACCESS_TOKEN"; Value=""},
    @{Name="META_APP_ID"; Value=""},
    @{Name="META_APP_SECRET"; Value=""},
    @{Name="META_BUSINESS_ID"; Value=""},
    @{Name="WHATSAPP_ACCESS_TOKEN"; Value=""},
    @{Name="WHATSAPP_PHONE_NUMBER_ID"; Value=""},
    @{Name="WHATSAPP_WEBHOOK_VERIFY_TOKEN"; Value="un-token-secreto-para-webhook"},
    @{Name="WHATSAPP_WEBHOOK_SECRET"; Value=""},
    @{Name="INSTAGRAM_BUSINESS_ACCOUNT_ID"; Value=""},
    @{Name="INSTAGRAM_WEBHOOK_VERIFY_TOKEN"; Value=""},
    @{Name="WHATSAPP_MOCK"; Value="false"},
    @{Name="INSTAGRAM_MOCK"; Value="false"}
}

foreach ($v in $vars) {
    Write-Host "  $($v.Name) = $($v.Value)" -ForegroundColor White
}

Write-Host @"

5. Deploy → espera Active en frontend + backend
6. Copia URL del frontend (Settings → Domain)
6. Actualiza CLIENT_URL en Variables con la URL real → Save
7. Login: admin@crm.local / password123
"@ -ForegroundColor Yellow

Write-Host "`n✅ Script completado. JWT_SECRET guardado arriba ↑" -ForegroundColor Green
Write-Host "🔗 Repo: https://github.com/D4NT3K-DJ/meta-crm" -ForegroundColor Cyan
Write-Host "🔗 Railway: https://railway.app/project/`n" -ForegroundColor Cyan