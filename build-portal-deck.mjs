import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { Presentation, PresentationFile, registerPdfFontFace } = await import(pathToFileURL('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1221-1159-0_26.1221.1159.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs').href);

const W = 1280, H = 720;
const C = { navy:'#081A42', navy2:'#102A5C', gold:'#F2B84B', teal:'#19B5A5', ice:'#F4F7FB', ink:'#14213D', muted:'#667085', white:'#FFFFFF', line:'#DCE4EF', coral:'#F07D69' };
const font = 'Arial';
const deck = Presentation.create({slideSize:{width:W,height:H}});
registerPdfFontFace({family:'Arial', source:await fs.readFile('C:/Windows/Fonts/arial.ttf'), weight:400});
registerPdfFontFace({family:'Arial', source:await fs.readFile('C:/Windows/Fonts/arialbd.ttf'), weight:700});
const outDir = 'C:/Users/Lenovo/Desktop/naira stack/.presentation-draft';
await fs.mkdir(outDir,{recursive:true});

function box(slide, x,y,w,h,fill='none',radius=0, line='none') { return slide.shapes.add({geometry: radius ? 'roundRect' : 'rect', position:{left:x,top:y,width:w,height:h}, fill, line:{style:'solid',fill:line,width:line==='none'?0:1}}); }
function text(slide, str, x,y,w,h, size=18, color=C.ink, bold=false, align='left') { const s=slide.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{style:'solid',fill:'none',width:0}}); s.text=str; s.text.style={fontFamily:font,fontSize:`${size}pt`,color,bold,align,verticalAlign:'middle'}; return s; }
function line(slide,x1,y1,x2,y2,color=C.line,width=2){ const s=slide.shapes.add({geometry:'line',position:{left:x1,top:y1,width:x2-x1,height:y2-y1},line:{style:'solid',fill:color,width}}); return s; }
function title(slide,kicker,head,sub,dark=false){ text(slide,kicker.toUpperCase(),72,42,500,20,12, dark?C.gold:C.teal,true); text(slide,head,72,72,1100,58,30,dark?C.white:C.navy,true); if(sub) text(slide,sub,72,136,1080,42,16,dark?'#D7E2F5':C.muted,false); }
function footer(slide,n,dark=false){ text(slide,'NAIRASTOCK ACADEMY',72,680,260,18,11,dark?'#B9C8E2':C.muted,true); text(slide,String(n).padStart(2,'0'),1170,680,38,18,11,dark?'#B9C8E2':C.muted,true,'right'); }
function pill(slide,label,x,y,w,fill,color=C.white){ box(slide,x,y,w,34,fill,17); text(slide,label,x,y,w,34,13,color,true,'center'); }
function note(slide,body){ /* speaker notes are optional in this local fallback */ }

// 1 cover
{ const s=deck.slides.add(); s.background.fill=C.navy; box(s,780,0,500,720,C.navy2); box(s,850,88,270,270,C.teal,135); box(s,900,138,170,170,C.gold,85); box(s,953,190,64,64,C.navy,32); text(s,'NAIRASTOCK ACADEMY',72,82,500,24,15,C.gold, true); text(s,'How the academy works',72,176,650,76,42,C.white,true); text(s,'A visual guide to the student portal and the admin portal',72,270,600,54,22,'#D7E2F5'); line(s,72,358,430,358,C.teal,5); text(s,'Project investigation and operating model',72,385,520,30,17,'#B9C8E2'); text(s,'December 2026',72,642,200,22,15,'#B9C8E2'); note(s,'Introduce the deck as a practical map of the current React, Supabase and Cloudflare Pages application.'); }

// 2 system map
{ const s=deck.slides.add(); title(s,'01 · The product','One academy, four connected surfaces','The experience starts in public discovery and ends in measurable learner progress');
  const ys=[236,342,448]; const labels=[['Public website','Programme discovery, packages, curriculum, About and certificate verification'],['Student portal','Learning, progress, live sessions, assignments, portfolio, certificates and support'],['Operations portals','Admin, instructor, finance and support workspaces manage the academy']];
  labels.forEach((a,i)=>{box(s,72,ys[i],760,78,i===1?C.navy:C.white,14,i===1?'none':C.line); text(s,a[0],98,ys[i]+12,260,26,18,i===1?C.white:C.navy,true); text(s,a[1],360,ys[i]+12,430,48,15,i===1?'#D7E2F5':C.muted);});
  line(s,832,275,990,275,C.teal,4); line(s,832,381,990,381,C.teal,4); line(s,832,487,990,487,C.teal,4); box(s,990,214,210,324,C.ice,18,C.line); text(s,'Shared foundation',1020,246,150,25,18,C.navy,true); ['Supabase Auth','Postgres + RLS','Edge Functions','Private media','Cloudflare Pages'].forEach((x,i)=>{pill(s,x,1014,296+i*43,160,i===1?C.teal:C.navy2);}); footer(s,2); note(s,'The architecture is deliberately connected: the same identity, data and authorization model powers every surface.'); }

