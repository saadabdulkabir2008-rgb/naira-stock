import {createServer} from "vite";
import {startLocalStack} from "./tools/local-stack/server.mjs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.TEMP+"/naira-qa/node_modules/playwright-core");
const site="http://localhost:5196",stack=await startLocalStack({websiteOrigin:site});
const vite=await createServer({server:{port:5196,strictPort:true,proxy:Object.fromEntries(["/rest","/auth","/functions","/r2"].map(k=>[k,{target:stack.base}]))}});
await vite.listen();
const b=await chromium.launch({channel:"chrome",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const pages=[];
try{
for(const key of ["ceo","ada"]){
 const a=stack.accounts.find(x=>x.email.startsWith(key+"@"));
 const p=await b.newPage();pages.push(p);p.setDefaultTimeout(25000);
 p.on("pageerror",e=>console.log(e.message.slice(0,100)));
 await p.goto(site+"/login");await p.locator('input[type=email]').first().fill(a.email);await p.locator('input[type=password]').first().fill(a.password);await p.locator('form button[type=submit]').first().click();
 await p.waitForURL(site+(key==="ceo"?"/admin":"/app")+"**");console.log(p.url());
}
const [h,s]=pages;
await s.goto(site+"/app/classes");await s.waitForTimeout(900);await h.goto(site+"/instructor/sessions");
await h.locator(".task-help summary").click();
console.log("instructions",await h.locator(".task-help li").count());
if(!process.env.INSTANT)await h.getByText("Schedule for later",{exact:true}).click();
await h.getByLabel("Cohort",{exact:false}).first().selectOption({index:1});
if(!process.env.INSTANT)await h.locator("input[type=datetime-local]").fill(new Date(Date.now()+300000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16));
await h.getByLabel("Title",{exact:false}).first().fill("QA classroom");
if(process.env.INSTANT)await h.getByText("Go live now",{exact:true}).click();else {await h.getByText("Create session",{exact:true}).click();
await h.waitForTimeout(1400);
console.log("created", (await stack.sql("select count(*) from class_sessions where title='QA classroom'")).rows);
await h.locator("tr").filter({hasText:"QA classroom"}).getByText("Start class",{exact:true}).click();
}await h.waitForURL("**/instructor/classroom/*");console.log("host joined");
await s.bringToFront();await s.getByText("Join now",{exact:true}).first().click();
for(const p of pages){await p.getByText("Microphone off",{exact:true}).click();await p.waitForTimeout(700);await p.getByText("Camera off",{exact:true}).click()}
await h.getByLabel("Message",{exact:true}).fill("QA hello");await h.getByLabel("Message",{exact:true}).press("Enter");
await s.getByText("QA hello",{exact:true}).first().waitFor();console.log("chat received");
await s.getByText("Raise hand",{exact:true}).click()
await h.getByText(/Hand raised/).first().waitFor()
console.log('hand raised')
h.once('dialog',d=>d.accept())
await h.getByText("Remove message",{exact:true}).first().click()
await s.getByText("[removed by the host]",{exact:true}).first().waitFor()
console.log('moderated')
await h.waitForTimeout(3200);
console.log((await stack.sql("select event,count(*) from classroom_signals group by event")).rows);
for(const p of pages)console.log("video",await p.locator("video").evaluateAll(es=>es.map(e=>[e.muted,e.videoWidth,e.currentTime,e.srcObject?.getTracks().map(t=>t.kind+":"+t.muted)])));
for (const p of pages) {
 if(!await p.locator('video').evaluateAll(es=>es.some(e=>!e.muted&&e.videoWidth>0&&e.currentTime>0&&['audio','video'].every(k=>e.srcObject.getTracks().some(t=>t.kind===k&&!t.muted)))))throw Error('Remote media failed')
 await p.getByText(/^Questions/).first().click();
}
await s.getByLabel("Question",{exact:true}).fill("QA question?");await s.getByLabel("Question",{exact:true}).press("Enter");
await h.getByText("QA question?",{exact:true}).first().waitFor();console.log("question received");
await s.evaluate(()=>{window.checkTracks=[...document.querySelectorAll("video")].flatMap(v=>v.srcObject?.getTracks()||[])});h.on("dialog",d=>d.accept());if(process.env.INSTANT){await h.getByText("End session",{exact:true}).click();}else{await h.getByText("Leave",{exact:true}).first().click();
await h.getByText("End class",{exact:true}).first().click();}await s.getByText("This session has ended",{exact:true}).waitFor();console.log("student room closed",await s.locator('video').count(),await s.evaluate(()=>window.checkTracks.map(t=>t.readyState)));
console.log((await stack.sql("select status from class_sessions where title='QA classroom'")).rows)
}catch(e){console.log(e.message.slice(0,290));console.log((await pages[0].locator("main").innerText()).slice(0,900));process.exitCode=1}finally{await b.close();await vite.close();process.exit(process.exitCode||0)}
