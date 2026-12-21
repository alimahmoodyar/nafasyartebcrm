import { AccessError,accessResponse,checkOrigin,requireAccess } from '@/lib/authorization';
import { storage } from '@/lib/storage';
import { boundedBody } from '@/lib/firmware-storage';
import { trainingContext } from '@/lib/training-context';
import { mcpActor } from '@/lib/mcp/context';
import { jobRoles } from '@/lib/permissions';
import { names } from '@/lib/model';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const id=()=>crypto.randomUUID();
const valid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
async function digest(key:string){
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
}
function assert(ok:unknown,text='این درخواست در وضعیت فعلی مجاز نیست.',status=409):asserts ok {
 if(!ok)throw new AccessError(text,status);
}
const columns='id,member,member_name,helper,helper_name,mode,state,created,invited,accepted,connected,closed,expires,ended_by,area';
type Row={id:string;member:string;member_name:string;helper:string|null;helper_name:string|null;mode:string;state:string;created:number;expires:number;closed:number|null;employee_key:string|null;manager_key:string|null};
const clean=(s:unknown,max:number)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max):'';
export async function POST(req:Request){
 try{
  assert(!trainingContext.getStore()&&!mcpActor.getStore(),'پشتیبانی فقط از حساب واقعی سامانه در دسترس است.',403);
  const db=storage(),now=Date.now();
  // Only a single-use native handoff can be redeemed without browser cookies.
  const ticket=req.headers.get('x-hn-support-pair');
  if(ticket){
   assert(valid(ticket)&&!req.headers.has('cookie')&&!req.headers.has('origin'),'مجوز اتصال معتبر نیست.',403);
   const token=await digest(ticket);
   const key=new URL(req.url).searchParams.get('side');assert(key==='viewer'||key==='host');
   const field=key+'_ticket';
   const sid=new URL(req.url).searchParams.get('id');assert(valid(sid));
   // The native password travels separately from the peer's desktop invitation.
   const change=key==='host'?",pairing_secret=hex(randomblob(16))":"";
   const condition=key==='host'?"state='invited'":"state='joining' AND pairing_secret IS NOT NULL";
   const row=await db.prepare("UPDATE support_sessions SET "+field+"=NULL"+change+" WHERE id=? AND "+field+"=? AND "+key+"_until>? AND closed IS NULL AND expires>? AND mode='control' AND "+condition+" RETURNING id,member_name,helper_name,pairing_secret")
    .bind(sid,token,now,now).first();
   assert(row,'مجوز اتصال معتبر نیست یا قبلاً استفاده شده است.',403);
   return reply(row);
  }
  checkOrigin(req);
  const actor=await requireAccess();
  assert(!actor.rolePreview&&!actor.profileReview&&!actor.mustChangePassword&&!actor.permissions.salesAgentId&&!actor.permissions.serviceAgentId,'پشتیبانی فقط برای حساب واقعی همکاران است.',403);
  let b:Record<string,string>;
  try{b=JSON.parse(new TextDecoder().decode(await boundedBody(req,36000)))}catch(e){if(e instanceof AccessError)throw e;throw new AccessError('درخواست معتبر نیست.',400)}
  assert(b&&Object.values(b).every(s=>typeof s==='string')&&valid(b.client)&&b.account===actor.userId,'حساب تغییر کرده است. صفحه را تازه کنید.',403);
  const admin=actor.isAdmin,uid=actor.userId,key=await digest(b.client),name=clean(actor.name,120)||(admin?'مدیر سامانه':'همکار');
  const action=b.action,mode=b.mode;
  const self=admin?'helper':'member';
  const fetchOpen=()=>db.prepare('SELECT '+columns+',reason,employee_key,manager_key FROM support_sessions WHERE '+self+'=? AND closed IS NULL AND expires>?').bind(uid,now).first<Row>();
  const describe=(r:Row|null)=>{
   if(!r)return null;
   const {employee_key,manager_key,...safe}=r;
   const binding=admin?manager_key:employee_key;
   return {...safe,here:!binding||binding===key};
  };
  if(action==='pulse'||action==='panel'){
   if(!admin&&action==='pulse'){
    const p=actor.permissions;
    const roles=jobRoles.filter(r=>p.roleAssignment?.roles.includes(r.id)).map(r=>r.label);
    const profile={roles,read:p.read.map(k=>names[k]),write:p.write.map(k=>names[k])};
    const version=/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(b.version||'')?b.version:null;
    await db.prepare('INSERT INTO support_presence(account,label,roles,seen,version,verified) VALUES(?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET label=excluded.label,roles=excluded.roles,seen=excluded.seen,version=excluded.version,verified=coalesce(excluded.verified,support_presence.verified) WHERE excluded.seen>=support_presence.seen')
     .bind(uid,name,JSON.stringify(profile),now,version,version?now:null).run();
   }
   const current=describe(await fetchOpen());
   const queue=admin?(await db.prepare("SELECT "+columns+",reason FROM support_sessions WHERE state='waiting' AND expires>? ORDER BY created DESC LIMIT 30").bind(now).all()).results:[];
   if(action==='pulse')return reply({current,queue,now});
   let people:unknown[]=[];
   if(admin){
    const search=clean(b.search,64);
    const list=db.prepare('SELECT account,label,seen,version,verified,roles FROM support_presence '+(search?'WHERE instr(label,?)>0 ':'')+'ORDER BY seen DESC,account LIMIT 40');
    people=(await (search?list.bind(search):list).all<{roles:string}>()).results.map(p=>({...p,profile:JSON.parse(p.roles),roles:undefined}));
   }
   const history=(await db.prepare('SELECT '+columns+' FROM support_sessions WHERE '+(admin?'':'member=? AND ')+'(closed IS NOT NULL OR expires<=?) ORDER BY created DESC LIMIT 25')
    .bind(...(admin?[now]:[uid,now])).all<Row>()).results.map(r=>r.closed?r:{...r,closed:r.expires,state:'expired'});
   return reply({current,queue,now,people,history});
  }
  if(action==='request'||action==='invite'){
   assert(admin===(action==='invite')&&['view','control'].includes(mode),'مجوز این درخواست را ندارید.',403);
   const target=admin?b.member:uid;
   assert(target&&target.length<=240&&(!admin||target!==uid));
   const emp=admin?await db.prepare('SELECT label FROM support_presence WHERE account=? AND seen>?').bind(target,now-130000).first<{label:string}>():{label:name};
   assert(emp,'همکار در حال حاضر آنلاین نیست.');
   const reason=clean(b.reason,240);assert(reason,'شرح کوتاه درخواست لازم است.',400);
   const area=clean(b.area,70);
   const purge=db.prepare("UPDATE support_sessions SET closed=expires,state='expired',employee_key=NULL,manager_key=NULL,host_ticket=NULL,viewer_ticket=NULL,pairing_secret=NULL WHERE closed IS NULL AND expires<=?").bind(now);
   const op=admin&&b.id?
    db.prepare("UPDATE support_sessions SET helper=?,helper_name=?,manager_key=?,state='invited',mode=?,invited=?,expires=? WHERE id=? AND member=? AND state='waiting' AND closed IS NULL AND expires>? RETURNING id")
     .bind(uid,name,key,mode,now,now+180000,b.id,target,now):
    db.prepare("INSERT INTO support_sessions(id,member,member_name,helper,helper_name,manager_key,mode,state,created,invited,expires,reason,area) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id")
     .bind(id(),target,emp.label,admin?uid:null,admin?name:null,admin?key:null,mode,admin?'invited':'waiting',now,admin?now:null,now+(admin?180000:900000),reason,area);
   const res=await db.batch([purge,db.prepare('DELETE FROM support_signals WHERE expires<=?').bind(now),op]);
   assert(res[2].results.length,'درخواست قبلاً رسیدگی شده است.');
   return reply({current:describe(await fetchOpen())});
  }
  assert(valid(b.id));
  const r=await db.prepare('SELECT '+columns+',reason,employee_key,manager_key FROM support_sessions WHERE id=?').bind(b.id).first<Row>();
  assert(r&&(admin?r.helper===uid:r.member===uid),'این جلسه متعلق به شما نیست.',403);
  assert(!r.closed&&r.expires>now,'این جلسه به پایان رسیده است.',410);
  const bound=admin?r.manager_key:r.employee_key;
  const result=async(sql:string,...args:(string|number|null)[])=>{
   const changed=await db.prepare('UPDATE support_sessions SET '+sql+' WHERE id=? AND state=? AND closed IS NULL AND expires>? RETURNING id').bind(...args,r.id,r.state,now).first();
   assert(changed,'وضعیت جلسه تغییر کرده است.');
  };
  if(action==='end'||action==='decline'){
   assert(action==='end'||(!admin&&r.state==='invited'));
   await result('state=?,closed=?,ended_by=?,employee_key=NULL,manager_key=NULL,host_ticket=NULL,viewer_ticket=NULL,pairing_secret=NULL',action==='end'?'ended':'declined',now,self);
   return reply({closed:true});
  }
  assert(!bound||bound===key,'این جلسه در پنجرهٔ دیگری باز است.',403);
  if(action==='pair'){
   assert(r.mode==='control'&&(admin?r.state==='joining':r.state==='invited'));
   const which=admin?'viewer':'host',code=id();
   if(admin)await result(which+'_ticket=?,'+which+'_until=?',await digest(code),now+30000);
   else assert(await db.prepare("UPDATE support_sessions SET host_ticket=?,host_until=?,employee_key=? WHERE id=? AND state='invited' AND employee_key IS NULL AND expires>? RETURNING id").bind(await digest(code),now+30000,key,r.id,now).first());
   return reply({ticket:code});
  }
  if(action==='offer'||action==='answer'){
   assert(b.sdp?.startsWith('v=0')&&b.sdp.length<=30000,'مشخصات اتصال معتبر نیست.',400);
   if(action==='offer'){
    assert(!admin&&r.state==='invited');
    const changed=await db.batch([
     db.prepare("UPDATE support_sessions SET state='joining',employee_key=?,accepted=?,expires=?,host_ticket=NULL WHERE id=? AND state='invited' AND closed IS NULL AND expires>? RETURNING id").bind(key,now,now+60000,r.id,now),
     db.prepare("INSERT OR IGNORE INTO support_signals(session,offer,expires) SELECT id,?,? FROM support_sessions WHERE id=? AND state='joining' AND employee_key=?").bind(b.sdp,now+60000,r.id,key)
    ]);
    assert(changed[0].results.length);
   }else{
    assert(admin&&r.state==='joining');
    assert(await db.prepare("UPDATE support_signals SET answer=? WHERE session=? AND answer IS NULL AND expires>? RETURNING session").bind(b.sdp,r.id,now).first());
   }
   return reply({ok:true});
  }
  if(action==='sync'){
   const signal=r.state==='joining'?await db.prepare('SELECT '+(admin?'offer':'answer')+' AS sdp FROM support_signals WHERE session=? AND expires>?').bind(r.id,now).first<{sdp:string}>():null;
   return reply({current:describe(r),sdp:signal?.sdp||null});
  }
  if(action==='connected'){
   assert(!admin&&r.state==='joining');
   const res=await db.batch([
    db.prepare("UPDATE support_sessions SET connected=?,expires=?,state='active',viewer_ticket=NULL,pairing_secret=NULL WHERE id=? AND state='joining' AND closed IS NULL AND expires>? AND EXISTS(SELECT 1 FROM support_signals WHERE session=? AND answer IS NOT NULL) RETURNING id").bind(now,now+3600000,r.id,now,r.id),
    db.prepare("DELETE FROM support_signals WHERE session=? AND EXISTS(SELECT 1 FROM support_sessions WHERE id=? AND state='active')").bind(r.id,r.id)
   ]);
   assert(res[0].results.length);return reply({ok:true});
  }
  throw new AccessError('درخواست ناشناخته است.',400);
 }catch(e){
  const res=accessResponse(e);if(res)return res;
  const message=String(e);
  if(/UNIQUE constraint failed: support_sessions\.(member|helper)/i.test(message))return reply({error:'یک درخواست باز وجود دارد. ابتدا همان را بررسی کنید.'},409);
  return reply({error:/no such table: .*support_/i.test(message)?'به‌روزرسانی ۰۰۴۹ پشتیبانی روی سرور لازم است.':'ارتباط با بخش پشتیبانی برقرار نشد.'},503);
 }
}
