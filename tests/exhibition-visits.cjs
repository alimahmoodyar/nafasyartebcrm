const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync}=require('node:sqlite');
const ts=require('typescript');
const vm=require('node:vm');
const repo=path.resolve(__dirname,'..');
const sqlite=new DatabaseSync(':memory:');
for(const name of fs.readdirSync(path.join(repo,'drizzle')).filter(n=>n.endsWith('.sql')).sort()){
 sqlite.exec(fs.readFileSync(path.join(repo,'drizzle',name),'utf8'));
}
const db={prepare(sql){const statement=sqlite.prepare(sql);return {bind(...args){return {
 all:async()=>({results:statement.all(...args)}),
 run:async()=>({meta:{changes:statement.run(...args).changes}})
}}}},async batch(statements){
 sqlite.exec('BEGIN');
 try{
  const results=[];
  for(const statement of statements)results.push(await statement.run());
  sqlite.exec('COMMIT');
  return results;
 }catch(error){sqlite.exec('ROLLBACK');throw error;}
}};
function load(name){
 const exports={};
 const source=ts.transpile(fs.readFileSync(path.join(repo,'lib',name+'.ts'),'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
 vm.runInNewContext(source,{exports,crypto,require:id=>{
  if(id==='./authorization')return {AccessError:Error};
  if(id==='./duties')return {validDay:s=>/^\d{4}-\d{2}-\d{2}$/.test(s)};
  return id.startsWith('./')?load(id.slice(2)):require(id);
 }});
 return exports;
}
const api=load('exhibition-visits');
async function test(){
 const actor={id:'seller',manager:false},other={id:'other',manager:false};
 const visit={id:'visit-'+crypto.randomUUID(),event:'غرفه الف',draft:true,revision:0,fields:{phone:'۰۹۱'}};
 await api.saveVisit(db,actor,visit,[]);
 assert.equal((await api.readVisits(db,actor,'')).events[0],visit.event);
 assert.equal((await api.readVisits(db,other,visit.event)).visits.length,0);
 assert.equal((await api.readVisits(db,actor,'غرفه ب')).visits.length,0);
 const [draft]=(await api.readVisits(db,actor,visit.event)).visits;
 assert.equal(draft.data.phone,'۰۹۱');assert.equal(draft.data.draft,true);
 const edit={...visit,revision:draft.revision,draft:false,fields:{person:'بازدیدکننده',company:'مرکز',position:'مدیر',specialty:'خرید',phone:'09120000001',action:'تماس',assignee:'other',due:'2026-12-01'}};
 await assert.rejects(api.saveVisit(db,other,edit,['other']));
 await api.saveVisit(db,actor,edit,['other']);
 await assert.rejects(api.saveVisit(db,actor,edit,['other']));
 const audit=sqlite.prepare("SELECT actor,\"after\" AS result FROM access_audit WHERE action='exhibition_visit_save' AND target=? ORDER BY rowid").all(visit.id);
 assert.deepEqual(audit.map(row=>[row.actor,JSON.parse(row.result)]),[['seller',{draft:true}],['seller',{draft:false}]],'Only committed visit writes contribute form outcomes');
 const saved=(await api.readVisits(db,other,visit.event)).visits;
 assert.equal(saved.length,1);assert.equal(saved[0].id,draft.id);assert.equal(saved[0].data.draft,false);assert.equal(saved[0].data.due,edit.fields.due);
 const iraqi={...visit,id:'visit-'+crypto.randomUUID(),fields:{phone:'۰۷۷۰۱۲۳۴۵۶۷',phoneCountry:'IQ'}};
 await api.saveVisit(db,actor,iraqi,[]);
 const imported=(await api.readVisits(db,actor,visit.event)).visits.find(row=>row.id===iraqi.id);
 assert.equal(imported.data.phone,'+9647701234567');
 assert.equal(imported.data.phoneCountry,'IQ');
 console.log('Exhibition draft, scoped list, completion, assignment and stale-write checks passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
