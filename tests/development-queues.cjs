const assert=require('node:assert/strict');
const {user,admin,fields,post,get,catalog,base}=require('./development.cjs');
(async()=>{
 const b=user('different-person');
 // A requester's pending, testing and closed groups use the entire personal history.
 const viewer=user('queue-reader');
 const expected={pending:['new','reviewing','planned','in_progress','changes_requested'],waiting:['needs_info','ready_test','done'],closed:['closed']};
 for(const state of [...Object.values(expected).flat(),'declined']){
  const created=await post(viewer,{mode:'create',...fields,title:'queue '+state});
  assert.equal(created.status,200);
  if(state!=='new')assert.equal((await post(admin,{mode:'review',requestId:created.data.requestId,state,revision:1,note:'status'})).status,200);
 }
 for(const [queue,states] of Object.entries(expected)){
  const result=(await get(viewer,'queue='+queue)).data;
  assert.equal(result.summary.total,10);
  assert.equal(result.summary[queue],states.length);
  assert.deepEqual(result.requests.map(r=>r.data.state).sort(),[...states].sort());
  const tool=await catalog.executeTool('get_development_requests',{queue},base,{user:viewer,scope:'read',tokenId:null});
  assert.equal(tool.total,states.length);
 }
 assert.equal((await get(viewer,'view=panel')).data.total,10);
 assert.equal((await get(admin,'view=panel')).data.total,(await get(admin,'queue=inbox')).data.total);
 assert.equal((await get(admin,'queue=pending')).status,400);
 // Pagination and count restricted at SQL level, with stable ordering and independent copies per requester.
 for(let i=0;i<52;i++)assert.equal((await post(b,{mode:'create',...fields,title:'Bob '+i})).status,200);
 const bp=(await get(b)).data;assert.equal(bp.total,52);assert.equal(bp.summary.pending,52);
 const filtered=(await get(b,'queue=pending&query=Bob%2051')).data;
 assert.equal(filtered.summary.pending,52);assert.equal(filtered.total,1);assert.equal(bp.requests.length,50);assert.equal(bp.nextOffset,50);const bp2=(await get(b,'offset=50')).data;assert.equal(bp2.requests.length,2);assert.equal(bp2.nextOffset,null);assert.equal(new Set([...bp.requests,...bp2.requests].map(r=>r.id)).size,52);
 assert.equal((await get(b,'state=planned')).data.total,0);assert.equal((await get(b,'offset=NaN')).status,400);
 assert.equal((await get(viewer,'requestId='+bp.requests[0].id)).status,404);
 assert.equal((await get(viewer,'queue=all&query=Bob')).data.total,0);
 console.log('PASS development queues: all statuses, filters, requester isolation, admin, pagination, counts, MCP');
})().catch(e=>{console.error(e);process.exitCode=1});
