import {AccessError} from './authorization';
import {dayAt} from './duties';
import {authenticatedStation,requireFaceEnrollment,stationHr} from './personnel-stations';
import {storage} from './storage';

const activeEmployee=`type='hr_employee' AND json_extract(data,'$.state')='active'
 AND json_extract(data,'$.start')<=? AND coalesce(nullif(json_extract(data,'$.end'),''),?)>=?`;
const distance=(a:number[],b:number[])=>Math.sqrt(a.reduce((s,x,i)=>s+(x-b[i])**2,0));

export async function stationFaces(req:Request){
 await authenticatedStation(req);
 const db=storage(),today=dayAt(),q=new URL(req.url).searchParams;
 const member=q.get('member');
 const records=`FROM attendance_faces f JOIN flow_entities e ON json_extract(e.data,'$.memberId')=f.member_id WHERE ${activeEmployee}`;
 if(member){
  const row=await db.prepare(`SELECT f.member_id id,f.revision,f.vectors,json_extract(e.data,'$.name') name ${records} AND f.member_id=?`).bind(today,today,today,member).first<{id:string;revision:number;vectors:string;name:string}>();
  if(!row)throw new AccessError('الگوی فعال این فرد پیدا نشد.',404);
  return {...row,vectors:JSON.parse(row.vectors)};
 }
 const rows=(await db.prepare(`SELECT DISTINCT f.member_id id,f.revision,json_extract(e.data,'$.name') name ${records} AND f.member_id>? ORDER BY f.member_id LIMIT 101`).bind(today,today,today,q.get('after')||'').all<{id:string;revision:number;name:string}>()).results;
 return {people:rows.slice(0,100),next:rows.length>100?rows[99].id:null};
}

export async function saveStationFace(req:Request,b:any){
 const actor=await stationHr(),{row:station,station:settings}=await authenticatedStation(req,b);
 requireFaceEnrollment(settings);
 const member=b.memberId,vectors=b.vectors,revision=b.revision;
 if(b.consent!==true||typeof member!=='string'||!member||member.length>220||!Number.isSafeInteger(revision)||revision<0||
  !Array.isArray(vectors)||vectors.length!==3||vectors.some(v=>!Array.isArray(v)||v.length!==128||v.some(x=>!Number.isFinite(x)||Math.abs(x)>2)||v.every(x=>x===0)))
  throw new AccessError('سه نمای معتبر و رضایت برای ثبت در ایستگاه‌های شرکت لازم است.',400);
 if(vectors.some(v=>vectors.some(w=>distance(v,w)>.56)))throw new AccessError('سه نما با هم همخوانی ندارند. دوباره تصویر بگیرید.',400);
 const db=storage(),day=dayAt(),now=new Date().toISOString();
 // Two concurrent captures must check duplicates against the same gallery.
 const peers=(await db.prepare('SELECT member_id,vectors,revision FROM attendance_faces').all<{member_id:string;vectors:string;revision:number}>()).results;
 for(const peer of peers){
  if(peer.member_id===member)continue;
  const other:number[][]=JSON.parse(peer.vectors);
  if(vectors.filter(v=>other.filter(w=>distance(v,w)<.50).length>=2).length>=2)throw new AccessError('این چهره قبلاً برای فرد دیگری ثبت شده است.',409);
 }
 const write=db.prepare(`INSERT INTO attendance_faces(member_id,vectors,revision,created,updated,recorded_by)
 SELECT ?,?,1,?,?,? WHERE coalesce((SELECT revision FROM attendance_faces WHERE member_id=?),0)=?
 AND (SELECT coalesce(sum(revision),0) FROM attendance_faces)=?
 AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='attendance_station' AND revision=?)
 AND EXISTS(SELECT 1 FROM flow_entities WHERE ${activeEmployee} AND json_extract(data,'$.memberId')=?)
 ON CONFLICT(member_id) DO UPDATE SET vectors=excluded.vectors,updated=excluded.updated,recorded_by=excluded.recorded_by,revision=attendance_faces.revision+1`)
 .bind(member,JSON.stringify(vectors),now,now,actor,member,revision,peers.reduce((sum,r)=>sum+r.revision,0),station.id,station.revision,day,day,day,member);
 const [result]=await db.batch([write,db.prepare(`INSERT INTO access_audit(id,actor,target,action,after,at) SELECT ?,?,?,'personnel_face_enroll',?,? WHERE changes()=1`).bind(crypto.randomUUID(),actor,member,JSON.stringify({revision:revision+1}),now)]);
 if(!result.meta.changes)throw new AccessError('فهرست یا الگوی چهره تغییر کرده است. فهرست را دوباره باز کنید.',409);
 return {enrolled:true,revision:revision+1};
}
