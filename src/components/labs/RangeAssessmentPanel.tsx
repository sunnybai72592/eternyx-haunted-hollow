import { supabase } from "@/integrations/supabase/client";
import { useAuthStore } from "@/store/authStore";
import { assessmentAvailability } from "@/lib/eternyxRangeAssessmentClient.mjs";
import { AssessmentPanelView, type AssessmentPanelProps } from "./AssessmentPanelView";

const transport={
 currentOwner:()=>{
   const auth=useAuthStore.getState();
   return auth.isAuthenticated?auth.user?.id??null:null;
 },
 async connect(ownerId:string,isCurrent:()=>boolean){
   const {data,error}=await supabase.auth.getSession();
   if(error||!isCurrent()||data.session?.user.id!==ownerId||!data.session.access_token)throw Error("Authentication unavailable");
   const jwt=data.session.access_token;
   return async(name:string,body:Record<string,unknown>)=>{
     if(!isCurrent())throw Error("Assessment context changed");
     const {data,error}=await supabase.functions.invoke(name,{body,headers:{Authorization:"Bearer "+jwt}});
     if(error||!isCurrent())throw Error("Assessment unavailable");
     return data;
   };

 }
};
export default function RangeAssessmentPanel(props:AssessmentPanelProps){
 // The production wrapper alone derives availability; no fixture flag,
 // public environment setting, or query parameter can bypass the source lock.
 const availability=assessmentAvailability(props.provider,props.session,props.clock);
 return <AssessmentPanelView key={props.ownerId+":"+props.session.id} {...props} availability={availability} transport={transport}/>;
}