// 3 student journey
{ const s=deck.slides.add(); title(s,'02 · Student journey','The student portal turns enrolment into visible progress','Each stage answers one question: what should I do next, and what evidence shows I have done it?');
  const steps=[['1','Sign in','One shared login. The account role controls access.'],['2','Learn','Course, module and lesson content with saved progress.'],['3','Practice','Assignments, quizzes, discussions and market exercises.'],['4','Build','Portfolio workspaces and the capstone project.'],['5','Complete','Certificate, career access and support history.']];
  steps.forEach((a,i)=>{const x=72+i*232; box(s,x,244,196,238,i===4?C.navy:C.white,16,i===4?'none':C.line); box(s,x+20,264,44,44,i===4?C.gold:C.teal,22); text(s,a[0],x+20,264,44,44,18,C.navy,true,'center'); text(s,a[1],x+20,328,150,28,20,i===4?C.white:C.navy,true); text(s,a[2],x+20,372,156,70,15,i===4?'#D7E2F5':C.muted); if(i<4) line(s,x+196,362,x+232,362,C.gold,3);}); footer(s,3); note(s,'Emphasize that the portal is a progression system. The dashboard and next-step links are the connective tissue between learning activities.'); }

// 4 student portal map
{ const s=deck.slides.add(); title(s,'03 · Student portal','The student sees a guided workspace, not a list of disconnected tools','The portal groups the work around learning, evidence and support');
  const cols=[['Learn','Dashboard\nCurriculum\nLessons\nLive classes'],['Practice','Assignments\nQuizzes\nDiscussions\nMarket data'],['Produce','Workspaces\nCapstone\nCertificates\nCareer'],['Get help','Mentorship\nSupport\nProfile\nPayments']];
  cols.forEach((c,i)=>{const x=72+i*278; box(s,x,226,246,300,i===2?C.navy:C.ice,18,i===2?'none':C.line); text(s,c[0],x+22,252,200,30,21,i===2?C.gold:C.navy,true); line(s,x+22,296,x+224,296,i===2?C.teal:C.line,2); text(s,c[1],x+22,326,200,150,17,i===2?C.white:C.ink);}); text(s,'Completion signal',72,572,160,22,15,C.teal,true); text(s,'Progress is persisted in the database so the next action can be surfaced when the student returns.',238,566,850,32,16,C.muted); footer(s,4); note(s,'This slide explains the information architecture of the student portal. Point out that private content is filtered server-side, not merely hidden in the UI.'); }

// 5 admin journey
{ const s=deck.slides.add(); title(s,'04 · Admin journey','The admin portal keeps the academy’s operating system in one place','Admins configure the offer, manage people and publish the records students rely on');
  const steps=[['Configure','Programme, packages, website content and academy history'],['Provision','Accounts, roles, cohorts and enrolment access'],['Operate','Curriculum, videos, certificates, internships and market data'],['Govern','Payments, support, audit history and settings']];
  steps.forEach((a,i)=>{const y=220+i*94; box(s,72,y,1110,70,i===0?C.navy:C.white,12,i===0?'none':C.line); pill(s,String(i+1),94,y+18,36,i===0?C.gold:C.teal,C.navy); text(s,a[0],160,y+14,180,25,19,i===0?C.white:C.navy,true); text(s,a[1],364,y+13,760,42,16,i===0?'#D7E2F5':C.muted);}); footer(s,5); note(s,'The admin portal is both a control plane and a publishing surface. Role permissions and database policies remain authoritative.'); }

