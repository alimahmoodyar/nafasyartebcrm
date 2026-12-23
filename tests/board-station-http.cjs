// Loopback only. Exercise the compiled Windows client, no device or real account.
const assert=require('node:assert/strict'),http=require('node:http'),crypto=require('node:crypto');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const path='/api/board-station?lab=1',image=Buffer.from(':020000040800F2\n:0A000000C01F0020090000080000E6\n:00000001FF\n');
const job={body:'990002',serial:'990002',model:'SA10',board:'demo',version:'test',lab:true,protocol:'HN-SWD-2',sha256:crypto.createHash('sha256').update(image).digest('hex')};
const receipt={lab:true,recorded:true,body:job.body,code:'9900020000'};
async function test(mode,sequence,pattern){
 const actions=[];
 const server=http.createServer(async(req,res)=>{
  assert.equal(req.method,'POST');assert.equal(req.url,path);
  const bytes=[];for await(const part of req)bytes.push(part);
  const {action,body}=JSON.parse(Buffer.concat(bytes));assert.equal(body,job.body);
  actions.push(action);
  const reply=(status,type,text,extra={})=>{res.writeHead(status,{'Content-Type':type,...extra});res.end(text)};
  const redirect=(location,status=307)=>reply(status,'text/html','never-display',{Location:location,'Set-Cookie':'session=test; Path=/; HttpOnly'});
  if(action==='inspect'){
   if(mode==='session'&&!req.headers.cookie)return redirect(path);
   if(mode==='loop')return redirect('http://'+req.headers.host+path);
   if(mode==='host')return redirect('https://invalid.example'+path);
   if(mode==='query')return redirect('/api/board-station');
   if(mode==='login')return redirect('/login',302);
   if(mode==='html')return reply(200,'text/html','never-display');
   if(mode==='unauthorized')return reply(403,'application/json','{"error":"never-display"}');
   if(mode==='empty')return reply(200,'application/json','');
   if(mode==='bad')return reply(200,'application/json','{never-display');
   if(mode==='large')return reply(200,'application/json','x'.repeat(8193));
   if(mode==='mime')return reply(200,'application/jsonp','{}');
  }
  if(mode==='session')assert.equal(req.headers.cookie,'session=test');
  if(mode==='image'&&action==='image')return redirect(path);
  if(mode==='receipt'&&action==='complete'&&!req.headers.cookie)return redirect(path);
  if(mode==='session'){
   assert.equal(req.headers.accept,action==='image'?'application/octet-stream':'application/json');
   assert.match(req.headers['user-agent'],/^HamNafasStation\//);
  }
  if(action==='image')return reply(200,'Application/Octet-Stream',image);
  const data=JSON.stringify(action==='inspect'?job:receipt);
  if(mode==='gzip')return reply(200,'application/json',require('node:zlib').gzipSync(data),{'Content-Encoding':'gzip'});
  reply(200,'Application/JSON; charset=utf-8',data);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const {stdout}=await exec(process.argv[2],['--lab-http',String(server.address().port)],{timeout:10000,windowsHide:true});
  assert.doesNotMatch(stdout,/never-display|session=test|invalid.example|a{64}/);
  assert.match(stdout.trim(),pattern,mode+' received '+stdout.trim());
  assert.equal(actions.join(','),sequence,mode);
  console.log('PASS',mode,actions.join(','));
 }finally{server.close()}
}
async function eraseGrant(grant,expected){
 const uid='0102030405060708090a0b0c';
 const server=http.createServer(async(req,res)=>{
  assert.equal(req.url,'/api/board-station');
  const chunks=[];for await(const b of req)chunks.push(b);
  const data=JSON.parse(Buffer.concat(chunks));
  if(data.action==='inspect'){
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(JSON.stringify({...job,serial:'000009',body:'000009',lab:false,eraseCheckedUid:uid}));return;
  }
  assert.equal(data.action,'image');assert.equal(data.uid,uid);
  res.writeHead(200,{'Content-Type':'application/octet-stream',...(grant?{'X-HN-Unregistered-Uid':grant}:{})});res.end(image);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const {stdout}=await exec(process.argv[2],['--erase-http',String(server.address().port)],{timeout:10000,windowsHide:true});
  assert.equal(stdout.trim(),expected);
  console.log('PASS production UID download grant',expected);
 }finally{server.close()}
}
(async()=>{
 await eraseGrant('0102030405060708090a0b0c','MATCH');
 await eraseGrant('0102030405060708090a0b0d','DENY');
 await eraseGrant('','DENY');
 await test('session','inspect,inspect,image,complete',/^OK$/);
 await test('gzip','inspect,image,complete',/^OK$/);
 await test('receipt','inspect,image,complete,complete',/^OK$/);
 await test('loop','inspect,inspect,inspect',/307.*تکرار/);
 for(const mode of ['host','query'])await test(mode,'inspect',/307.*دیگر/);
 await test('login','inspect',/302/);
 await test('image','inspect,image',/فایل.*307/);
 await test('html','inspect',/سفارش.*200.*HTML/);
 await test('unauthorized','inspect',/403.*مجوز/);
 await test('empty','inspect',/خالی/);
 await test('bad','inspect',/JSON/);
 await test('large','inspect',/8192/);
 await test('mime','inspect',/نوع پاسخ/);
})().catch(err=>{console.error(err);process.exitCode=1});
