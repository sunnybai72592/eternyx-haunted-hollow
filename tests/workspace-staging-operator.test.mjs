import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {safeWorkspaceRunnerFailure} from "../src/lib/workspaceRunnerDiagnostics.mjs";
test("runner diagnostics only print bounded known internal gate codes",()=>{
 assert.equal(safeWorkspaceRunnerFailure(Error("Workspace fixture blocked: auth-admin-create-failed")),"Workspace fixture blocked: auth-admin-create-failed");
 for(const e of [Error("token abc secret"),Error("Workspace fixture blocked: secret@example.com"),Error("Workspace suite blocked: sb_secret_example"),Error("Workspace suite blocked: 0123456789abcdef"),Error("Workspace suite blocked: a1234567890abcdef"),null])
  assert.equal(safeWorkspaceRunnerFailure(e),"unexpected-runner-failure");
});
test("Windows operator wrapper protects receipt and keeps privileged keys out of arguments",()=>{
 const s=readFileSync(new URL("../scripts/run-workspace-staging-acceptance.ps1",import.meta.url),"utf8");
 for(const marker of ["Read-Host $Prompt -AsSecureString","ZeroFreeBSTR","SetAccessRuleProtection($true,$false)","Assert-PrivateAcl $receipt $false","WORKSPACE_(FIXTURE|STAGING)_","--env-file=$receipt","mhodwvypfbxafamkrgsk","finally"])
  assert.ok(s.includes(marker),marker);
 assert.ok(!s.includes("wcncuarekaofmfurbtbh")&&!s.includes("Write-Host $secret")&&!s.includes("Write-Host $env:WORKSPACE_FIXTURE_ADMIN_KEY"));
});
