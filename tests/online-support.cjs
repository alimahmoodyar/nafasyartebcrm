// Real route and in-memory migration. All accounts, cookies and native endpoints are fixtures.
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
class AccessError extends Error{constructor(message,status){super(message);this.status=status}}
const code=ts.transpileModule(fs.readFileSync('app/api/online-support/route.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(fs.readFileSync('drizzle/0049_online_support.sql','utf8'));
 const db={prepare(s){const q=sql.prepare(s);const exec=(...args)=>({bind:exec,first:async()=>q.get(...args)||null,all:async()=>({results:q.all(...args)}),run:async()=>q.run(...args)});return exec();},
 async batch(ops){sql.exec('BEGIN');try{const rows=await Promise.all(ops.map(op=>op.all()));sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const post=(user,body,extra={},params='')=>{
  const imports={
   '@/lib/authorization':{AccessError,checkOrigin:r=>{if(r.headers.get('origin')!=='https://test.local')throw new AccessError('origin',403);},requireAccess:async()=>({userId:user,isAdmin:user.startsWith('admin'),name:user==='admin'?'مدیر سامانه':user==='admin2'?'مدیر دوم':'همکار نمونه',permissions:{read:['product'],write:[],roleAssignment:{roles:['test']}},rolePreview:user==='preview'}),accessResponse:e=>e.status?Response.json({error:e.message},{status:e.status}):null},
   '@/lib/firmware-storage':{boundedBody:r=>r.arrayBuffer()},'@/lib/model':{names:{product:'کالا'}},
   '@/lib/training-context':{trainingContext:{getStore:()=>user==='training'}},'@/lib/mcp/context':{mcpActor:{getStore:()=>false}},
   '@/lib/storage':{storage:()=>db},'@/lib/permissions':{jobRoles:[{id:'test',label:'مسئول آزمایش'}]}
  };
  const mod={};new Function('exports','require',code)(mod,k=>imports[k]);
  return mod.POST(new Request('https://test.local/api/online-support'+params,{method:'POST',headers:{...(!params&&{origin:'https://test.local'}),...extra},body:JSON.stringify(body)}));
 };
 return {sql,post};
}
module.exports=fixture;
if(require.main===module)(async()=>{
 const {sql,post}=fixture(),keys={};
 async function send(user,action,fields={},expected=200){
  const res=await post(user,{account:user,client:keys[user]??=crypto.randomUUID(),action,...fields});
  const data=await res.json();assert.equal(res.status,expected,action+': '+(data.error||''));return data;
 }
 for(const user of ['training','preview'])await send(user,'pulse',{},403);
 await send('member','panel',{account:'admin'},403);
 await send('member','pulse',{version:'1.0.0'});
 await send('member','invite',{mode:'control',member:'other'},403);
 const request={member:'member',reason:'ایستگاه',area:'تولید',mode:'view'};
 const id=(await send('member','request',request)).current.id;
 await send('member','request',request,409);
 assert.equal((await send('other','panel')).queue.length,0);
 const admin=await send('admin','panel');
 assert.equal(admin.queue[0].id,id);assert.deepEqual(admin.people[0].profile.roles,['مسئول آزمایش']);
 assert.equal(admin.people[0].version,'1.0.0');assert.equal((await send('admin','panel',{search:'xyz'})).people.length,0);
 const taken=await send('admin','invite',{...request,id,helper_name:'fake'});
 assert.equal(taken.current.helper_name,'مدیر سامانه');assert(!('manager_key' in taken.current));
 await send('admin2','invite',{...request,id},409);
 await send('other','sync',{id},403);
 await send('member','pair',{id},409);
 await send('member','decline',{id});
 await send('admin','sync',{id},410);
 assert.equal((await send('member','panel')).history[0].state,'declined');
 assert.equal((await send('other','panel')).history.length,0);
 const invite=await send('admin2','invite',{...request,mode:'control'}),sid=invite.current.id;
 const stage={id:sid};
 const native=async(ticket,side)=>post('',{}, {'x-hn-support-pair':ticket},'?side='+side+'&id='+sid);
 await send('admin2','pair',stage,409);
 const host=await send('member','pair',stage);
 await send('member','pair',{...stage,client:crypto.randomUUID()},403);
 assert.equal((await native(host.ticket,'viewer')).status,403);
 const hostData=await (await native(host.ticket,'host')).json();assert.equal(hostData.helper_name,'مدیر دوم');
 assert.equal((await native(host.ticket,'host')).status,403);
 assert.equal((await send('member','sync',stage)).current.pairing_secret,undefined);
 await send('member','offer',{...stage,sdp:'v=0 host'});
 assert.equal((await send('admin2','sync',stage)).sdp,'v=0 host');
 await send('admin2','answer',{...stage,sdp:'v=0 viewer'});
 assert.equal((await send('member','sync',stage)).sdp,'v=0 viewer');
 const viewer=await send('admin2','pair',stage);
 const viewerData=await (await native(viewer.ticket,'viewer')).json();assert.ok(hostData.pairing_secret&&viewerData.pairing_secret===hostData.pairing_secret);
 await send('member','connected',stage);
 assert.equal(sql.prepare('SELECT count(*) n FROM support_signals').get().n,0);
 assert.equal(sql.prepare('SELECT pairing_secret FROM support_sessions WHERE id=?').get(sid).pairing_secret,null);
 await send('admin2','end',stage);
 assert.equal((await send('member','pulse')).current,null);
 const last=(await send('member','request',request)).current;
 sql.prepare('UPDATE support_sessions SET expires=0 WHERE id=?').run(last.id);
 assert.equal((await send('member','pulse')).current,null);
 await send('member','request',request);
 console.log('OK: queue, access, binding, single claimant, history, secret isolation, pairing, consent, expiry, cleanup');
})().catch(e=>{console.error(e);process.exitCode=1;});
