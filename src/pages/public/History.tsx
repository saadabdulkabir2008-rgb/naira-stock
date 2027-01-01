import {useState} from "react";
import {historySections,publicURL} from "../../lib/academyHistory";
import type {WebsiteContent} from "../../lib/types";
import {Link} from "../../lib/router";
import {routes} from "../../lib/config";
import {Input} from "../../components/ui";
import "./history.css";

export function History({items}:{items:WebsiteContent[]}){
  const [search,setSearch]=useState("");
  const groups=Object.entries(historySections).map(([category,label])=>({
    category,label, entries:items.filter(x=>x.category===category).sort((a,b)=>a.sort_order-b.sort_order||a.title.localeCompare(b.title))
  })).filter(g=>g.entries.length);
  const hasCohort=groups.some(g=>g.category.startsWith("cohort1:"));
  return <section className="section history" id="cohort-1">
    <div className="container">
      <div className="history-intro">
        <div><span className="eyebrow">Academy history</span>
          <h2 className="section__title">Cohort 1</h2>
          <p>Our first Stock Market &amp; Investment Bootcamp preceded the current Cohort 2 programme.</p>
        </div>
        <Link className="btn btn--gold" to={routes.verify}>Verify a certificate</Link>
      </div>
      {!hasCohort&&<p className="history-pending">The academy has yet to publish the first cohort’s speakers, session highlights, participant list and certificates.</p>}
      {groups.length>0&&<div className="history-filter">
        <Input type="search" aria-label="Search academy history" placeholder="Search by name, event or certificate number" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>}
      {groups.map(({category,label,entries})=>{
        const visible=entries.filter(item=>(label+" "+item.title+" "+item.body).toLowerCase().includes(search.trim().toLowerCase()));
        if(!visible.length)return null;
        return <section key={category} className="history-group">
          <h3>{label} <small>{visible.length}</small></h3>
          <div className="history-list">{visible.map(item=>{
            const url=publicURL(item.summary);
            const photo=url&&/\.(jpe?g|png|webp|avif)$/i.test(new URL(url).pathname);
            return <article key={item.id}>
              {photo&&<img src={url} loading="lazy" alt={item.title} referrerPolicy="no-referrer"/>}
              <h4>{item.title}</h4>
              {item.body&&<p>{item.body}</p>}
              {url&&<a href={url} target="_blank" rel="noopener noreferrer">{category==="cohort1:certificate"?"View certificate":photo?"Open photo":"View record"} ↗</a>}
            </article>;
          })}</div>
        </section>;
      })}
      {search.trim()&&!groups.some(g=>g.entries.some(i=>(g.label+" "+i.title+" "+i.body).toLowerCase().includes(search.trim().toLowerCase())))&&<p role="status">No published records match your search.</p>}
    </div>
  </section>;
}
