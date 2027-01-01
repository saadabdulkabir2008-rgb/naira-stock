import { useState } from "react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateTime, money } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Grid, Input, Loading, Notice, Stat, Table, Textarea, useToast, type Column } from "../../components/ui";

export default function FinancePage({ mode }: { mode: string }) {
  const title = mode === "history" ? "Payment history" : mode === "summary" ? "Financial summary" : "Payments to verify";
  usePageTitle(title);
  const page = useData(async () => {
    const { data, error } = await supabase.from("payments").select("id,application_id,student_id,cohort_id,package_id,amount,currency,method,reference,payer_name,status,amount_received,verification_note,submitted_at,verified_at").order("submitted_at",{ascending:false});
    if (error) throw error;
    return data ?? [];
  }, [mode]);
  return <AppShell area="finance" title={title} description="Match the payer, reference and full amount against your bank statement.">{page.initialLoading?<Loading label="Loading finance records…"/>:null}{page.error?<Notice tone="danger">{page.error}</Notice>:null}{page.data && mode==="summary"?<Summary rows={page.data}/>:page.data?<PaymentTable rows={page.data} filter={mode==="history" ? "all":"pending"} reload={page.reload}/>:null}<ProfileMode mode={mode}/></AppShell>;
}

function Summary({ rows }: {rows:any[]}) {
  const verified=rows.filter((row)=>row.status==="verified");
  const pending=rows.filter((row)=>row.status==="pending_verification");
  const revenue=verified.reduce((sum,row)=>sum+Number(row.amount_received??row.amount),0);
  return <Grid columns={3}><Stat label="Verified revenue" value={money(revenue,"NGN")} /><Stat label="Verified payments" value={verified.length} /><Stat label="Awaiting verification" value={pending.length}/></Grid>;
}

function ProfileMode({mode}:{mode:string}) { if(mode!=="profile")return null; return <Card title="Finance account" flush><div className="card__body"><p className="muted small">Your access is limited to payment records and financial reporting.</p></div></Card>; }

function PaymentTable({rows,filter,reload}:{rows:any[];filter:"all"|"pending";reload:()=>void}) {
  const [failure,setFailure]=useState<string|null>(null); const toast=useToast();
  const visible=filter==="pending"?rows.filter((row)=>row.status==="pending_verification"):rows;
  const act=async(row:any,action:"verify"|"reject")=>{if(!window.confirm((action==="verify"?"Confirm receipt of ":"Reject ")+money(row.amount)+" from "+row.payer_name+" ("+row.reference+")?"))return;setFailure(null);try{const {error}=await supabase.rpc("verify_payment",{p_payment_id:row.id,p_action:action,p_note:action==="verify"?"Confirmed against the academy bank statement":"Could not be matched against the academy bank statement",p_amount_received:action==="verify"?row.amount:null});if(error)throw error;toast(action==="verify"?"Payment verified. The student is now enrolled.":"Payment rejected.");reload();}catch(cause){setFailure(friendlyError(cause));}};
  const columns:Column<any>[]=[
    {key:"reference",label:"Reference",render:(row)=><span className="mono">{row.reference}</span>},
    {key:"payer_name",label:"Paid from",render:(row)=>row.payer_name||"—"},
    {key:"amount",label:"Amount",align:"right",render:(row)=>money(row.amount,row.currency)},
    {key:"status",label:"Status",render:(row)=><Badge tone={row.status==="verified"?"green":row.status==="rejected"?"red":row.status==="pending_verification"?"blue":"neutral"}>{row.status.replace(/_/g," ")}</Badge>},
    {key:"submitted_at",label:"Submitted",secondary:true,render:(row)=>dateTime(row.submitted_at)},
    {key:"actions",label:"Decision",render:(row)=>row.status==="pending_verification"?<div className="cluster"><Button size="sm" onClick={()=>act(row,"verify")}>Verify</Button><Button variant="danger" size="sm" onClick={()=>act(row,"reject")}>Reject</Button></div>:row.verified_at?dateTime(row.verified_at):"—"},
  ];
  return <div className="stack">{failure?<Notice tone="danger">{failure}</Notice>:null}<Card flush><Table rows={visible} rowKey={(row)=>row.id} columns={columns} empty={<p className="muted">No payments in this view.</p>}/></Card></div>;
}
