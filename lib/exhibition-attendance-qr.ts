import {AccessError} from './authorization';
import {dayAt} from './duties';
import {storage} from './storage';

type Action='field_start'|'field_end';
type IssuedCode={hash:string;expiresAt:number};
type StoredCode=IssuedCode&{day:string;eventRevision:number;previous?:IssuedCode[]};
const prefix='nafasyar-booth-attendance:';
const ttl=45_000;
const key=(eventId:string,action:Action)=>'booth-attendance-qr:'+eventId+':'+action;
const fail=()=>{throw new AccessError('کد حضور منقضی یا مربوط به رویداد یا مرحلهٔ دیگری است. کد تازه را اسکن کنید.',409);};
async function digest(code:string){
 const buffer=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
 return Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function issueBoothAttendanceQr(eventId:string,eventRevision:number,action:unknown){
 if(action!=='field_start'&&action!=='field_end')throw new AccessError('نوع ثبت حضور معتبر نیست.',400);
 const code=prefix+crypto.randomUUID();
 const now=new Date(),expiresAt=now.getTime()+ttl;
 const data={hash:await digest(code),expiresAt,day:dayAt(now),eventRevision};
 await storage().prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
  VALUES(?,'booth_attendance_qr',?,1,?,?)
  ON CONFLICT(id) DO UPDATE SET
    data=json_set(excluded.data,'$.previous',json(CASE
      WHEN json_extract(flow_entities.data,'$.eventRevision')=json_extract(excluded.data,'$.eventRevision')
       AND json_extract(flow_entities.data,'$.day')=json_extract(excluded.data,'$.day')
      THEN (SELECT json_group_array(json(value)) FROM (
        SELECT value FROM json_each(json_insert(COALESCE(json_extract(flow_entities.data,'$.previous'),'[]'),'$[#]',
          json_object('hash',json_extract(flow_entities.data,'$.hash'),'expiresAt',json_extract(flow_entities.data,'$.expiresAt'))))
        WHERE json_extract(value,'$.expiresAt')>? ORDER BY json_extract(value,'$.expiresAt') DESC,key DESC LIMIT 31
      )) ELSE '[]' END)),
    revision=flow_entities.revision+1,updated=excluded.updated
  WHERE flow_entities.type='booth_attendance_qr'`).bind(key(eventId,action),JSON.stringify(data),now.toISOString(),now.toISOString(),now.getTime()).run();
 return {code,expiresAt};
}

export async function boothAttendanceQrEvidence(eventId:string|undefined,memberId:string,action:Action,code:unknown,at:string){
 if(!eventId||typeof code!=='string'||!code.startsWith(prefix)||!/^[-a-f0-9]{36}$/.test(code.slice(prefix.length)))return fail();
 const db=storage();
 const [row,event]=await Promise.all([
  db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='booth_attendance_qr'").bind(key(eventId,action)).first<{data:string}>(),
  db.prepare("SELECT revision,data FROM flow_entities WHERE id=? AND type='booth_event'").bind(eventId).first<{revision:number;data:string}>(),
 ]);
 const data:StoredCode|null=row&&JSON.parse(row.data);
 const day=dayAt(new Date(at)),booth=event&&JSON.parse(event.data);
 if(!data||!event||!booth||day<booth.start||day>booth.end||
    memberId!==booth.manager&&!booth.team.includes(memberId)||data.eventRevision!==event.revision||data.day!==day)return fail();
 const hash=await digest(code),time=Date.parse(at);
 if(![data,...(data.previous??[])].some(token=>token.hash===hash&&token.expiresAt>time))return fail();
 return {point:{at,match:'qr' as const},revision:event.revision};
}
