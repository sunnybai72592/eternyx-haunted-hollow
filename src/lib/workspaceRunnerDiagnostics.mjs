// Only stable internal gate codes may be emitted. Raw SDK error objects,
 // passwords, tokens, receipt values and exception stacks never leave the process.
export function safeWorkspaceRunnerFailure(error){
 const m=typeof error?.message==="string"?/^(Workspace (?:fixture|suite|staging|storage|realtime|revocation|Phase 23) blocked): ([a-z][a-z0-9_-]{2,79})$/.exec(error.message):null;
 if(!m||/[a-f0-9]{16,}|sb_secret_|sb_publishable_/i.test(m[2]))return "unexpected-runner-failure";
 return m[1]+": "+m[2];
}
