import {historySections,isHistory,publicURL,packageBenefits} from "../../lib/academyHistory";
import {useState, type FormEvent} from "react";
import {supabase,friendlyError} from "../../lib/supabase";
import {useData} from "../../lib/data";
import {Button,Card,Field,Select,Textarea,Input,Notice,Loading,useToast} from "../../components/ui";

const sections:Record<string,string[]> = {
  curriculum:["programmes","courses","modules","lessons"],
  history:["website_content"], cohorts:["cohorts"], packages:["packages"], website:["website_content"]
};
const fields:Record<string,string> = {
  programmes:"code title tagline description duration_weeks sessions_per_week delivery_mode admission_info requirements capstone_requirements is_active order_index is_published",
  courses:"programme_id title summary description order_index is_published",
  modules:"course_id title summary description order_index is_published",
  lessons:"module_id title lesson_kind summary body order_index duration_minutes is_premium_only is_published",
  cohorts:"programme_id name status start_date end_date capacity registration_deadline deadline_confirmed is_published",
  packages:"name tier_label original_price discount_percent benefits order_index is_available is_published",
  website_content:"kind title category summary body sort_order status"
};
const parents:Record<string,string>={programme_id:"programmes",course_id:"courses",module_id:"modules"};
const flags="is_active is_available is_published is_premium_only deadline_confirmed".split(" ");
const numeric="duration_weeks sessions_per_week order_index sort_order duration_minutes capacity original_price discount_percent".split(" ");
const long="description summary body admission_info requirements capstone_requirements".split(" ");
const label=(key:string)=>key.replace(/_id$/,"").replaceAll("_"," ");
type Row=Record<string,any>;

export function Catalogue({mode}:{mode:string}) {
  const tables=sections[mode];
  const [table,choose]=useState(tables[0]);
  return <div className="stack">
    {tables.length>1 && <Field label="Manage"><Select value={table} onChange={e=>choose(e.target.value)}>
      {tables.map(t=><option key={t}>{t}</option>)}
    </Select></Field>}
    <Editor archive={mode==="history"} key={table} table={table}/>
  </div>;
}

