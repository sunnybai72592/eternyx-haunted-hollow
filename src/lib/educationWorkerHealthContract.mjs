const countFields=Object.freeze(["expired_due","ready","pending_review","cooling","quarantined","quarantined_total","requeue_receipts"]);
const keys=Object.freeze(["schema",...countFields,"empty_execution_gate"]);
export function parseEducationWorkerHealth(value) {
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==keys.length||
 keys.some(k=>!Object.hasOwn(value,k))||value.schema!==1||
 countFields.some(k=>!Number.isSafeInteger(value[k])||value[k]<0)||
 typeof value.empty_execution_gate!=="boolean"||
 value.quarantined>value.quarantined_total||
 value.empty_execution_gate!==(value.ready===0&&value.expired_due===0))
  throw Error("Invalid worker health response.");
 return Object.freeze(Object.fromEntries(keys.map(k=>[k,value[k]])));
}
export function requireEducationMonitorSession(state,owner,enabled,expectedToken) {
 const token=state.session?.access_token;
 if(!enabled||!owner||state.isLoading||!state.isAuthenticated||state.user?.id!==owner||state.session?.user.id!==owner||
 typeof token!=="string"||!token||(expectedToken!==undefined&&expectedToken!==token))throw Error("Worker monitoring session unavailable.");
 return token;
}
