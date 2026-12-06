<# 
.SYNOPSIS
    COMPLETE UNINSTALL: Docker Desktop + WSL2 + Ubuntu + all remnants
    Run as ADMINISTRATOR. Requires reboot.
#>

Write-Host "⚠️  DESINSTALACIÓN TOTAL: Docker + WSL2 + Ubuntu" -ForegroundColor Red
Write-Host "=================================================" -ForegroundColor Red
Write-Host "Esto borra TODO: imágenes, contenedores, volúmenes, bases de datos, Ubuntu." -ForegroundColor Yellow
Write-Host "Recuperarás ~10-15 GB. Requiere REINICIO." -ForegroundColor Yellow
Read-Host "Presiona ENTER para continuar o CTRL+C para cancelar"

# 1. Stop Docker Desktop
Write-Host "`n🛑 Deteniendo Docker Desktop..." -ForegroundColor Yellow
Stop-Process -Name "Docker Desktop", "Docker Desktop Backend", "com.docker.backend" -Force -ErrorAction SilentlyContinue
Start-Sleep 3

# 2. Unregister WSL distributions
Write-Host "`n🗑️  Desregistrando distribuciones WSL..." -ForegroundColor Yellow
wsl --list --verbose
wsl --unregister Ubuntu -ErrorAction SilentlyContinue
wsl --unregister docker-desktop -ErrorAction SilentlyContinue
wsl --unregister docker-desktop-data -ErrorAction SilentlyContinue
wsl --unregister docker-desktop-cli -ErrorAction SilentlyContinue

# 3. Uninstall Docker Desktop via winget
Write-Host "`n📦 Desinstalando Docker Desktop..." -ForegroundColor Yellow
winget uninstall Docker.DockerDesktop --silent --accept-source-agreements --accept-package-agreements

# 4. Disable WSL features (optional but recommended for full cleanup)
Write-Host "`n⚙️  Deshabilitando características WSL..." -ForegroundColor Yellow
dism.exe /online /disable-feature /featurename:Microsoft-Windows-Subsystem-Linux /norestart
dism.exe /online /disable-feature /featurename:VirtualMachinePlatform /norestart

# 5. Delete residual folders
Write-Host "`n🧹 Borrando carpetas residuales..." -ForegroundColor Yellow
$folders = @(
    "C:\Program Files\Docker",
    "C:\ProgramData\Docker",
    "C:\ProgramData\DockerDesktop",
    "C:\Users\$env:USERNAME\AppData\Roaming\Docker",
    "C:\Users\$env:USERNAME\AppData\Local\Docker",
    "C:\Users\$env:USERNAME\AppData\Local\Docker Desktop",
    "C:\Users\$env:USERNAME\AppData\Local\Packages\CanonicalGroupLimited.Ubuntu*",
    "C:\Users\$env:USERNAME\AppData\Local\Packages\DockerInc.DockerDesktop*",
    "C:\Users\$env:USERNAME\.docker",
    "C:\Users\$env:USERNAME\.wslconfig"
)

foreach ($folder in $folders) {
    if (Test-Path $folder) {
        Write-Host "  Borrando: $folder" -ForegroundColor Gray
        Remove-Item $folder -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# 6. Clean WSL cache
Write-Host "`n🧽 Limpiando cache WSL..." -ForegroundColor Yellow
wsl --shutdown
Remove-Item "C:\Users\$env:USERNAME\AppData\Local\Temp\wsl*" -Recurse -Force -ErrorAction SilentlyContinue

# 7. Optional: Disable Hyper-V if not needed
# dism.exe /online /disable-feature /featurename:Microsoft-Hyper-V /norestart

Write-Host "`n✅ DESINSTALACIÓN COMPLETA" -ForegroundColor Green
Write-Host "`n🔄 REINICIO REQUERIDO para liberar espacio en disco" -ForegroundColor Cyan
Write-Host "Ejecuta: Restart-Computer" -ForegroundColor Yellow

# Show space before reboot
$free = (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace
Write-Host "`nEspacio libre actual en C:: {0:N2} GB" -f ($free/1GB) -ForegroundColor Cyan