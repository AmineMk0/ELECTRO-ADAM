param([int]$Port = 8000)

$ErrorActionPreference = 'Stop'
$backendDirectory = $PSScriptRoot
$uploadDirectory = Join-Path $backendDirectory 'storage/app/upload-tmp'
New-Item -ItemType Directory -Path $uploadDirectory -Force | Out-Null
$router = Join-Path $backendDirectory 'vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php'
Push-Location (Join-Path $backendDirectory 'public')
try {
    # Keep the existing PHP extensions and database settings. Override only local HTTP upload/error handling.
    & php -d "upload_tmp_dir=$uploadDirectory" -d display_errors=0 -S "127.0.0.1:$Port" $router
    if ($LASTEXITCODE -ne 0) { throw "PHP development server exited with code $LASTEXITCODE" }
} finally {
    Pop-Location
}
