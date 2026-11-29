# Run in a trusted local checkout of reviewed main, using Node.js 22+.
# No password or JWT is passed as a command-line argument or saved to disk.
$ErrorActionPreference = "Stop"
$node = Get-Command node -ErrorAction Stop
if ([int]((& $node.Source --version).TrimStart('v').Split('.')[0]) -lt 22) { throw "Node.js 22 or later required" }
$entry = Join-Path $PSScriptRoot "labs-assessment-fresh-auth.mjs"
if (!(Test-Path -LiteralPath $entry)) { throw "Reviewed runner missing" }
Write-Host "Eternyx Staging ONLY: mhodwvypfbxafamkrgsk"
Write-Host "Signs in to two existing dedicated accounts owning stopped lab sessions."
Write-Host "Creates two ordinary Auth sessions, performs read-only checks. No lab launches or grading."
if ((Read-Host "Type APPROVE to authorize the two staging sign-ins and read-only checks") -cne "APPROVE") { throw "Not approved" }
$values = @{
 ETERNYX_LABS_STAGING_REF = "mhodwvypfbxafamkrgsk"
 ETERNYX_LABS_PRODUCTION_REF = "wcncuarekaofmfurbtbh"
 ETERNYX_LABS_ASSESSMENT_FRESH_CONSENT = "I_APPROVE_TWO_EXISTING_LABS_SIGNINS_AND_DORMANT_READS"
}
function Read-PrivatePassword([string]$Prompt) {
 $secure = Read-Host $Prompt -AsSecureString
 $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
}
$previous = @{}
try {
 $values.ETERNYX_LABS_STAGING_PUBLIC_KEY = Read-Host "Staging publishable key (sb_publishable_...)"
 if (!$values.ETERNYX_LABS_STAGING_PUBLIC_KEY.StartsWith("sb_publishable_")) { throw "Only a staging publishable key is accepted" }
 $values.ETERNYX_LABS_TEST_EMAIL_A = Read-Host "Existing LABS staging session owner A email"
 $values.ETERNYX_LABS_TEST_PASSWORD_A = Read-PrivatePassword "Owner A password"
 $values.ETERNYX_LABS_TEST_EMAIL_B = Read-Host "Existing LABS staging session owner B email"
 $values.ETERNYX_LABS_TEST_PASSWORD_B = Read-PrivatePassword "Owner B password"
 foreach ($name in $values.Keys) {
  $previous[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
  [Environment]::SetEnvironmentVariable($name, $values[$name], "Process")
 }
 & $node.Source $entry "--check-config"
 if ($LASTEXITCODE -ne 0) { throw "Staging configuration rejected before network requests" }
 & $node.Source $entry "--run"
 if ($LASTEXITCODE -ne 0) { throw "Staging acceptance blocked; inspect only the sanitized failure code" }
} finally {
 foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], "Process") }
 $values.Clear()
 $previous.Clear()
}