// 6 admin portal map
{ const s=deck.slides.add(); title(s,'05 · Admin portal','Admin actions flow into every learner-facing surface','The command centre turns operational decisions into published, permissioned experiences');
  box(s,72,214,420,342,C.navy,18); text(s,'ADMIN COMMAND CENTRE',104,242,300,24,15,C.gold,true); ['Accounts and roles','Cohorts and curriculum','Videos and private media','Certificates and internships','Website content and history','Finance, support and audit'].forEach((x,i)=>{box(s,104,286+i*38,300,28,i===0?C.teal:C.navy2,14); text(s,x,118,286+i*38,270,28,14,C.white,false);});
  line(s,520,382,676,382,C.gold,4); box(s,706,214,472,342,C.ice,18,C.line); text(s,'PUBLISHED EXPERIENCE',742,242,350,24,15,C.teal,true); [['Student portal','Access, content and progress'],['Public website','Programme, About and verification'],['Staff workspaces','Instruction, finance and support'],['Trust layer','RLS, signed URLs and audit records']].forEach((a,i)=>{text(s,a[0],742,292+i*56,190,24,17,C.navy,true); text(s,a[1],942,292+i*56,190,30,14,C.muted); if(i<3) line(s,742,330+i*56,1138,330+i*56,C.line,1);}); footer(s,6); note(s,'Use the centre arrow to explain that publishing and access are outcomes of admin operations, but authorization is still enforced by the backend.'); }

// 7 end-to-end example
{ const s=deck.slides.add(); title(s,'06 · One shared loop','A single learner outcome crosses both portals','The student produces evidence; the academy reviews it; the student sees the result');
  box(s,72,238,300,240,C.ice,18,C.line); text(s,'STUDENT',98,266,180,22,15,C.teal,true); text(s,'Completes lessons\nSubmits capstone\nChecks feedback\nViews certificate',98,312,230,110,18,C.navy,true);
  box(s,490,238,300,240,C.navy,18); text(s,'ACADEMY TEAM',516,266,220,22,15,C.gold,true); text(s,'Reviews work\nRecords decision\nIssues or revokes\nAudits the action',516,312,230,110,18,C.white,true);
  box(s,908,238,300,240,C.ice,18,C.line); text(s,'STUDENT',934,266,180,22,15,C.teal,true); text(s,'Reads outcome\nDownloads evidence\nUses support\nMoves to next step',934,312,230,110,18,C.navy,true);
  line(s,372,358,490,358,C.gold,4); line(s,790,358,908,358,C.gold,4); text(s,'Persisted data + role checks',424,518,430,26,16,C.muted,true,'center'); footer(s,7); note(s,'This is the core operating loop: learning evidence is created in the student portal, judged in an operations workspace, and returned as a trusted outcome.'); }

// 8 closing
{ const s=deck.slides.add(); s.background.fill=C.navy; title(s,'07 · Takeaway','The project is a connected academy operating system','Student progress and academy operations share one trusted foundation');
  const take=[['For students','A clear next step, protected learning content and visible evidence of progress'],['For admins','A single command centre for people, content, outcomes and governance'],['For the product','A strong base for live classrooms, real payments and production media once infrastructure is provisioned']];
  take.forEach((a,i)=>{const y=240+i*105; box(s,72,y,1110,78,i===1?C.teal:C.navy2,14); text(s,a[0],100,y+14,220,26,19,i===1?C.navy:C.gold,true); text(s,a[1],350,y+13,780,44,16,i===1?C.navy:'#D7E2F5');}); text(s,'Next design question: which operating loop should the academy make real first?',72,588,1000,32,19,C.white,true); footer(s,8,true); note(s,'Close by framing the next product decision: prioritize the operating loop that will create the most trusted evidence for students and staff.'); }

for (const [i,slide] of deck.slides.items.entries()) { const png=await deck.export({slide,format:'png',scale:1}); await fs.writeFile(`${outDir}/slide-${String(i+1).padStart(2,'0')}.png`,new Uint8Array(await png.arrayBuffer())); }
const pptx=await PresentationFile.exportPptx(deck); await pptx.save(`${outDir}/nairastock-academy-portal-guide.pptx`);
const pdf=await deck.export({format:'pdf'}); await fs.writeFile(`${outDir}/nairastock-academy-portal-guide.pdf`,new Uint8Array(await pdf.arrayBuffer()));
console.log('created', `${outDir}/nairastock-academy-portal-guide.pptx`);
