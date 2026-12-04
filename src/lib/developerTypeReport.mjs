export function exportProjectTypeReport(report){
 return JSON.stringify({schema:"eternyx-local-typecheck-v1",scope:"Strict local TypeScript semantic diagnostics; not execution or security evidence",filesChecked:report.filesChecked,truncated:report.truncated,issues:report.issues.map(({file,line,column,code})=>({file,line,column,code})),productionVerified:false},null,2);
}
