// Offline service HTTP checks. No station service, USB, firmware or server credentials.
const assert=require('node:assert/strict'),http=require('node:http');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const path='/api/board-station/oxygen/managed';
async function test(mode,sequence,pattern){
 const actions=[],cookie='session=fixture';
 let invalid;
 const server=http.createServer(async(req,res)=>{
  try{
   assert.equal(req.url,path);assert.equal(req.method,'POST');
   assert.equal(req.headers.authorization,'Bearer '+'a'.repeat(64));
   let data='';for await(const chunk of req)data+=chunk;
   const {action}=JSON.parse(data);
   actions.push(action);
   const send=(code,body,headers={})=>{res.writeHead(code,{'Content-Type':'application/json',...headers});res.end(body)};
   const normal=()=>action==='authorize'?send(200,'{}'):send(200,'fake-image',{'Content-Type':'application/octet-stream'});
   if(mode==='direct')return normal();
   if(actions.length===1){
    if(mode==='network')return req.socket.destroy();
    if(mode==='html')return send(200,'secret-page',{'Content-Type':'text/html'});
    if(mode==='denied')return send(403,'secret-page');
    if(mode==='badjson')return send(200,'secret-page');
    const location=mode==='foreign'?'https://other.invalid'+path:mode==='query'?path+'?alt=1':mode==='absolute'?'http://127.0.0.1:'+server.address().port+path:path;
    return send(mode==='login'?302:307,'secret-page',{Location:location,...(mode==='missing'?{}:{'Set-Cookie':cookie+'; Path=/; HttpOnly'})});
   }
   assert.equal(req.headers.cookie,cookie);
   if(mode==='loop'||mode==='image'&&action==='image')return send(307,'secret-page',{Location:path,'Set-Cookie':cookie+'; Path=/'});
   if(mode==='conflict')return send(409,'secret-page');
   return normal();
  }catch(e){invalid=e;res.destroy()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const {stdout}=await exec(process.argv[2],['--gateway213',String(server.address().port)],{windowsHide:true,timeout:14000});
  if(invalid)throw invalid;
  assert.equal(actions.join(','),sequence,mode);
  assert.doesNotMatch(stdout,/secret-page|session=|other.invalid|a{64}/);
  assert.match(stdout.trim(),pattern,mode+' '+stdout.slice(0,160));
  console.log('PASS',mode,sequence);
 }finally{server.close()}
}
(async()=>{
 await test('direct','authorize,image',/^OK$/);
 for(const mode of ['session','absolute'])await test(mode,'authorize,authorize,image',/^OK$/);
 for(const mode of ['foreign','query','missing'])await test(mode,'authorize',/مجوز سنسور.*307/);
 await test('login','authorize',/302/);
 await test('loop','authorize,authorize',/307/);
 await test('image','authorize,authorize,image',/دریافت فایل.*307/);
 await test('conflict','authorize,authorize',/409/);
 await test('denied','authorize',/403/);
 await test('badjson','authorize',/JSON/);
 await test('html','authorize',/HTML/);
 await test('network','authorize',/مجوز سنسور/);
})().catch(err=>{console.error(err);process.exitCode=1});
