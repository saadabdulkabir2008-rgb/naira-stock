import {readFileSync} from "node:fs";
import {it,expect} from "vitest";
import {TestApi} from "../helpers/api";
it("requires a one-use invitation, changed owner email, confirmation and main-admin authority",async()=>{
 const api=await TestApi.create();
 try{
 await api.db.exec(readFileSync("supabase/release/two-portals.sql","utf8"));
 const add=async(email:string,key:string)=> (await api.sql("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values(gen_random_uuid(),$1,'testhash',jsonb_build_object('academy_invite',$2::text)) returning id",[email,key])).rows[0].id;
 await api.sql("insert into academy_private.invites values(sha256(convert_to('boot','UTF8')),'old@test.org','Initial','ceo',null,now()+interval '1 hour',null)");
 await expect(add("old@test.org","boot")).rejects.toThrow();
 await expect(add("new@test.org","wrong")).rejects.toThrow();
 const owner=await add("new@test.org","boot");
 await expect(add("second@test.org","boot")).rejects.toThrow();
 const issue=async(id:string,email:string,role:string)=>(await api.sql("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',json_build_object('sub',$1::text)::text,false)",[id]),(await api.sql("select public.issue_account($1,'Test User',$2) as token",[email,role])).rows[0].token);
 const confirm=async(id:string)=>api.sql("update auth.users set email_confirmed_at=now() where id=$1",[id]);
 await expect(issue(owner,"admin@test.org","admin")).rejects.toThrow();
 await confirm(owner);
 const token=await issue(owner,"admin@test.org","admin");
 await expect(add("other@test.org",token)).rejects.toThrow();
 const admin=await add("admin@test.org",token);
 await confirm(admin);
 await expect(issue(admin,"two@test.org","admin")).rejects.toThrow();
 await expect(issue(owner,"two@test.org","finance")).rejects.toThrow();
 const student=await add("student@test.org",await issue(admin,"student@test.org","student"));
 await confirm(student);
 await expect(issue(student,"third@test.org","student")).rejects.toThrow();
 expect((await api.sql("select role from public.profiles where is_active order by role")).rows.map((r:any)=>r.role)).toEqual(["admin","ceo","student"]);
 } finally {await api.close()}
});

it("allows only server-provisioned logins, consumes the temporary password and blocks the original address",async()=>{
 const api=await TestApi.create();
 try{
 await api.db.exec(readFileSync("supabase/release/two-portals.sql","utf8"));
 await api.db.exec(readFileSync("supabase/release/shared-login.sql","utf8"));
 await api.sql("insert into academy_private.invites values(sha256(convert_to('one-use','UTF8')),'first@test.org','Initial','ceo',null,now()+interval '1 hour',null)");
 const check=async()=> (await api.sql("select public.pending_login('first@test.org','one-use') as kind")).rows[0].kind;
 expect(await check()).toBe("owner");
 const add=(addr:string,server:boolean)=>api.sql("insert into auth.users(id,email,encrypted_password,raw_app_meta_data,raw_user_meta_data) values(gen_random_uuid(),$1,'hash',case when $2 then jsonb_build_object('academy_digest',encode(sha256(convert_to('one-use','UTF8')),'hex')) else '{}'::jsonb end,jsonb_build_object('academy_invite','one-use'))",[addr,server]);
 await expect(add("new@test.org",false)).rejects.toThrow();
 await expect(add("first@test.org",true)).rejects.toThrow();
 await add("new@test.org",true);
 expect(await check()).toBeNull();
 await expect(add("more@test.org",true)).rejects.toThrow();
 expect((await api.sql("select role,email from public.profiles where is_active")).rows).toEqual([{role:"ceo",email:"new@test.org"}]);
 }finally{await api.close()}
});

it("reproduces Auth admin late metadata writes, then activates each role atomically",async()=>{
 const api=await TestApi.create();
 try{
  const apply=(name:string)=>api.db.exec(readFileSync("supabase/release/"+name+".sql","utf8"));
  await apply("two-portals");
  await apply("shared-login");
  await api.sql("insert into academy_private.invites values(sha256(convert_to('setup','UTF8')),'original@example.org','Initial','ceo',null,now()+interval '1 day',null)");
  const activate=async(email:string,secret:string)=>{
   await api.sql("begin");
   try {
    const id=(await api.sql("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values(gen_random_uuid(),$1,'fixture',jsonb_build_object('full_name','Test Owner')) returning id",[email])).rows[0].id;
    await api.sql("update auth.users set raw_app_meta_data=jsonb_build_object('academy_digest',encode(sha256(convert_to($2,'UTF8')),'hex')) where id=$1",[id,secret]);
    await api.sql("update auth.users set email_confirmed_at=now() where id=$1",[id]);
    await api.sql("commit");
    return id;
   } catch(err){await api.sql("rollback");throw err;}
  };
  await expect(activate("owner@example.org","setup")).rejects.toThrow(/activation denied/i);
  await apply("deferred-activation");
  await apply("student-signup");
  const signup=(email:string)=>api.sql("insert into auth.users(id,email,encrypted_password,raw_user_meta_data,raw_app_meta_data) values(gen_random_uuid(),$1,'fixture',jsonb_build_object('full_name','Student Test','role','ceo'),jsonb_build_object('academy_registration','public_student'))",[email]);
  await expect(signup("original@example.org")).rejects.toThrow(/reserved/i);
  await signup("selfsignup@example.org");
  expect((await api.sql("select role from public.profiles where email='selfsignup@example.org'")).rows[0].role).toBe("student");
  await api.sql("delete from auth.users where email=$1",["selfsignup@example.org"]);
  await expect(activate("original@example.org","setup")).rejects.toThrow(/activation denied/i);
  await expect(activate("owner@example.org","invalid")).rejects.toThrow(/activation denied/i);
  expect((await api.sql("select * from auth.users")).rows).toHaveLength(0);
  const owner=await activate("owner@example.org","setup");
  await expect(activate("duplicate@example.org","setup")).rejects.toThrow(/activation denied/i);
  const issue=async(id:string,role:string,email:string)=>{
   await api.sql("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   return (await api.sql("select public.issue_account($1,'Invitee',$2) as pass",[email,role])).rows[0].pass;
  };
  const admin=await activate("admin@example.org",await issue(owner,"admin","admin@example.org"));
  await expect(issue(admin,"admin","another@example.org")).rejects.toThrow();
  const pass=await issue(admin,"student","student@example.org");
  await expect(activate("different@example.org",pass)).rejects.toThrow();
  await activate("student@example.org",pass);
  expect((await api.sql("select role,full_name from public.profiles where is_active order by role")).rows).toEqual([
    {role:"admin",full_name:"Invitee"},{role:"ceo",full_name:"Test Owner"},{role:"student",full_name:"Invitee"}
  ]);
 }finally{await api.close()}
});


