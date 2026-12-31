// HN_LAB_D1=1 node tests/board-station.cjs
// D1 enforces compound SELECT limits that node:sqlite alone does not.
const assert=require('node:assert/strict');
const {Miniflare}=require(require.resolve('miniflare',{paths:[require.resolve('wrangler')]}));
module.exports=async function testLabD1({db0,db,rules,post,agent,unwrap,image,sha,fw}){
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local")}}',d1Databases:{DB:'board-lab-fixture'}});
 const prepare=db.prepare;
 try{
  const local=await mf.getD1Database('DB');
  // Copy only the in-memory fixture, with the migrated lab constraints and triggers.
  for(const name of ['app_members','flow_entities','app_identity','access_audit','records','firmware_files','serial_runs','serial_reservations','service_activations','inventory_operations','board_station_jobs','board_station_lab','board_station_policy','reset_control']){
   await local.prepare(db0.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(name).sql).run();
   for(const row of db0.prepare('SELECT * FROM '+name).all()){
    await local.prepare('INSERT INTO '+name+' VALUES('+Object.keys(row).map(()=>'?').join(',')+')').bind(...Object.values(row)).run();
   }
  }
  for(const {sql} of db0.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='board_station_lab' AND type IN ('trigger','index') AND sql IS NOT NULL").all())await local.prepare(sql).run();
  db.prepare=sql=>local.prepare(sql);
  const write=(sql,...args)=>local.prepare(sql).bind(...args).run();
  const rows=async table=>(await local.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
  const snapshot=()=>Promise.all(['board_station_jobs','board_station_policy','serial_reservations','service_activations','inventory_operations'].map(rows));
  const lab=(data,key)=>post(data,key,'?role=board-operator&lab=1');
  const op=(id,kind,data)=>write("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,'tester','now',1)",id,kind,JSON.stringify(data));
  const entries=require('../lib/board-station-lab.json').filter(v=>v.adminOnly&&['SA5','SA10'].includes(v.deviceModel));
  assert.deepEqual(entries.map(v=>v.deviceModel).sort(),['SA10','SA5']);
  for(const entry of entries){
   const {deviceModel:model,productId:product,versionId:trial,board}=entry;
   // Same identifiers and catalog flags, isolated test bytes only.
   rules.labReleases.push({...entry,sha256:sha});
   for(const [id,kind,data] of [[product,'product',{model,name:'Test'}],[trial,'firmware',{name:'Lab',version:'Fixture',board,deviceModel:model}]]){
    await write("INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,'now')",id,kind,JSON.stringify(data));
   }
   await write("INSERT INTO firmware_files VALUES(?,?, 'test.hex',?,?,'now','fixture')",trial,model,image.length,sha);
   await op('board-trials:'+product,'board_trials',{ids:[trial],revision:1});
   const chip=(model==='SA5'?'51':'a1').repeat(12);
   const request=(uid=chip,extra={})=>lab({action:'issue',chip:uid,memory:'erase',product,trial,agent,catalog:model==='SA5'?'models':'1',...extra});
   async function issueLab(uid=chip,extra={}){
    const res=await request(uid,extra),json=await res.json();
    assert.equal(res.status,200,model+' '+json.error);
    const t=unwrap(json,uid,extra.memory||'erase');
    assert.match(t.body,/^99\d{4}$/);
    return {body:t.body,act:(action,fields={})=>lab({action,uid,body:t.body,sha256:sha,...fields},t.secret)};
   }
   async function cycle(state,uid){
    const prior=await rows('board_station_lab'),original=await snapshot();
    const t=await issueLab(uid);
    assert.equal((await(await t.act('inspect')).json()).target,model);
    const file=await t.act('image');
    assert.equal(file.status,200);assert.equal(file.headers.get('X-HN-Lab-Erase-Uid'),uid);
    assert.equal(await fw.sha256(await file.arrayBuffer()),sha);
    assert.equal((await t.act('image')).status,409);
    const tail=String(BigInt('0x'+uid)%1000n).padStart(3,'0');
    const code=Array.from({length:10},(_,i)=>t.body+tail+i).find(c=>rules.matchesBoard(t.body,uid,c));
    const receipt=await(await t.act('complete',{code})).json();
    assert.ok(receipt.lab&&receipt.recorded&&receipt.body===t.body);
    const after=await rows('board_station_lab');
    assert.equal(after.length,prior.length+1);assert.deepEqual(after.slice(0,-1),prior);
    assert.deepEqual(await snapshot(),original);
    console.log('PASS D1',model,state,t.body);
   }
   await cycle('blank',chip);
   await cycle('prior lab receipt',chip);
   const old='bf'+chip.slice(2);
   await op('board-erase:'+old,'board_erase_hold',{body:'123987'});
   await cycle('previously written without production success',old);
   const originalPrepare=db.prepare;
   for(const stage of ['guard','issue','image','receipt']){
    const t=stage==='image'||stage==='receipt'?await issueLab(chip):null;
    if(stage==='receipt')assert.equal((await t.act('image')).status,200);
    const prior=await rows('board_station_lab');
    const target={guard:"SELECT 'registered' reason",issue:'INSERT INTO board_station_lab(',image:'UPDATE OR IGNORE board_station_lab',receipt:'UPDATE board_station_lab SET code='}[stage];
    db.prepare=sql=>{
     if(sql.includes(target))throw Error('D1_ERROR: test-only confidential trace');
     return originalPrepare(sql);
    };
    try{
     const tail=String(BigInt('0x'+chip)%1000n).padStart(3,'0');
     const code=t&&Array.from({length:10},(_,i)=>t.body+tail+i).find(c=>rules.matchesBoard(t.body,chip,c));
     const r=t?await t.act(stage==='receipt'?'complete':'image',{code}):await request();
     const result=await r.json();
     assert.equal(r.status,503);assert.equal(result.stage,stage);
     assert.doesNotMatch(result.error,/confidential|D1_ERROR|نتیجهٔ درخواست ایستگاه مشخص نیست/);
     assert.match(result.error,{guard:/سریال آزمایشی صادر نشد و برد پاک نشد/,issue:/ثبت سریال آزمایشی در سرور قطعی نیست/,image:/فایل آزمایشی/,receipt:/پروگرام را تکرار نکنید/}[stage]);
     assert.deepEqual(await rows('board_station_lab'),prior);
     if(stage==='receipt'){
      db.prepare=originalPrepare;
      assert.equal((await t.act('complete',{code})).status,200);
     }
    }finally{db.prepare=originalPrepare}
   }
   // A write may have committed when the DB response is lost. No retry or second serial.
   const prior=await rows('board_station_lab');
   try{
    db.prepare=sql=>sql.includes('INSERT INTO board_station_lab(')?{
     bind:(...values)=>({async first(){
      await originalPrepare(sql).bind(...values).first();
      throw Error('lost acknowledgement');
     }})
    }:originalPrepare(sql);
    const lost=await request(chip,{retryLab:'1'});
    assert.equal(lost.status,503);
    assert.match((await lost.json()).error,/ثبت سریال آزمایشی در سرور قطعی نیست/);
    const after=await rows('board_station_lab');
    assert.equal(after.length,prior.length+1);assert.deepEqual(after.slice(0,-1),prior);
    assert.equal(after.at(-1).delivered_at,null);assert.equal(after.at(-1).uid,null);
   }finally{db.prepare=originalPrepare}
   console.log('PASS D1',model,'guard, issue before/after commit, delivery and receipt faults');
   const kept=await issueLab(chip,{memory:'keep'});
   assert.equal((await kept.act('image')).status,409);
   const before=await issueLab(chip);
   await op('board-previous:'+model,'board_previous',{uid:chip,body:'123987'});
   for(const r of [await request(),await before.act('image')]){
    assert.equal(r.status,409);assert.equal(r.headers.get('X-HN-Lab-Stop'),'registered');
    assert.equal(r.headers.get('X-HN-Lab-Serial'),'123987');
    assert.equal(r.headers.get('X-HN-Lab-Erase-Uid'),null);
   }
   await op('board-swap:'+model,'board_exchange',{uid:old,body:'123999',state:'approved'});
   assert.equal((await request(old)).headers.get('X-HN-Lab-Stop'),'active');
   const reserved='cc'+chip.slice(2);
   const early=await issueLab(reserved,{memory:'keep'});
   await op('board-swap:keep-'+model,'board_exchange',{uid:reserved,body:'123997',state:'approved'});
   assert.equal((await request(reserved,{memory:'keep'})).status,409);
   assert.equal((await early.act('image')).status,409);
   console.log('PASS D1',model,'keep, archived production, race and active exchange');
  }
 }finally{db.prepare=prepare;await mf.dispose()}
};
