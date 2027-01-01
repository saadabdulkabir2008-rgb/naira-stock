import {supabase} from "../lib/supabase";
import {useData} from "../lib/data";
import {Notice,Button} from "./ui";
import type {ReactNode} from "react";
export default function Eligibility({student,cohort,children}:{student:string;cohort:string;children?:ReactNode}){
 const status=useData(async()=>{
 const {data,error}=await supabase.rpc("certificate_eligibility",{p_student_id:student,p_cohort_id:cohort});
 if(error)throw error;
 return data as {eligible:boolean;reasons:string[];attendance_percent:number;graduation_score:number|null}
 },[student,cohort]);
 if(status.error)return <Notice tone="danger">Could not check eligibility. <Button size="sm" onClick={status.reload}>Retry</Button></Notice>;
 if(!status.data)return <p>Checking certificate requirements…</p>;
 const result=status.data;
 return <div className="stack" style={{width:"100%"}}><Notice tone={result.eligible?"info":"warning"} title={result.eligible?"Eligible for a certificate":"Requirements still to meet"}>
 {result.eligible?<p>The academy can now issue the certificate.</p>:<ul style={{paddingLeft:18}}>{result.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
 </Notice>{result.eligible&&children}</div>
}