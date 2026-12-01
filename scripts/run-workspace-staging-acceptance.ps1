# Windows-only, operator-run staging setup. Never paste private keys into chat.
[CmdletBinding()]
param(
    [ValidateSet('Provision','Suite','DeveloperSnapshot')][string]$Mode = 'Provision',
    [string]$ReceiptPath
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:OS -ne 'Windows_NT') { throw 'This wrapper requires Windows.' }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$ref = 'mhodwvypfbxafamkrgsk'
$node = (Get-Command node -CommandType Application -ErrorAction Stop).Source
$major = & $node -p 'Number(process.versions.node.split(".")[0])'
if ($LASTEXITCODE -ne 0 -or [int]$major -lt 22) { throw 'Install Node.js 22 or later first.' }
if (-not (Test-Path -LiteralPath (Join-Path $repo 'node_modules/@supabase/supabase-js/package.json'))) {
    throw 'Install the repository dependencies first (npm ci).'
}
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$root = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'EternyxWorkspaceStaging'
function Assert-NotReparse([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw 'Receipt path cannot be a junction or symbolic link.'
    }
}
function Assert-PrivateAcl([string]$Path, [bool]$Protected) {
    Assert-NotReparse $Path
    $acl = Get-Acl -LiteralPath $Path
    if ($Protected -and -not $acl.AreAccessRulesProtected) { throw 'Receipt directory inherits external permissions.' }
    if ($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value) {
        throw 'Receipt ownership could not be verified.'
    }
    $rules = @($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    $allows = @($rules | Where-Object { $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow })
    if ($allows.Count -eq 0 -or @($allows | Where-Object { $_.IdentityReference.Value -ne $sid.Value }).Count -ne 0) {
        throw 'Receipt access is not restricted to this Windows account.'
    }
}
function New-PrivateDirectory([string]$Path) {
    if (Test-Path -LiteralPath $Path) { throw 'Refusing to reuse an existing receipt directory.' }
    [void][IO.Directory]::CreateDirectory($Path)
    Assert-NotReparse $Path
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true,$false)
    $inherit = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid,[System.Security.AccessControl.FileSystemRights]::FullControl,$inherit,[System.Security.AccessControl.PropagationFlags]::None,[System.Security.AccessControl.AccessControlType]::Allow)
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $Path -AclObject $acl
    Assert-PrivateAcl $Path $true
}
function Set-ProcessSecret([string]$Name,[string]$Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { [Environment]::SetEnvironmentVariable($Name,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr),'Process') }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
function Invoke-NodeChecked([string[]]$Arguments) {
    & $node @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Workspace runner stopped. Do not retry blindly. Inspect only the local receipt.' }
}
Write-Host "Eternyx Staging ONLY: $ref"
Write-Host 'Disposable fixtures only. No production, paid services or global infrastructure changes.'
if ((Read-Host "Type APPROVE to run $Mode in staging") -cne 'APPROVE') { throw 'Not approved.' }
# Environment variables override Node --env-file. Clear all inherited Workspace
# fixture inputs, restore them on exit, and never pass a secret as a CLI argument.
$saved = @{}
foreach ($entry in @(Get-ChildItem Env: | Where-Object { $_.Name -match '^WORKSPACE_(FIXTURE|STAGING)_' })) {
    $saved[$entry.Name] = $entry.Value
    [Environment]::SetEnvironmentVariable($entry.Name,$null,'Process')
}
Push-Location $repo
try {
    if ($Mode -eq 'Provision') {
        if (-not (Test-Path -LiteralPath $root)) { New-PrivateDirectory $root }
        Assert-PrivateAcl $root $true
        $dir = Join-Path $root ([Guid]::NewGuid().ToString('N'))
        New-PrivateDirectory $dir
        $receipt = Join-Path $dir 'workspace-fixtures.env'
        $env:WORKSPACE_FIXTURE_CONFIRM = 'PROVISION_FOUR_DISPOSABLE_WORKSPACE_STAGING_ACCOUNTS'
        $env:WORKSPACE_FIXTURE_PROJECT_REF = $ref
        $env:WORKSPACE_FIXTURE_OUTPUT = $receipt
        Write-Host 'Use only keys from the Eternyx Staging dashboard. Secret input is hidden.'
        Set-ProcessSecret 'WORKSPACE_FIXTURE_ADMIN_KEY' 'Staging secret/service-role key'
        Set-ProcessSecret 'WORKSPACE_FIXTURE_PUBLISHABLE_KEY' 'Staging publishable/anon key'
        Write-Host "Protected local receipt: $receipt"
        Invoke-NodeChecked @('scripts/workspace-staging-provision-fixtures.mjs','--config-check')
        Invoke-NodeChecked @('scripts/workspace-staging-provision-fixtures.mjs','--run')
        Assert-PrivateAcl $receipt $false
        Write-Host 'Provisioning finished. Keep the receipt private. Run Suite mode separately.'
    } else {
        if (-not $ReceiptPath) { $ReceiptPath = Read-Host 'Full local receipt path printed by Provision' }
        $receipt = [IO.Path]::GetFullPath($ReceiptPath)
        $dir = Split-Path -Parent $receipt
        if ((Split-Path -Leaf $receipt) -cne 'workspace-fixtures.env' -or
            (Split-Path -Parent $dir) -ine $root -or
            (Split-Path -Leaf $dir) -notmatch '^[0-9a-f]{32}$') { throw 'Use a receipt created by this wrapper.' }
        Assert-PrivateAcl $root $true
        Assert-PrivateAcl $dir $true
        Assert-PrivateAcl $receipt $false
        if ($Mode -eq 'DeveloperSnapshot') {
            $previousDeveloperConfirm = [Environment]::GetEnvironmentVariable('DEVELOPER_SNAPSHOT_CONFIRM','Process')
            try {
                $env:DEVELOPER_SNAPSHOT_CONFIRM = 'RUN_DISPOSABLE_DEVELOPER_SNAPSHOT_ACCEPTANCE'
                Invoke-NodeChecked @("--env-file=$receipt",'scripts/developer-snapshot-staging-acceptance.mjs','--config-check')
                Invoke-NodeChecked @("--env-file=$receipt",'scripts/developer-snapshot-staging-acceptance.mjs','--run')
            } finally { [Environment]::SetEnvironmentVariable('DEVELOPER_SNAPSHOT_CONFIRM',$previousDeveloperConfirm,'Process') }
            return
        }
        $env:WORKSPACE_FIXTURE_SUITE_CONFIRM = 'RUN_DISPOSABLE_WORKSPACE_STAGING_ACCEPTANCE'
        Invoke-NodeChecked @("--env-file=$receipt",'scripts/workspace-staging-acceptance-suite.mjs','--config-check')
        Invoke-NodeChecked @("--env-file=$receipt",'scripts/workspace-staging-acceptance-suite.mjs','--run')
        Write-Host 'Share only the sanitized runner output, never the receipt or credentials.'
    }
} finally {
    foreach ($entry in @(Get-ChildItem Env: | Where-Object { $_.Name -match '^WORKSPACE_(FIXTURE|STAGING)_' })) {
        [Environment]::SetEnvironmentVariable($entry.Name,$null,'Process')
    }
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name,$saved[$name],'Process') }
    Pop-Location
}
