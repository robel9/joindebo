# Create an admin on the live database (Render), from this computer. Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File deploy\create-live-admin.ps1
# It asks for Render's External Database URL (joindebo-db -> Connect), the admin's email and name.
# The URL is typed hidden and never saved; the temporary password is shown once, here only.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$secure = Read-Host 'Paste the External Database URL from Render (hidden)' -AsSecureString
$url = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if ($url -notmatch '^postgres(ql)?://') { Write-Host 'That does not look like a database URL.'; exit 1 }
if ($url -notmatch 'sslmode=') { $url += $(if ($url.Contains('?')) { '&' } else { '?' }) + 'sslmode=require' }

$email = Read-Host 'Admin email'
$name  = Read-Host 'Admin full name'
$role  = Read-Host 'Role: owner, finance or support (Enter = owner)'
if (-not $role) { $role = 'owner' }

Write-Host 'Building...'
npm run build -w @temelash/codes -w @temelash/db -w @temelash/i18n -w @temelash/ethiopian-calendar --silent | Out-Null
npm run build -w @temelash/api --silent | Out-Null

$env:DATABASE_URL = $url
try { node apps/api/dist/admin/create-admin.js $email $name $role }
finally { Remove-Item Env:DATABASE_URL }
Write-Host ''
Write-Host 'Sign in at https://customer-five-khaki.vercel.app/administrator with that email and temporary password.'
Write-Host 'It then asks you to set a new password and connect an authenticator app (Google Authenticator or similar).'