function Editor({table,archive}:{table:string;archive:boolean}) {
  const keys=(archive?"category title body summary sort_order status":fields[table]).split(" ");
  const parent=parents[keys[0]];
  const [id,select]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState("");
  const toast=useToast();
  const page=useData(async()=>{
    const result=await supabase.from(table).select("*").order(keys.includes("name")?"name":"title");
    if(result.error) throw result.error;
    const choices=parent?await supabase.from(parent).select("id,title").order("title"):null;
    if(choices?.error) throw choices.error;
    return {rows:(result.data as Row[]).filter(r=>table!=="website_content"||(r.kind==="about_note"&&isHistory(r.category))===archive),choices:choices?.data??[]};
  },[table]);
  if(page.error) return <Notice tone="danger">{page.error}</Notice>;
  if(!page.data) return <Loading label="Reading catalogue…"/>;
  const {rows,choices}=page.data;
  const row=rows.find(r=>r.id===id);
  const lists:Record<string,string[]>={
    status:table==="cohorts"?["recruiting","in_progress","completed","archived"]:["draft","published","archived"],
    lesson_kind:["video","reading","exercise","live"],
    kind:"curriculum_theme article faq instructor programme_detail admission requirement capstone_info about_note".split(" ")
  };
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    setBusy(true);fail("");
    try{
      const patch:Row=archive?{kind:"about_note"}:{};
      for(const key of keys){
        const value=String(data.get(key)??"").trim();
        if(key==="benefits") patch[key]=packageBenefits(value);
        else if(flags.includes(key)) patch[key]=data.has(key);
        else if(numeric.includes(key)) patch[key]=value?Number(value):null;
        else if(key==="registration_deadline") patch[key]=value?new Date(value+":00+01:00").toISOString():null;
        else if(key.endsWith("_date")) patch[key]=value||null;
        else patch[key]=value;
      }
      if(archive && patch.summary && !publicURL(patch.summary)) throw Error("Use an HTTPS link to the public file.");
      if(archive && patch.status==="published" && !data.has("approved")) throw Error("Confirm permission before publishing.");
      if(!archive && table==="website_content" && isHistory(patch.category)) throw Error("Manage this section under Cohort 1 & history.");
      if(patch.deadline_confirmed&&!patch.registration_deadline) throw Error("Enter the confirmed deadline first.");
      if(table==="website_content" && patch.status==="published" && row?.status!=="published") patch.published_at=new Date().toISOString();
      const db=supabase.from(table);
      const query=row?db.update(patch).eq("id",id).eq("updated_at",row.updated_at):db.insert(patch);
      const result=await query.select("id").single();
      if(result.error) throw result.error;
      select(result.data.id);page.reload();toast("Saved changes.");
    }catch(err){fail(friendlyError(err));}finally{setBusy(false);}
  }
  return <Card title={archive?"About page archive":table==="packages"?"Edit a package":label(table)}><div className="stack">
    <Field label={table==="packages"?"Package":"Record"}><Select disabled={busy||page.loading} value={id} onChange={e=>{select(e.target.value);fail("")}}>
      <option value="">{table==="packages"?"Choose a package":"Create new"}</option>
      {rows.map(r=><option key={r.id} value={r.id}>{r.title||r.name}{archive?" · "+r.status:""}{r.is_published===false?" (draft)":""}</option>)}
    </Select></Field>
    {error&&<Notice tone="danger">{error}</Notice>}
    {(row||(!id&&table!=="packages"))&&<form key={id+(row?.updated_at??"")} className="stack" onSubmit={save}>
      {keys.map(key=>{
        const value=row?.[key]??({duration_weeks:12,sessions_per_week:2,delivery_mode:"100% online",order_index:0,sort_order:0} as Row)[key]??"";
        if(flags.includes(key)) return <label key={key}><input type="checkbox" name={key} defaultChecked={row?.[key]??key==="is_active"}/> {label(key)}</label>;
        if(key==="benefits")return <Field key={key} label="Package benefits" hint="One line per benefit. This edits the public description. Access permissions stay unchanged."><Textarea name={key} required rows={7} defaultValue={value.join("\n")}/></Field>;
        if(archive&&key==="category")return <Field key={key} label="About page section"><Select name={key} defaultValue={value} required><option value="">Select section</option>{Object.entries(historySections).map(([code,title])=><option key={code} value={code}>{title}</option>)}</Select></Field>;
        if(archive&&key==="summary")return <Field key={key} label="Public file link (optional)" hint="Use an HTTPS link to a photo, recording or certificate approved for public viewing."><Input type="url" name={key} defaultValue={value}/></Field>;
        if(archive&&key==="body")return <Field key={key} label="Details" hint="Include dates, session topics, achievements or the public certificate number."><Textarea rows={5} name={key} defaultValue={value}/></Field>;
        const props={name:key,defaultValue:value};
        const deadline=key==="registration_deadline";
        return <Field key={key} label={key==="original_price"?"Price before discount (₦)":key==="discount_percent"?"Discount (%) · active promotions take priority":key==="title"&&archive?"Name or title":deadline?"Registration deadline (Lagos time)":label(key)}>
          {parents[key]?<Select {...props} required><option value="">Choose {label(key)}</option>{choices.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</Select>:
          lists[key]?<Select {...props}>{lists[key].map(v=><option key={v} value={v}>{label(v)}</option>)}</Select>:
          long.includes(key)?<Textarea {...props} rows={key==="body"?10:3}/>:
          deadline?<Input name={key} type="datetime-local" defaultValue={value?new Date(Date.parse(value)+3600000).toISOString().slice(0,16):""}/>:
          <Input {...props} min={["original_price","discount_percent"].includes(key)?0:undefined} max={key==="discount_percent"?99:undefined} type={numeric.includes(key)?"number":key.endsWith("_date")?"date":"text"} step={key==="original_price"?"0.01":undefined} required={["title","name","code","original_price","duration_weeks","sessions_per_week","order_index","sort_order"].includes(key)}/>}
        </Field>;
      })}
      {archive&&<label><input type="checkbox" name="approved"/> I have permission to publish this record and any linked file. Required for publication.</label>}
      <Button type="submit" disabled={busy||page.loading}>{row?"Save changes":"Create record"}</Button>
    </form>}
  </div></Card>;
}
