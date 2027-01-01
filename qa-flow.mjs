import {createServer} from "vite";
import {startLocalStack} from "./tools/local-stack/server.mjs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.TEMP+"/naira-qa/node_modules/playwright-core");
const site="http://localhost:5194",stack=await startLocalStack({websiteOrigin:site});
const vite=await createServer({server:{port:5194,strictPort:true,proxy:Object.fromEntries(["/rest","/auth","/functions","/r2"].map(k=>[k,{target:stack.base}]))}});
await vite.listen();
const b=await chromium.launch({channel:"chrome",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const pages=[];
try{
const fs=createRequire(import.meta.url)('node:fs');
await stack.sql("delete from payments where reference='LOCAL-DEMO-0001'");
await stack.sql("update payment_settings set is_active=true");
const sql=fs.readFileSync('supabase/release/admin-payment-decisions.sql','utf8');await stack.sql(sql.split('alter policy')[0]);await stack.sql('alter policy'+sql.split('alter policy')[1]);

for(const key of ["ceo","chi"]){
 const a=stack.accounts.find(x=>x.email.startsWith(key+"@"));
 const p=await b.newPage();pages.push(p);p.setDefaultTimeout(45000);p.setDefaultNavigationTimeout(65000);await p.route("**/*",r=>r.request().url().startsWith(site)?r.continue():r.abort());
 p.on("pageerror",e=>console.log(e.message.slice(0,100)));
 await p.goto(site+"/login");await p.locator('input[type=email]').first().fill(a.email);await p.locator('input[type=password]').first().fill(a.password);await p.locator('form button[type=submit]').first().click();
 await p.waitForURL(site+(key==="ceo"?"/admin":"/app")+"**");console.log(p.url());
}
const [h,s]=pages;
for(const p of pages){
p.on('response',async r=>{if(r.status()>=400&&r.url().includes('/rest/'))console.log('ERROR',new URL(r.url()).pathname,(await r.text().catch(()=>'' )).slice(0,180))});
p.on('dialog',d=>d.accept());p.setDefaultTimeout(6000);
}
async function go(p,path){await p.goto(site+path,{waitUntil:'domcontentloaded'});await p.waitForTimeout(750)}
async function check(label,fn){try{await fn();console.log(label,'PASS')}catch(e){console.log(label,'FAIL',e.message.slice(0,450),(await s.locator('main').innerText()).slice(-230))}}
for(const [path,title] of [['grading','assignment'],['grading','quiz'],['discussions','discussion channel'],['guidance','guidance'],['mentorship','mentorship'],['market-data','market data'],['internships','internship']]){
 await check(title,async()=>{
 await go(h,(path==='market-data'||path==='internships'?'/admin/':'/instructor/')+path);
 if(title==='quiz')await h.getByText('Quizzes',{exact:true}).click();
 const form=h.locator('.activity-editor form').first();
 await form.locator('[name=title]').fill('QA '+title);
 if(title==='quiz'){await form.locator('[name=prompt0]').fill('Which number is largest?');for(let j=0;j<4;j++)await form.locator('[name="option0-'+j+'"]').fill(['10','20','4','7'][j]);await form.locator('[name=correct0]').selectOption("2")}else await form.locator('[name=body]').fill('QA details for testing the classroom activity');
 if(await form.locator('[name=cohort]').count())await form.locator('[name=cohort]').selectOption({label:'Cohort 2'});
 if(title==='guidance')await form.locator('[name=student]').selectOption({index:1});
 for(const [key,v] of Object.entries({start:'08:00',end:'09:00',price:'150',asof:'2026-05-01',symbol:'DEMO',organisation:'Example',company:'Fictional',source:'Test only'}))if(await form.locator('[name='+key+']').count())await form.locator('[name='+key+']').fill(v);
 await form.locator('button[type=submit]').click();await h.getByText('Saved.',{exact:true}).first().waitFor({timeout:2700});
 })
}
await check('workspace',async()=>{await go(s,'/app/workspaces');await s.locator('form input').first().fill('QA workspace');await s.locator('form input').last().fill('DEMO');await s.locator('form textarea').fill('Test research note');await s.getByText('Create workspace').click();await s.getByText('QA workspace',{exact:true}).first().waitFor()});
await check('support',async()=>{await go(s,'/app/support');if(await s.getByText('New request',{exact:true}).count())await s.getByText('New request',{exact:true}).click();await s.getByLabel('Subject',{exact:false}).first().fill('QA support request');await s.getByLabel('Describe the problem',{exact:false}).fill('Can you help with my class schedule please?');await s.getByText('Send request',{exact:true}).click();await go(h,'/support/requests');await h.getByText('QA support request',{exact:true}).waitFor();await h.locator('textarea').first().fill('QA answer here');await h.getByText('Send reply').first().click();await h.getByText('QA answer here',{exact:true}).waitFor()});
await check('student quiz',async()=>{await go(s,'/app/assessments');await s.getByText('QA quiz',{exact:true}).waitFor()});
await check('student assignment',async()=>{await go(s,'/app/assignments');await s.getByText('QA assignment',{exact:true}).waitFor()});
await check('answer quiz',async()=>{await go(s,'/app/assessments');const card=s.locator('.card').filter({hasText:"QA quiz"}).last();await card.getByText('Start the quiz').click();await card.locator('input[type=radio]').nth(1).check();await card.getByText('Submit answers').click();await card.getByText(/Scored/).waitFor()});
await check('submit work and grade',async()=>{await go(s,'/app/assignments');const card=s.locator('.card').filter({hasText:"QA assignment"}).last();await card.locator('textarea').fill('Test answer for a submitted assignment with enough detail');await card.getByText('Send to instructor').click();await s.getByText(/Your work has been sent/).waitFor();await go(h,'/instructor/grading');const tr=h.locator('tr').filter({hasText:'Test answer for a submitted assignment'}).first();await tr.getByPlaceholder("Score").fill('85');await tr.getByPlaceholder('Feedback').fill('QA feedback here');await tr.getByText('Save grade').click();await h.getByText('Submission graded.').waitFor();await go(s,'/app/assignments');await s.getByText(/QA feedback here/).first().waitFor()});
await check('save profile',async()=>{await go(s,'/app/profile');await s.getByLabel('Headline',{exact:false}).fill('QA profile');await s.getByText('Save details').click();await s.getByText('Your details have been saved.').waitFor()});
await check('capstone',async()=>{await go(s,'/app/capstone');await s.getByLabel('Project title',{exact:false}).fill('QA portfolio project');for(const t of await s.locator('form textarea').all())await t.fill('Test portfolio analysis and supporting reasoning for review. '.repeat(6));await s.getByText("Save draft").click();await s.getByText('Submit for review').click();await s.waitForTimeout(900);await s.getByText(/Status: submitted/).waitFor()});
await check('student guidance',async()=>{await go(s,'/app');await s.getByText('QA guidance',{exact:true}).first().waitFor()});
await check('discussion',async()=>{await go(s,'/app/discussions');await s.getByText('QA discussion channel',{exact:false}).first().waitFor()});
await check('mentorship calendar',async()=>{await go(s,'/app/mentorship');await s.getByText('QA mentorship',{exact:true}).first().waitFor()});
await check('admin project review',async()=>{await go(h,'/admin/certificates');const row=h.locator('.record-line').filter({hasText:'QA portfolio project'}).first();await row.locator('summary').click();await row.locator('textarea').fill('Ready for approval after a full test review.');await row.locator('input').fill('87');await row.locator('select').selectOption('approve');await row.getByText('Save review').click();await row.getByText(/Issue certificate|Requirements still to meet/).first().waitFor();await go(s,'/app/capstone');await s.getByText('Approved',{exact:true}).waitFor()});
await check('student discussion and moderation',async()=>{await go(s,'/app/discussions');await s.getByText('QA discussion channel',{exact:false}).first().click();await s.getByRole("button",{name:"New thread",exact:true}).click();await s.getByLabel("Title",{exact:false}).first().fill("QA discussion topic");await s.getByText('Post thread').click();await s.getByText('QA discussion topic').first().waitFor();await s.getByPlaceholder('Add to the discussion…').fill('QA reply posted');await s.getByRole('button',{name:'Reply',exact:true}).click();await s.getByText('QA reply posted',{exact:true}).first().waitFor();await go(h,'/instructor/discussions');const row=h.locator('.record-line').filter({hasText:'QA discussion topic'}).first();await row.getByText('pin',{exact:true}).click();await row.getByText('unpin',{exact:true}).waitFor()});
await check('student booking',async()=>{await go(s,'/app/mentorship');await s.locator('article').filter({hasText:'QA mentorship'}).last().getByText(/Book with/).last().click();const next=new Date();next.setUTCDate(next.getUTCDate()+7-next.getUTCDay());await s.locator('input[type=date]').fill(next.toISOString().slice(0,10));await s.locator('input[type=time]').fill('08:00');await s.getByLabel('What do you want to cover?',{exact:false}).fill('QA booking for a live session');await s.getByText('Request booking').click();await s.getByText('QA booking for a live session',{exact:true}).first().waitFor()});
await check("portfolio",async()=>{await go(s,"/app/portfolio");const inst=s.getByLabel('Instrument',{exact:false}).first();await inst.selectOption({label:'DEMO · Fictional (NGX, NGN)'});await s.getByLabel('Units',{exact:false}).fill('2');await s.getByLabel("Your rationale",{exact:false}).fill('QA training rationale for a simulated trade');await s.getByText('Place simulated order').click();await s.getByText(/Bought 2 DEMO/).waitFor()});
await check('edit package',async()=>{await go(h,'/admin/packages');await h.locator('main select').first().selectOption({index:1});await h.locator('[name=discount_percent]').fill('25');await h.getByText('Save changes',{exact:true}).click();await h.getByText('Saved changes.').waitFor()});
await check('cohort settings',async()=>{await go(h,'/admin/cohorts');await h.locator('main select').first().selectOption({index:1});await h.getByText('Save changes',{exact:true}).click();await h.getByText('Saved changes.').waitFor()});
}catch(e){console.log(e.message.slice(0,200));for(const p of pages)console.log(p.url(),(await p.locator("body").innerText()).slice(-390));process.exitCode=1}finally{await b.close();await vite.close();process.exit(process.exitCode||0)}