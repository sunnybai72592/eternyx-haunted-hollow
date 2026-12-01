import test from "node:test";
import assert from "node:assert/strict";
import {snapshotConfig,assertDenied,APPROVAL,REF} from "../scripts/developer-snapshot-staging-acceptance.mjs";
const env={DEVELOPER_SNAPSHOT_CONFIRM:APPROVAL,WORKSPACE_FIXTURE_COMPLETE:"true",WORKSPACE_STAGING_PROJECT_REF:REF,WORKSPACE_STAGING_URL:"https://"+REF+".supabase.co",WORKSPACE_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic",WORKSPACE_FIXTURE_CREATED_OWNER_ID:"11111111-1111-4111-8111-111111111111",WORKSPACE_FIXTURE_CREATED_OUTSIDER_ID:"22222222-2222-4222-8222-222222222222",WORKSPACE_STAGING_OWNER_EMAIL:"eternyx-workspace-0123456789abcdef-owner@example.com",WORKSPACE_STAGING_OUTSIDER_EMAIL:"eternyx-workspace-0123456789abcdef-outsider@example.com",WORKSPACE_STAGING_OWNER_PASSWORD:"synthetic-password",WORKSPACE_STAGING_OUTSIDER_PASSWORD:"synthetic-password",WORKSPACE_STAGING_PRIVATE_PROJECT_ID:"33333333-3333-4333-8333-333333333333"};
test("snapshot acceptance config pins staging, completed fixture and explicit approval",()=>{
 assert.equal(snapshotConfig(env).people.length,2);
 for(const patch of [{DEVELOPER_SNAPSHOT_CONFIRM:""},{WORKSPACE_FIXTURE_COMPLETE:"false"},{WORKSPACE_STAGING_PROJECT_REF:"other"},{WORKSPACE_STAGING_URL:"https://other.supabase.co"},{WORKSPACE_STAGING_PUBLISHABLE_KEY:"sb_secret_x"},{WORKSPACE_STAGING_OWNER_EMAIL:"customer@example.com"},{WORKSPACE_FIXTURE_CREATED_OUTSIDER_ID:env.WORKSPACE_FIXTURE_CREATED_OWNER_ID}])assert.throws(()=>snapshotConfig({...env,...patch}));
});
test("denial accepts only empty successful result or actual privilege refusal",()=>{
 assert.doesNotThrow(()=>assertDenied({data:[],error:null,status:200},"denial"));
 assert.doesNotThrow(()=>assertDenied({data:null,error:{code:"42501"},status:403},"denial"));
 for(const result of [{data:[{id:"visible"}],error:null},{data:null,error:{code:"PGRST301"},status:401},{data:null,error:{code:"network"},status:0},{data:null,error:null}])assert.throws(()=>assertDenied(result,"denial"));
});
