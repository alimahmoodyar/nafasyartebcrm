const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const assert=require('node:assert/strict');
const React=require('react');

let slots=[],cursor=0,effects=[],authCalls=0,loginCalls=0,registrationCalls=0;
let mounted=false,optionsFail=true,loginNeedsTap=false,registrationDenied=true,now=Date.now(),unexpected='';
const requests=[],ceremonies=[],store=new Map();let conditional=false,conditionalResolve,conditionalReject,cleanups=[];
const react={
 ...React,
 useState(initial){
  const index=cursor++;
  if(!(index in slots))slots[index]=initial;
  return [slots[index],value=>{slots[index]=typeof value==='function'?value(slots[index]):value;}];
 },
 useRef(value){const index=cursor++;return slots[index]||(slots[index]={current:value});},
 useEffect(effect){if(!mounted)effects.push(effect);},
};
const webauthn={
 browserSupportsWebAuthn:()=>true,
 platformAuthenticatorIsAvailable:async()=>true,
 browserSupportsWebAuthnAutofill:async()=>conditional,
 WebAuthnAbortService:{cancelCeremony(){conditionalReject?.(new DOMException('Aborted','AbortError'));conditionalReject=undefined;}},
 startAuthentication(options){
  ceremonies.push(options);
  if(options.useBrowserAutofill)return new Promise((resolve,reject)=>{conditionalResolve=resolve;conditionalReject=reject;});
  authCalls++;
  if(loginNeedsTap){
   loginNeedsTap=false;
   throw new Error('WebAuthn denied',{cause:new DOMException('User gesture required','NotAllowedError')});
  }
  return {id:'signed-in',authenticatorAttachment:'platform'};
 },
 startRegistration(){registrationCalls++;if(registrationDenied)throw new Error('device dialog closed',{cause:new DOMException('Denied','NotAllowedError')});return {id:'new-device'};},
};
const out={};
const source=ts.transpileModule(fs.readFileSync('components/trace/passkeys.tsx','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
}).outputText;
vm.runInNewContext(source,{
 exports:out,Error,DOMException,AbortController,Headers,setInterval:()=>1,clearInterval(){},document:{hidden:false},Date:{now:()=>now},
 require(name){
  if(name==='react')return react;
  if(name==='react/jsx-runtime')return require(name);
  if(name==='@simplewebauthn/browser')return webauthn;
  return {notifyAccountChange(){}};
 },
 window:{isSecureContext:true,location:{hostname:'test.local'},localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)}},
 async fetch(url,options){
  assert.equal(url,'/api/auth/passkeys');
  assert.equal(options.redirect,'manual');assert.equal(options.cache,'no-store');
  assert.equal(options.headers.get('Accept'),'application/json');
  const body=options.body?JSON.parse(options.body):null;
  requests.push(body?.mode||'list');
  if(unexpected==='html')return new Response('<!DOCTYPE html>',{headers:{'Content-Type':'text/html'}});
  if(unexpected==='redirect')return {type:'opaqueredirect',headers:new Headers()};
  if(unexpected==='network')throw new TypeError('Failed to fetch');
  if(unexpected==='invalid-json')return new Response('{invalid',{headers:{'Content-Type':'application/json'}});
  if(!body)return Response.json({keys:[]});
  if(body.mode==='login_options'&&optionsFail)
   return Response.json({error:'زیرساخت ورود آماده نیست.',reference:'test-incident'},{status:503});
  if(body.mode.endsWith('_options'))return Response.json({options:{challenge:'synthetic-challenge'},validForMs:300000,...(body.isolated?{attemptId:'a'.repeat(32)}:{})});
  if(body.mode==='register_verify')assert.equal(body.response.id,'new-device');
  if(body.mode==='login_verify'){assert.equal(body.attemptId,'a'.repeat(32));return Response.json(unexpected==='no-session'?{}:{loggedIn:true});}
  return Response.json({saved:true});
 },
});

