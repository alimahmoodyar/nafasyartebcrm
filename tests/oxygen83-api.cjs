// HN_O83_HEX=<R2.8 fixture> node tests/board-station.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
module.exports=async({db0,load,common,ctx,files,fw,bucket,agent,keys,set})=>{
 const route=load('app/api/board-station/oxygen/managed/route.ts',{...common,'@/lib/training-context':ctx,'@/lib/firmware':fw,'@/lib/firmware-storage':files});
 const url='https://test.local/api/board-station/oxygen/managed';
 const api=(p,secret)=>route.POST(new Request(url,{method:'POST',headers:secret?{authorization:'Bearer '+secret}:{origin:'https://test.local'},body:JSON.stringify(p)}));
 const get=(role,s='')=>route.GET(new Request(url+'?role='+role+s));
 const ok=async p=>{let r=await p;let j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j};
 const deny=async(p,n=403)=>assert.equal((await p).status,n);
 const source=Uint8Array.from(fs.readFileSync(process.env.HN_O83_HEX)),hash=await fw.sha256(source);
 const id='firmware:'+hash,alt='firmware:'+'a'.repeat(64),bad='firmware:'+'b'.repeat(64);
 const mutant=new TextEncoder().encode(new TextDecoder().decode(source).replace(':00000001FF',':020000040800F2\n:01600000009F\n:00000001FF'));
 const invalid=await fw.sha256(mutant);
 const fixture=(id,version,bytes,hash)=>{
  db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'firmware',?,'now')").run(id,JSON.stringify({name:'O2',version,board:'STM32F030K6',deviceModel:'O2-K6T6'}));
  db0.prepare("INSERT INTO firmware_files VALUES(?,?, 'test.hex',?,?,'now','test')").run(id,id,bytes.length,hash);
 };
 fixture(id,'R2.8',source,hash);fixture(alt,'R2.9',source,hash);fixture(bad,'R2.10',mutant,invalid);
 let damaged=false;
 bucket.get=async k=>({arrayBuffer:async()=>damaged?new ArrayBuffer(4):k===bad?mutant.buffer:source.buffer});
 let revision=0;
 const lab={role:'admin',action:'approve',channel:'lab',confirm:true,id,hash};
 const prod={...lab,role:'technical',channel:'production'};
 const act=(data,extra={})=>api({...data,revision,...extra});
 const change=async(data,extra={})=>{set(data.role);const {policy}=await ok(act(data,extra));assert.equal(policy.revision,++revision);return policy};
 const operator='board-operator',u='17111100ca0000002f010000',v='28222200ca0000002f010000';
 const issue={...lab,role:operator,action:'issue',agent,uid:u,run:crypto.randomUUID(),task:{op:'program'}};
 const original=db0.prepare("SELECT * FROM records WHERE kind!='firmware' OR id='firmware:test'").all();
 for(const role of ['quality','line-manager','firmware-engineer']){
  set(role);await deny(get(role));await deny(act(lab));await deny(act(prod));await deny(act(issue));
 }
 for(const flags of [[true],[false,true],[false,false,true]]){
  set('admin',...flags);await deny(act(lab));await deny(get('admin'));
 }
 set(operator);await deny(act(issue));await deny(act(prod));await deny(act(lab));
 set('technical');await deny(act(lab,{role:'technical'}));await deny(act(issue));
 set('admin');assert.equal((await ok(get('admin'))).items.length,3);
 await deny(act(lab,{confirm:false}));await deny(act(lab,{hash:'0'.repeat(64)}),409);
 await deny(act(lab,{id:bad,hash:invalid}),400);
 damaged=true;await deny(act(lab),409);damaged=false;
 await change(lab);await deny(act(lab,{revision:0}),409);
 assert.equal((await change(lab,{id:alt})).lab.length,2);
 const ticket=async(extra={})=>{
  set(operator);
  const {envelope}=await ok(act(issue,extra));
  const [secret,uid,tag]=crypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(envelope,'base64')).toString().split('|');
  assert.equal(tag,'oxygen83');assert.equal(uid,extra.uid||u);
  return (action='authorize',code=issue.run,target=uid)=>api({action,uid:target,code},secret);
 };
 set(operator);await deny(act(issue,{channel:'production'}));await deny(act(issue,{task:{op:'erase'}}));
 const lost=await ticket();
 await change(lab,{action:'revoke'});await deny(lost());
 await change(lab);
 const suspended=await ticket();
 db0.exec("UPDATE app_members SET status='inactive' WHERE id='board-operator'");
 await deny(suspended());db0.exec("UPDATE app_members SET status='active' WHERE id='board-operator'");
 for(const [uid,channel,gain,points] of [[u,'lab',1011,[2075,9250,9600]],[v,'production',994,[2065,8940,9475]]]){
  if(channel==='production')await change(prod);
  const t=await ticket({uid,channel});
  await deny(t('authorize',issue.run,uid===u?v:u));await deny(t('authorize','wrong'));await deny(t('image'));
  assert.equal((await ok(t())).image,'40add4118342e14b81716b42f2d3c38b34043b12f57ab3eef7276e49af75d6b1');
  await deny(t(),409);
  assert.equal(await fw.sha256(await (await t('image')).arrayBuffer()),hash);
  await deny(t('image'),409);
  await ok(t('receipt',JSON.stringify({status:'ok',detail:'programmed'})));
  for(const [index,reference] of points.entries()){
   const c=await ticket({channel,uid,task:{op:'capture',generation:0,checksum:0,token:0,index,reference}});
   assert.equal((await ok(c())).reference,reference);
   await ok(c('receipt',JSON.stringify({status:'ok',detail:'RAM'})));
  }
  const task={op:'finish',generation:0,checksum:456,token:9,gain,estimate:95};
  const save=await ticket({uid,channel,task});
  assert.equal((await ok(save())).gain,gain);
  await deny(save('receipt',JSON.stringify({status:'ok',detail:'test',gain:1000,points})));
  const report=JSON.stringify({status:'ok',detail:'verified',gain,points});
  await ok(save('receipt',report));await deny(save('receipt',report),409);
  const log=(await ok(get(operator,'&history=1&uid='+uid))).items;
  assert.equal(log.length,5);assert(log.every(x=>x.uid===uid&&x.by===operator&&x.channel===channel));
  const result={action:'report',job:log[4].id,uid,role:operator,hash,verdict:'pass'};
  if(channel==='lab'){
   assert(log[4].canReport);
   set('technical');await deny(api({...result,role:'technical'}));set(operator);
   await deny(api({...result,verdict:'fail'}),400);await deny(api({...result,uid:v}));
   await ok(api(result));await deny(api(result),409);
   set('technical');
   const catalog=(await ok(get('technical'))).items;
   assert.equal(catalog.find(x=>x.id===id).test.verdict,'pass');
   assert.equal(catalog.find(x=>x.id===alt).test,undefined);
  }else await deny(api(result));
  assert.deepEqual(log[0].points,points);assert.equal(log[0].gain,gain);
 }
 if(process.argv[2]){
  set(operator);
  const grant=await ok(act(issue));
  const secret=crypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(grant.envelope,'base64')).toString().split('|')[0];
  const actions=[];
  const server=require('node:http').createServer(async(req,res)=>{
   const parts=[];for await(const chunk of req)parts.push(chunk);
   assert.equal(req.url,'/api/board-station/oxygen/managed');
   actions.push(JSON.parse(Buffer.concat(parts)).action);
   const answer=await route.POST(new Request('http://127.0.0.1'+req.url,{method:'POST',headers:{authorization:req.headers.authorization},body:Buffer.concat(parts)}));
   res.writeHead(answer.status,Object.fromEntries(answer.headers));
   res.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const child=require('node:child_process').spawn(process.argv[2],['--arm83'],{stdio:['pipe','pipe','inherit']});
   let out='';child.stdout.on('data',v=>out+=v);
   child.stdin.end(['http',server.address().port,secret,u,issue.run].join(' ')+'\n');
   assert.equal(await new Promise(resolve=>child.on('close',resolve)),0);
   assert.equal(out.trim(),'OK');assert.deepEqual(actions,['authorize','image','receipt']);
   console.log('PASS Windows sensor client + local HTTP authorization, download, report');
  }finally{server.closeAllConnections();server.close()}
 }
 set(operator);
 for(const task of [{op:'reflash'},{op:'reflash',eraseUid:v},{op:'program',eraseUid:u}])await deny(act(issue,{task}));
 const recovery=await ticket({task:{op:'reflash',eraseUid:u}});
 await deny(recovery('image'));await deny(recovery('authorize',issue.run,v));
 const authorized=await ok(recovery());assert.equal(authorized.op,'reflash');assert.equal(authorized.eraseUid,u);
 await deny(recovery(),409);
 assert.equal(await fw.sha256(await (await recovery('image')).arrayBuffer()),hash);
 await deny(recovery('image'),409);
 await ok(recovery('receipt',JSON.stringify({status:'unknown',detail:'lost cable'})));
 const rec=(await ok(get(operator,'&history=1&uid='+u))).items[0];
 assert.equal(rec.op,'reflash');assert.equal(rec.status,'unknown');assert(!rec.canReport);
 console.log('PASS isolated recovery grant, UID, normal path separation, single-use, interrupted reflash audit');
 const open=await ticket();await ok(open());
 assert.equal((await ok(get(operator,'&history=1&uid='+u))).items[0].status,'نامشخص');
 const p=await change({...prod,role:'admin'},{id:alt});
 assert.equal(p.production.id,alt);assert.equal(p.lab.length,2);
 await change(prod,{action:'revoke',id:alt});
 await ok(open('receipt',JSON.stringify({detail:'disconnected',status:'unknown'})));
 assert.deepEqual(db0.prepare("SELECT * FROM records WHERE kind!='firmware' OR id='firmware:test'").all(),original);
 console.log('PASS isolated SQLite, roles, training, preview, HEX limits, multi-lab, production replacement, revocation, UID, replay, two sensor histories, receipts, pending and late results');
};
