// Supavisor session mode, IPv4 without paid add-ons; exact tenant username.
// The region cannot determine the cluster index; operator copies only the host.
export function educationDbEndpoint(projectRef,poolerHost=""){
 if(!/^[a-z0-9]{20}$/.test(projectRef))throw Error("invalid_project_ref");
 if(poolerHost){
  if(typeof poolerHost!=="string"||!/^aws-[0-9]+-[a-z]{2}(?:-[a-z0-9]+)+-[0-9]+\.pooler\.supabase\.com$/.test(poolerHost))
   throw Error("invalid_pooler_host");
  return {projectRef,host:poolerHost,user:"postgres."+projectRef};
 }
 return {projectRef,host:"db."+projectRef+".supabase.co",user:"postgres"};
}
// Never return raw libpq errors or connection details.
export function educationDbFailure(result){
 if(result?.error?.code==="ENOENT")return "psql_not_installed";
 if(result?.error?.code==="ETIMEDOUT")return "connection_timeout";
 const msg=String(result?.stderr||"");
 if(/password authentication failed|authentication failed|invalid password/i.test(msg))return "database_authentication_failed";
 if(/tenant or user not found|tenant\/user|tenant not found/i.test(msg))return "pooler_tenant_not_found";
 if(/network is unreachable|no route to host|could not translate host name|could not connect|connection timed out|connection refused|timeout expired/i.test(msg))return "database_network_unreachable";
 if(/certificate|SSL|TLS/i.test(msg))return "database_tls_failed";
 return "database_command_failed";
}