const nodes=value=>Array.isArray(value)?value.flatMap(nodes):React.isValidElement(value)?[value,...nodes(value.props.children)]:[];
const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);
const button=(tree,pattern)=>{
 const found=nodes(tree).find(element=>element.type==='button'&&pattern.test(text(element)));
 assert.ok(found,pattern.toString());
 return found;
};
function render(component,props={}){cursor=0;return component(props);}
function mount(component,props={}){
 cleanups.forEach(fn=>fn?.());cleanups=[];
 slots=[];mounted=false;effects=[];
 render(component,props);mounted=true;cleanups=effects.splice(0).map(effect=>effect());
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

(async()=>{
 const loginProps={onLogin:()=>loginCalls++};
 const login=()=>render(out.PasskeyLogin,loginProps);
 mount(out.PasskeyLogin,loginProps);
 await flush();
 assert.deepEqual(requests,['login_options']);
 await button(login(),/فیس‌آیدی/).props.onClick();
 assert.equal(authCalls,0);
 assert.equal(loginCalls,0);
 assert.match(text(login()),/test-incident/);
 assert.equal(button(login(),/فیس‌آیدی/).props.disabled,false);
 for(unexpected of ['html','redirect','network','invalid-json']){
  await button(login(),/فیس‌آیدی/).props.onClick();
  assert.match(text(login()),/ارتباط با سرویس ورود.*رمز عبور/);
  assert.equal(authCalls,0,'The device must not prompt without JSON options');
 }
 unexpected='no-session';optionsFail=false;
 await button(login(),/فیس‌آیدی/).props.onClick();
 assert.equal(loginCalls,0,'A passkey response without a confirmed server session is not a login');
 unexpected='';conditional=true;requests.length=0;
 mount(out.PasskeyLogin,loginProps);
 await flush();
 assert.equal(ceremonies.at(-1).useBrowserAutofill,true);
 assert.deepEqual(requests,['login_options']);
 const modal=button(login(),/فیس‌آیدی/).props.onClick();
 assert.equal(ceremonies.at(-1).useBrowserAutofill,false,'The modal starts on the same click using a prepared challenge');
 await modal;
 assert.deepEqual(requests,['login_options','login_verify']);
 assert.equal(loginCalls,1);
 assert.equal(store.get('hamnafas-passkey-device'),'signed-in');

 requests.length=0;conditional=false;
 mount(out.PasskeyLogin,loginProps);
 await flush();
 assert.equal(ceremonies.at(-1).optionsJSON.allowCredentials[0].id,'signed-in');
 assert.equal(ceremonies.at(-1).optionsJSON.hints[0],'client-device');
 assert.deepEqual(requests,['login_options','login_verify'],'Known device starts automatically once');
 assert.equal(loginCalls,2);
 conditional=true;loginNeedsTap=true;requests.length=0;
 mount(out.PasskeyLogin,loginProps);await flush();
 assert.equal(loginCalls,2);
 assert.equal(ceremonies.at(-1).useBrowserAutofill,true,'Closing the modal falls back to native autofill');
 assert.deepEqual(requests,['login_options']);
 const cancelled=conditionalResolve;
 mount(out.PasskeyLogin,{...loginProps,paused:true});
 cancelled?.({id:'stale',authenticatorAttachment:'platform'});await flush();
 assert.deepEqual(requests,['login_options'],'Password sign-in pauses the device flow');

 requests.length=0;
 mount(out.PasskeySettings);
 const settings=()=>render(out.PasskeySettings);
 assert.equal(button(settings(),/فیس‌آیدی/).props['aria-expanded'],false);
 assert.equal(requests.length,0);
 button(settings(),/فیس‌آیدی/).props.onClick();
 const setupComponent=nodes(settings()).find(element=>typeof element.type==='function').type;
 const setup=()=>render(setupComponent);
 mount(setupComponent);
 await flush();
 nodes(setup()).find(element=>element.type==='input').props.onChange({target:{value:'fake-password'}});
 await button(setup(),/آماده‌سازی/).props.onClick();
 assert.equal(registrationCalls,0);
 assert.deepEqual(requests,['list','register_options']);
 const activation=button(setup(),/تأیید روی همین گوشی/).props.onClick();
 assert.equal(registrationCalls,1,'The explicit tap opens the device prompt immediately.');
 await activation;
 assert.deepEqual(requests,['list','register_options']);
 assert.match(text(setup()),/تأیید از گوشی دریافت نشد/);
 assert.equal(nodes(setup()).some(el=>el.type==='input'),false);
 registrationDenied=false;
 await button(setup(),/تأیید روی همین گوشی/).props.onClick();

 assert.deepEqual(requests,['list','register_options','register_verify','list']);
 assert.match(text(setup()),/ورود با گوشی فعال شد/);
 nodes(setup()).find(element=>element.type==='input').props.onChange({target:{value:'fake-password'}});
 await button(setup(),/آماده‌سازی/).props.onClick();
 now+=300001;
 await button(setup(),/تأیید روی همین گوشی/).props.onClick();
 assert.equal(registrationCalls,2);
 assert.match(text(setup()),/مهلت فعال‌سازی تمام شد/);
 assert.ok(nodes(setup()).some(el=>el.type==='input'));
 console.log('Passkey UI passed: closed settings, server error, direct confirmation tap, login retry and verified setup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
