# Around You — Windows setup. Run from the project folder:  .\setup.ps1
# No administrator rights needed.
$ErrorActionPreference = "Stop"
Write-Host "== Around You setup ==" -ForegroundColor Green

# 1. Node 22+
$nodeVersion = $null
try { $nodeVersion = (node -v) } catch { }
if (-not $nodeVersion) { Write-Host "Node.js is not installed. Install Node 22 LTS from https://nodejs.org then re-run .\setup.ps1" -ForegroundColor Red; exit 1 }
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt 22) { Write-Host "Node $nodeVersion found; Node 22+ is required." -ForegroundColor Red; exit 1 }
Write-Host "Node $nodeVersion OK"

# 2. pnpm — installed per-user (corepack enable needs admin when Node lives in Program Files)
function Test-Pnpm { return [bool](Get-Command pnpm -ErrorAction SilentlyContinue) }
$npmUserBin = Join-Path $env:APPDATA "npm"
if (Test-Path $npmUserBin) { if ($env:Path -notlike "*$npmUserBin*") { $env:Path = "$npmUserBin;$env:Path" } }

if (-not (Test-Pnpm)) {
  Write-Host "Installing pnpm 9 for your user account (no admin needed)..."
  $ErrorActionPreference = "Continue"
  & npm install -g pnpm@9.15.4 --no-fund --no-audit
  $ErrorActionPreference = "Stop"
  if (-not (Test-Path $npmUserBin)) { New-Item -ItemType Directory -Force -Path $npmUserBin | Out-Null }
  if ($env:Path -notlike "*$npmUserBin*") { $env:Path = "$npmUserBin;$env:Path" }
}
if (-not (Test-Pnpm)) {
  Write-Host "Using pnpm through npx for this session."
  function global:pnpm { & npx --yes pnpm@9.15.4 @args }
}
$pnpmVersion = (pnpm -v)
Write-Host "pnpm $pnpmVersion OK"

# 3. Dependencies
pnpm install
if ($LASTEXITCODE -ne 0) { Write-Host "pnpm install failed - see the messages above." -ForegroundColor Red; exit 1 }

# 4. Local .env (never overwrites an existing one)
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $b1 = New-Object byte[] 48; $rng.GetBytes($b1); $jwt = [Convert]::ToBase64String($b1)
  $b2 = New-Object byte[] 32; $rng.GetBytes($b2); $enc = [Convert]::ToBase64String($b2)
  (Get-Content ".env") -replace "AUTH_JWT_SECRET=.*", "AUTH_JWT_SECRET=$jwt" -replace "ENCRYPTION_KEY=REPLACE.*", "ENCRYPTION_KEY=$enc" | Set-Content ".env"
  Write-Host "Created .env with fresh local secrets. Add your Neon DATABASE_URL to it." -ForegroundColor Yellow
} else { Write-Host ".env already exists - left unchanged" }

# 5. Verify
pnpm typecheck
if ($LASTEXITCODE -ne 0) { Write-Host "Typecheck reported errors (see above)." -ForegroundColor Red; exit 1 }
pnpm test
if ($LASTEXITCODE -ne 0) { Write-Host "Some tests failed (see above)." -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "Setup complete." -ForegroundColor Green
Write-Host "Next: put your Neon DATABASE_URL in .env, then run:  pnpm db:migrate ; pnpm db:seed ; pnpm dev:web"
Write-Host "Open in VS Code:  code ."
