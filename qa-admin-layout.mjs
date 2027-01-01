import {createServer} from "vite";
import {startLocalStack} from "./tools/local-stack/server.mjs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.TEMP+"/naira-qa/node_modules/playwright-core");
const site="http://localhost:5189",stack=await startLocalStack({websiteOrigin:site});
const vite=await createServer({server:{port:5189,strictPort:true,proxy:Object.fromEntries(["/rest","/auth","/functions","/r2"].map(k=>[k,{target:stack.base}]))}});
await vite.listen();
const b=await chromium.launch({channel:"chrome",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const pages=[];
try{
const fs=createRequire(import.meta.url)('node:fs');
await stack.sql("delete from payments where reference='LOCAL-DEMO-0001'");
await stack.sql("update payment_settings set is_active=true");
const sql=fs.readFileSync('supabase/release/admin-payment-decisions.sql','utf8');await stack.sql(sql.split('alter policy')[0]);await stack.sql('alter policy'+sql.split('alter policy')[1]);

for(const key of ["ceo"]){
 const a=stack.accounts.find(x=>x.email.startsWith(key+"@"));
 const p=await b.newPage();pages.push(p);p.setDefaultTimeout(45000);p.setDefaultNavigationTimeout(65000);await p.route("**/*",r=>r.request().url().startsWith(site)?r.continue():r.abort());
 p.on("pageerror",e=>console.log(e.message.slice(0,100)));
 await p.goto(site+"/login");await p.locator('input[type=email]').first().fill(a.email);await p.locator('input[type=password]').first().fill(a.password);await p.locator('form button[type=submit]').first().click();
 await p.waitForURL(site+(key==="ceo"?"/admin":"/app")+"**");console.log(p.url());
}


const p=pages[0];await p.locator('.task-grid').first().waitFor({timeout:7000});await p.waitForTimeout(800);
console.log(await p.locator('.admin-start > .task-grid a').evaluateAll(els=>els.map(e=>e.pathname)));
for(let width of [1366,375]){await p.setViewportSize({width,height:900});await p.waitForTimeout(500);console.log(width,await p.evaluate(()=>document.documentElement.scrollWidth));await p.screenshot({path:'admin-demo-'+width+'.png'});}
for(let a of ['/finance','/admin/videos','/instructor/sessions','/admin/staff']){await p.locator('.task-grid a[href="'+a+'"]').click({timeout:4500});await p.waitForTimeout(500);console.log(a,await p.locator('h1').first().innerText({timeout:3500}));await p.locator('.dashboard-home').click({timeout:3500});}
}finally{await b.close();await vite.close();await stack.close?.()}
