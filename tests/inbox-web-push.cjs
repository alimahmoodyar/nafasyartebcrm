const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const {createECDH,randomBytes}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const webPush=require('web-push');
const sql=new DatabaseSync(':memory:');
sql.exec('CREATE TABLE flow_entities(id TEXT PRIMARY KEY,type TEXT,data TEXT,revision INTEGER,created TEXT,updated TEXT)');
const db={prepare(query){let args=[];return {
 bind(...values){args=values;return this;},
 async run(){return sql.prepare(query).run(...args);},
 async all(){return {results:sql.prepare(query).all(...args)};},
};}};
const pair=webPush.generateVAPIDKeys();
const env={INBOX_PUSH_PUBLIC_KEY:pair.publicKey,INBOX_PUSH_PRIVATE_KEY:pair.privateKey,INBOX_PUSH_SUBJECT:'mailto:ops@example.org'};
class AccessError extends Error{constructor(message,status){super(message);this.status=status;}}
const requests=[];
let transportStatus=201;
let queued;
const exportsObject={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/inbox-web-push.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
}).outputText,{exports:exportsObject,require(name){
 if(name==='cloudflare:workers')return {env};
 if(name==='next/server')return {after:callback=>{queued=callback;}};
 if(name==='./authorization')return {AccessError};
 if(name==='./storage')return {storage:()=>db};
 return require(name);
},URL,TextEncoder,Uint8Array,AbortSignal,crypto:globalThis.crypto,atob,fetch:async(url,options)=>{
 requests.push({url,options});
 return {status:transportStatus};
}});
const {notifyInboxRecipient,registerInboxPush,scheduleInboxRecipientNotification,unregisterInboxPush}=exportsObject;
function device(endpoint){
 const publicKey=createECDH('prime256v1').generateKeys();
 return {endpoint,keys:{auth:randomBytes(16).toString('base64url'),p256dh:publicKey.toString('base64url')}};
}
(async()=>{
 const alice=device('https://fcm.googleapis.com/fcm/send/test-alice');
 const bob=device('https://web.push.apple.com/test-bob');
 await assert.rejects(registerInboxPush('bob','account-bob',device('https://example.test/invalid')),error=>error.status===400);
 await registerInboxPush('alice','account-alice',alice);
 await registerInboxPush('bob','account-bob',bob);
 await unregisterInboxPush('alice',bob.endpoint);
 const direct={kind:'message',recipientType:'person',sender:'alice',recipientId:'bob'};
 await scheduleInboxRecipientNotification(direct,'alice');
 assert.equal(requests.length,0,'notification does not hold the message response');
 await queued();
 assert.equal(requests.length,1);
 assert.equal(requests[0].url,bob.endpoint);
 assert.equal(requests[0].options.redirect,'error');
 assert.equal(requests[0].options.headers['Content-Encoding'],'aes128gcm');
 assert.doesNotMatch(Buffer.from(requests[0].options.body).toString('utf8'),/account-bob/);
 await notifyInboxRecipient({...direct,kind:'request'},'alice');
 assert.equal(requests.length,1);
 transportStatus=410;
 await notifyInboxRecipient(direct,'alice');
 await notifyInboxRecipient(direct,'alice');
 assert.equal(requests.length,2,'expired subscription is removed');
 await unregisterInboxPush('alice',alice.endpoint);
 await notifyInboxRecipient(direct,'bob');
 assert.equal(requests.length,2);
 console.log('PASS Web Push recipient isolation, encrypted delivery, endpoint restrictions, expiry and opt-out.');
})().catch(error=>{console.error(error);process.exit(1);});
