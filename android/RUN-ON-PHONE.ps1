# AURA Mobile — USB Live Deployment & Reverse Proxy Launcher
$ErrorActionPreference = 'Continue'

Write-Host '========================================================' -ForegroundColor Cyan
Write-Host '   AURA Mobile — Live USB Phone Deployment' -ForegroundColor Cyan
Write-Host '========================================================' -ForegroundColor Cyan

# 1. Locate adb.exe
$adbPath = $env:LOCALAPPDATA + '\Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $adbPath)) {
    $found = Get-Command adb -ErrorAction SilentlyContinue
    if ($found) {
        $adbPath = $found.Source
    } else {
        Write-Host '[-] Error: adb.exe not found in Android SDK platform-tools.' -ForegroundColor Red
        exit 1
    }
}

Write-Host ('Using ADB: ' + $adbPath) -ForegroundColor DarkGray

function Get-ConnectedDevices {
    $raw = & $adbPath devices | Select-Object -Skip 1
    $list = @()
    foreach ($line in $raw) {
        $trimmed = $line.Trim()
        if ($trimmed -match '^([^\s]+)\s+(device|unauthorized|offline)') {
            $list += [PSCustomObject]@{
                Serial = $matches[1]
                State = $matches[2]
                IsEmulator = ($matches[1] -like 'emulator-*')
            }
        }
    }
    return $list
}

Write-Host 'Checking for connected Android phone over USB...' -ForegroundColor Yellow
$allDevices = Get-ConnectedDevices
$physicalDevices = $allDevices | Where-Object { -not $_.IsEmulator }

if (-not $physicalDevices) {
    Write-Host ''
    Write-Host 'No physical Android phone detected over USB yet.' -ForegroundColor Yellow
    Write-Host 'Quick setup instructions:' -ForegroundColor White
    Write-Host '1. Connect your Android phone to this PC with a USB cable.' -ForegroundColor Cyan
    Write-Host '2. On your phone: Settings -> About Phone -> tap Build Number 7 times.' -ForegroundColor Cyan
    Write-Host '3. Go to Developer Options -> enable USB Debugging.' -ForegroundColor Cyan
    Write-Host '4. When prompted on phone screen, tap Allow USB debugging (Check Always allow).' -ForegroundColor Cyan
    Write-Host ''
    Write-Host 'Listening for USB phone connection... (Plug in your USB cable now)' -ForegroundColor DarkGray

    while (-not $physicalDevices) {
        Start-Sleep -Seconds 2
        $allDevices = Get-ConnectedDevices
        $physicalDevices = $allDevices | Where-Object { -not $_.IsEmulator }
        if (-not $physicalDevices -and $allDevices) {
            $emuId = $allDevices[0].Serial
            Write-Host ('Waiting for physical phone (emulator detected: ' + $emuId + ')...') -ForegroundColor DarkGray
        }
    }
}

# Resolve target device: physical phone takes precedence
$target = $physicalDevices[0]
if (-not $target -and $allDevices) {
    $target = $allDevices[0]
}

# Check for unauthorized state
if ($target.State -eq 'unauthorized') {
    Write-Host ''
    $tId = $target.Serial
    Write-Host ('Phone detected (' + $tId + ') but unauthorized!') -ForegroundColor Red
    Write-Host 'PLEASE UNLOCK YOUR PHONE SCREEN AND TAP ALLOW' -ForegroundColor Yellow
    while ($target.State -eq 'unauthorized') {
        Start-Sleep -Seconds 2
        $allDevices = Get-ConnectedDevices
        $target = $allDevices | Where-Object { $_.Serial -eq $target.Serial }
        if (-not $target) { break }
    }
}

Write-Host ''
Write-Host 'Target Android Device Ready:' -ForegroundColor Green
$serial = $target.Serial
$state = $target.State
Write-Host ('Device ID : ' + $serial) -ForegroundColor Green
Write-Host ('State     : ' + $state) -ForegroundColor Green

# 3. Setup USB Reverse Port Forwarding
Write-Host 'Setting up high-speed USB reverse tunnel...' -ForegroundColor Cyan
& $adbPath -s $target.Serial reverse tcp:4000 tcp:4000
& $adbPath -s $target.Serial reverse tcp:3000 tcp:3000
& $adbPath -s $target.Serial reverse tcp:5173 tcp:5173
Write-Host 'USB Reverse Proxy active:' -ForegroundColor Green
Write-Host 'Phone -> localhost:4000 (AURA Backend and Embedded Services)' -ForegroundColor DarkGray
Write-Host 'Phone -> aura://auth/callback (Native Deep Link OAuth & Auth Callback)' -ForegroundColor DarkGray

# 4. Sync web assets & compile latest APK
Write-Host 'Building latest web assets and syncing with Capacitor...' -ForegroundColor Cyan
Set-Location $PSScriptRoot
cmd.exe /c 'npm run mobile:sync'

Write-Host 'Assembling fresh debug APK...' -ForegroundColor Cyan
Set-Location ($PSScriptRoot + '\android')
cmd.exe /c 'gradlew.bat assembleDebug --no-daemon'
Set-Location $PSScriptRoot

$apkPath = $PSScriptRoot + '\android\app\build\outputs\apk\debug\app-debug.apk'

Write-Host ('Installing updated AURA Mobile onto phone (' + $serial + ')...') -ForegroundColor Cyan
$installResult = & $adbPath -s $target.Serial install -r $apkPath
Write-Host ('' + $installResult) -ForegroundColor DarkGray

# 5. Launch AURA Mobile on phone screen
Write-Host 'Launching AURA on phone screen...' -ForegroundColor Cyan
& $adbPath -s $target.Serial shell am start -n com.aura.app/.MainActivity

Write-Host ''
Write-Host '========================================================' -ForegroundColor Green
Write-Host '   SUCCESS: AURA Mobile is now LIVE on your phone!' -ForegroundColor Green
Write-Host '========================================================' -ForegroundColor Green
Write-Host ('Device ID : ' + $serial) -ForegroundColor DarkGray
Write-Host 'Endpoint  : http://localhost:4000/api/v1 (via USB reverse tunnel)' -ForegroundColor DarkGray
Write-Host 'Audio     : Native SQLite and Embedded Background Service' -ForegroundColor DarkGray
