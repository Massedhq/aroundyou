# Around You — Windows setup. Run from the project folder:  .\setup.ps1
$ErrorActionPreference = "Stop"
Write-Host "== Around You setup ==" -ForegroundColor Green

# 1. Node 22+
try { $nodeVersion = (node -v) } catch { $nodeVersion = $null }
if (-not $nodeVersion) { Write-Host "Node.js is not installed. Install Node 22 LTS from https://nodejs.org then re-run .\setup.ps1" -ForegroundColor Red; exit 1 }
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt 22) { Write-Host "Node $nodeVersion found; Node 22+ is required." -ForegroundColor Red; exit 1 }
Write-Host "Node $nodeVersion OK"

# 2. pnpm via corepack
corepack enable
corepack prepare pnpm@9.15.4 --activate
Write-Host "pnpm $(pnpm -v) OK"

# 3. Dependencies
pnpm install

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
pnpm test
Write-Host ""
Write-Host "Setup complete." -ForegroundColor Green
Write-Host "Next: put your Neon DATABASE_URL in .env, then run:  pnpm db:migrate ; pnpm db:seed ; pnpm dev:web"
Write-Host "Open in VS Code:  code ."
