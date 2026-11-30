import { INCIDENT_PLAYBOOKS, validateIncident, validateTimelineEntry } from './incidentResponseUtils.mjs';
import { createInvestigation } from './securityInvestigationUtils.mjs';
export const INCIDENT_HANDOFF_MAX_BYTES=256*1024;
const schema='eternyx.incident-draft.v1';
const bytes=value=>new TextEncoder().encode(value).length;
function investigationSummary(incident){
 const summary=[
  'Imported analyst draft; not independently verified.',
  'Scenario: '+INCIDENT_PLAYBOOKS[incident.type].label,
  'Reported response status: '+incident.status,
  'Reported affected services: '+(incident.affectedServices||'Not supplied'),
  incident.summary
 ].join('\n');
 if(summary.length>4000)throw Error('Investigation summary exceeds 4,000 characters including handoff context.');
 return summary;
}
export function exportIncidentDraft({incident,timeline,completedActions}){
 const briefing=validateIncident(incident);
 if(briefing.title==='New incident (draft)')throw Error('Enter a specific incident title.');
 if(!Array.isArray(timeline)||timeline.length>100)throw Error('Private investigations support up to 100 events; reduce the timeline before exporting.');
 if(!Array.isArray(completedActions)||completedActions.some(i=>!Number.isInteger(i)||i<0||i>=INCIDENT_PLAYBOOKS[briefing.type].actions.length))throw Error('Invalid checklist.');
 const result={schema,incident:briefing,timeline:timeline.map(entry=>{
  const row=validateTimelineEntry(entry);
  return {...row,timestamp:new Date(row.timestamp).toISOString()};
 }),completedActions:[...new Set(completedActions)].sort((a,b)=>a-b)};
 investigationSummary(briefing);
 const raw=JSON.stringify(result);
 if(bytes(raw)>INCIDENT_HANDOFF_MAX_BYTES)throw Error('Incident draft exceeds size limit.');
 return raw;
}
export function importIncidentDraft(raw,engagement,ownerId,target,makeId=()=>crypto.randomUUID()){
 if(typeof raw!=='string'||bytes(raw)>INCIDENT_HANDOFF_MAX_BYTES)throw Error('Invalid or oversized incident draft.');
 let input;try{input=JSON.parse(raw);}catch{throw Error('Invalid incident JSON.');}
 if(!input||input.schema!==schema||typeof input!=='object'||Array.isArray(input))throw Error('Unsupported incident draft.');
 // Validate again, ignore all extra fields (including supplied IDs or evidence).
 const data=JSON.parse(exportIncidentDraft(input));
 const incident=data.incident;
 const summary=investigationSummary(incident);
 const completed=new Set(data.completedActions);
 const snapshot=createInvestigation({
  target,title:incident.title,summary,investigator:incident.commander,priority:incident.severity,
  status:'open',closureNote:'',evidenceIds:[],createdAt:'',
  timeline:data.timeline.map(row=>({id:makeId(),type:'observation',occurredAt:row.timestamp,description:row.action,actor:row.owner})),
  actions:INCIDENT_PLAYBOOKS[incident.type].actions.map((title,i)=>({id:makeId(),title:completed.has(i)?'Review reported completion: '+title:title,owner:'',dueDate:'',status:'open'}))
 },engagement,ownerId,[]);
 const {title,investigator,priority,status,closureNote,createdAt,timeline,actions,evidenceIds}=snapshot;
 return {title,summary:snapshot.summary,investigator,priority,status,closureNote,createdAt,timeline,actions,evidenceIds};
}
