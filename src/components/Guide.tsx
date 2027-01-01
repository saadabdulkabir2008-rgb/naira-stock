import {AppShell} from "./layout/AppShell";
import {useSession} from "../lib/session";
import {Link} from "../lib/router";
import {routes} from "../lib/config";
import {useState} from "react";
import {Search,ArrowUpRight} from "lucide-react";

import {admin} from "./adminGuide";
const student=[
 [routes.register,"Apply for a place","Select your cohort and package, check the fee and send the application. Standard and Premium share the core curriculum."],
 [routes.payments,"Pay and track approval","Use the receiving account in Payments. Transfer the exact fee through your bank, then enter your bank reference and payer name. Refresh status after review. If a payment is pending, do not transfer twice."],
 [routes.curriculumApp,"Study and track progress","After approval, open a module and select a lesson. Notes, videos and downloads appear as instructors add them. Mark each finished lesson complete. An outline alone contains no recording."],
 [routes.classes,"Join a class","Select Join now when the host opens a session. Allow camera and microphone access, then turn each on when ready. Use Chat for messages and Questions to ask the host. Select Leave to exit."],
 [routes.assignments,"Submit an assignment","Read the instructions, check the deadline and send your response. Reopen the assignment for feedback and your score."],
 [routes.assessments,"Take a quiz","Start when ready. Choose an answer for each question and submit. Check the result against the pass mark."],
 [routes.discussions,"Talk to your class","Choose a channel, start a thread or reply. Use the report control to flag a problem."],
 [routes.mentorship,"Book Premium mentorship","Choose an available mentor and a date inside the published hours. Request the session at least two hours ahead. Use Room to join a confirmed booking."],
 [routes.classes+"?kind=trading","Join Premium trading sessions","Trading rooms are separate from regular classes. Open this schedule when a Premium trading session is announced."],
 ["/app/workspaces","Save an analysis","Select NGX or US, enter a symbol and record your reasoning. Edit a saved draft to update it."],
 [routes.portfolio,"Practise with a portfolio","Use published data and virtual cash for simulated orders. Record the reason for each decision. The simulator does not place real orders or move bank funds."],
 [routes.capstone,"Submit your capstone","Complete all six sections with at least 40 characters each. Save the draft, review it, then submit. Return here to read feedback and make requested changes."],
 [routes.certificates,"Find a certificate","After the academy checks eligibility and issues your certificate, its number and issue date appear here. Use Verify on the public site to check the number."],
 [routes.career,"Apply for an internship","Read the opportunity and eligibility details, submit a statement and check the application status here."],
 [routes.support,"Request help","Premium students can open a support request and continue the conversation here. For payment or access questions, use Contact on the public website."],
 [routes.profile,"Update your details","Check your name and time zone before classes. Save changes. Use the sign-out icon next to your name when leaving a shared device."]
];
export default function Guide(){
 const {isOps,isCeo}=useSession();
 const [term,setTerm]=useState("");
 const items=(isOps?admin:student).filter(([to,t,d])=>(to!=="/admin/settings"||isCeo)&&(t+" "+d).toLowerCase().includes(term.trim().toLowerCase()));
 return <AppShell area={isOps?"admin":"student"} title="Portal guide" description="Choose a task to open the matching page.">
 <div className="stack"><label className="guide-search"><Search size={19}/><input type="search" aria-label="Search the guide" placeholder="Search tasks" value={term} onChange={e=>setTerm(e.target.value)}/></label>
 <div className="grid grid--2">{items.map(([to,t,d])=><article className="guide-entry" key={to}><Link to={to}>{t}<ArrowUpRight size={18}/></Link><p>{d}</p></article>)}</div>
 {!items.length&&<p>No matching tasks. Try another search.</p>}</div></AppShell>
}