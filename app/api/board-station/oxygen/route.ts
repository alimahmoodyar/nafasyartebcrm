import {bindAdminTicket,adminTicketCheck} from '@/lib/station-role-operation';
import {requireAccess,accessResponse,AccessError,checkOrigin} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';
import {boundedBody,firmwareBucket,firmwareFile} from '@/lib/firmware-storage';
import {sha256,validateIntelHex} from '@/lib/firmware';

const version='firmware:187689a8b3e2efd4d70f137c6410b61c0b9d28756edc35a75d5580b6e4c6691e';
const hash='22694124a1c5f0664da7dccce85337a80edaf6246fd07e0b6f2e27d10a0619ca';
const protocol='HN-O2-1',target='STM32F030K6',release='R2.1';
const headers={'Cache-Control':'private, no-store'};
const digest=(s:string)=>sha256(new TextEncoder().encode(s));
const denied=()=>new AccessError('مجوز آزمون سنسور تأیید نشد. اتصال را دوباره بررسی کنید.',403);
function failure(e:unknown){
 return accessResponse(e)??Response.json({error:'وضعیت سنسور دریافت نشد.'},{status:503,headers});
}
async function operator(userId:string,ticket?:string){
 if(ticket){const check=adminTicketCheck(userId,ticket);if(await storage().prepare(check.sql).bind(...check.args).first())return;}
 const local=userId.startsWith('local:');
 const found=await storage().prepare(`SELECT 1 FROM app_members m
    JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
    WHERE m.status='active' AND ${local?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
    AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId')='board-operator')`
  ).bind(local?userId.slice(6):userId).first();
 if(!found)throw denied();
}
async function access(){
 const actor=await requireAccess();
 if(actor.profileReview||actor.rolePreview||trainingContext.getStore())throw denied();
 if(actor.actingRole){if(actor.actingRole.id!=='board-operator')throw denied()}else await operator(actor.userId);
 return actor;
}
async function available(){
 const decision=await storage().prepare("SELECT after FROM access_audit WHERE action='oxygen83_policy' ORDER BY rowid DESC LIMIT 1").first<{after:string}>();
 if(!decision||!JSON.parse(decision.after).policy.lab.some((v:{id:string;hash:string})=>v.id===version&&v.hash===hash))return null;
 const file=await firmwareFile(version);
 if(!file||file.sha256!==hash||file.byte_size!==61317)return null;
 const ok=await storage().prepare(`SELECT 1 FROM records WHERE kind='firmware' AND id=?
   AND json_extract(payload,'$.board')=? AND json_extract(payload,'$.deviceModel')='O2-K6T6'
   AND json_extract(payload,'$.version')=? AND json_extract(payload,'$.name')='Oxygen Sensor LAB'`).bind(version,target,release).first();
 return ok?file:null;
}
export async function GET(){
 try{
  await access();
  return Response.json({protocol,target,release:await available()?release:null},{headers});
 }catch(e){return failure(e)}
}

// A device-only ticket. No controller orders, serials or activation codes.
export async function POST(request:Request){
 try{
  if(trainingContext.getStore())throw denied();
  let data;
  try{data=JSON.parse(new TextDecoder().decode(await boundedBody(request,4096)))}catch{throw denied()}
  const bearer=request.headers.get('authorization');
  if(bearer){
   if(request.headers.has('origin')||data?.action!=='image'||!/^Bearer [a-f0-9]{64}$/.test(bearer))throw denied();
   const key=await digest(bearer.slice(7));
   const issued=await storage().prepare("SELECT actor,after FROM access_audit WHERE id=? AND target=? AND action='oxygen_lab_issue'")
     .bind('o2-issue:'+key,version).first<{actor:string;after:string}>();
   if(!issued)throw denied();
   const grant=JSON.parse(issued.after);
   if(grant.uid!==data.uid||grant.hash!==hash||grant.expires<=Date.now())throw denied();
   await operator(issued.actor,key);
   const file=await available();
   if(!file)throw denied();
   const object=await firmwareBucket().get(file.object_key);
   if(!object)throw new AccessError('فایل سنسور در دسترس نیست.',503);
   const bytes=await object.arrayBuffer();
   if(bytes.byteLength!==file.byte_size||await sha256(bytes)!==hash)throw denied();
   validateIntelHex(new Uint8Array(bytes),file.filename);
   await operator(issued.actor,key);
   if(grant.expires<=Date.now())throw denied();
   const used=await storage().prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'oxygen_lab_download',?,?) ON CONFLICT(id) DO NOTHING RETURNING id")
    .bind('o2-sent:'+key,issued.actor,version,issued.after,new Date().toISOString()).first();
   if(!used)throw denied();
   return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream'}});
  }
  checkOrigin(request);
  const account=await access(),actor=account.userId;
  const {agent,chip}=data??{};
  if(data?.action!=='issue'||data.release!==release||data.confirmBench!==true||
    typeof agent!=='string'||!/^[89a-f][a-f0-9]{510}[13579bdf]$/.test(agent)||
    typeof chip!=='string'||!/^[a-f0-9]{24}$/.test(chip)||/^0+$|^f+$/.test(chip))throw denied();
  if(!await available())throw new AccessError('فایل آزمون سنسور در دسترس نیست.',409);
  const bytes=Uint8Array.from(agent.match(/../g)!,x=>parseInt(x,16));
  const pub=await crypto.subtle.importKey('jwk',{kty:'RSA',n:btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),e:'AQAB'},{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  const secret=await digest(crypto.randomUUID()+crypto.randomUUID());
  const envelope=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},pub,new TextEncoder().encode([secret,chip,'oxygen-r21'].join('|'))))));
  await bindAdminTicket(account,await digest(secret));
  const meta=JSON.stringify({uid:chip,hash,expires:Date.now()+90000,station:await digest(agent)});
  await storage().prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'oxygen_lab_issue',?,?)")
    .bind('o2-issue:'+await digest(secret),actor,version,meta,new Date().toISOString()).run();
  return Response.json({envelope},{headers});
 }catch(e){return failure(e)}
}
