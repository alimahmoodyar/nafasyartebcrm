const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict')
const {Miniflare}=require(require.resolve('miniflare',{paths:[require.resolve('wrangler')]}))
const exp={}
vm.runInNewContext(ts.transpile(fs.readFileSync('lib/activation-customer-identity.ts','utf8'),{module:1,target:9}),{exports:exp,require:()=>({AccessError:class extends Error{}})})
;(async()=>{
 const mf=new Miniflare({modules:true,script:'export default { fetch(){return new Response("test")} }',d1Databases:{DB:'activation-release-186-test'}})
 try{
 const db=await mf.getD1Database('DB')
 await db.batch([db.prepare('CREATE TABLE flow_entities(id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL)'),db.prepare('CREATE INDEX idx_flow_type ON flow_entities(type)'),
 ...fs.readFileSync('drizzle/0041_activation_buyer_lookup.sql','utf8').split('--> statement-breakpoint').map(s=>db.prepare(s.trim())),
 db.prepare('CREATE TABLE registration (id TEXT PRIMARY KEY, guard INTEGER CHECK(guard=1))')])
 const buyer={mobile:'09000000001',nationalId:'0000000019'},serial='55060203'
 const guard=exp.activationIdentityGuard(serial,buyer)
 const q='INSERT INTO registration (id,guard) SELECT ?,CASE WHEN '+guard.condition+' THEN 1 ELSE 0 END'
 await exp.assertActivationIdentity(db,serial,buyer)
 await db.prepare(q).bind('free',...guard.args).run()
 await db.prepare('INSERT INTO flow_entities VALUES (?,?,?)').bind('old','legacy_activation_event',JSON.stringify({event:{serial:'OTHER',status:'0',activeDate:'2025-01-01',details:{mobile:'+989000000001'}}})).run()
 await assert.rejects(exp.assertActivationIdentity(db,serial,buyer),/فعال‌سازی گروهی/)
 await assert.rejects(db.prepare(q).bind('conflict',...guard.args).run(),/constraint/i)
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM registration').first()).n,1)
 console.log('PASS Miniflare D1: 55060203 lookup, legacy match and atomic rejection')
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exit(1)})
