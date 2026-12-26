$ErrorActionPreference = 'Stop'
$cfgPath = Join-Path $env:LOCALAPPDATA 'AIRecipeCraft/deepseek.dpapi'
$previousKey = $env:DEEPSEEK_API_KEY
try {
    if (-not $previousKey -and (Test-Path -LiteralPath $cfgPath)) {
        $secret = ConvertTo-SecureString ([IO.File]::ReadAllText($cfgPath))
        $env:DEEPSEEK_API_KEY = [Net.NetworkCredential]::new('', $secret).Password
        $secret.Dispose()
    }
    go -C $PSScriptRoot run . @args
} finally {
    $env:DEEPSEEK_API_KEY = $previousKey
}
