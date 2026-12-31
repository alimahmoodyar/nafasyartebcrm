'use client';
import {useEffect,useRef,useState} from 'react';
import {latinDigits} from '@/lib/persian-date';
import {CameraCodeScanner} from './camera-code-scanner';
import {listenTransfer} from './transfer-scan';
import './serial-handoff.css';

type Unit={id:string;serial:string;model:string;source?:string;revision?:number};
type Props={units:Unit[];destinations:{id:string;name:string}[];first:string;handoff?:any;onClose:(changed:boolean)=>void};
const fa=(n:number)=>n.toLocaleString('fa-IR');
export function SerialHandoff({units:initial,destinations,first,handoff,onClose}:Props){
 const [units,setUnits]=useState(initial);
 const receiving=!!handoff,action=receiving?'serial-in:'+handoff.id:'serial-out';
 const [chosen,setChosen]=useState<string[]>(handoff?.data.received||[]);
 const [dest,setDest]=useState(handoff?.data.warehouseId||(destinations.length===1?destinations[0].id:''));
 const [busy,setBusy]=useState(false),[code,setCode]=useState(''),[note,setNote]=useState(''),[error,setError]=useState('');
 const lock=useRef(false),started=useRef(false),input=useRef<HTMLInputElement>(null);
 const last=useRef({payload:'',id:''}),done=receiving&&chosen.length===units.length;
 const remaining=units.filter(x=>!chosen.includes(x.id)),listed=receiving?remaining:chosen.map(id=>units.find(x=>x.id===id)!);
 async function post(url:string,body:any){
  const payload=JSON.stringify(body);
  if(last.current.payload!==payload)last.current={payload,id:crypto.randomUUID()};
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:last.current.id,confirmed:true})});
  const result=await res.json() as any;
  if(!res.ok)throw Error(result.error||'ثبت انجام نشد.');
  window.dispatchEvent(new Event('nafasyar-tasks-changed'));
 }
 async function run(work:()=>Promise<void>){
  if(lock.current){setError('ثبت قبلی هنوز تمام نشده. این کارتن را دوباره اسکن کنید.');return}
  lock.current=true;setBusy(true);setError('');setNote('');
  try{await work()}catch(e){setError(e instanceof TypeError||e instanceof SyntaxError?'پاسخ قطعی نرسید. اتصال را بررسی کنید و همان عملیات را تکرار کنید.':(e as Error).message)}
  finally{lock.current=false;setBusy(false)}
 }
 const firstFrame=useRef(first);
 function add(raw:string,camera=false){
  if(!raw.trim())return;
  const carried=camera&&!!firstFrame.current&&chosen.some(id=>id==='device:'+firstFrame.current);
  if(camera)firstFrame.current='';
  void run(async()=>{
   let serial=latinDigits(raw.trim());
   if(!/^\d{6}$/.test(serial)){
    const r=await fetch('/api/workflow-scan?'+new URLSearchParams({code:raw.trim(),workspace:receiving?'central-store':'line-store'}),{cache:'no-store'});
    const result=await r.json() as any;
    serial=r.ok&&result.actions?.find((a:any)=>a.id===action)?.code;
   }
   let unit=units.find(x=>x.serial===serial);
   if(!unit&&!receiving&&/^\d{6}$/.test(serial)){
    const r=await fetch('/api/worker-inventory?view=serials&serial='+serial,{cache:'no-store'});
    const found=await r.json() as {lineFinished?:Unit[];error?:string};
    if(!r.ok)throw Error(found.error||'بررسی موجودی انجام نشد.');
    const extra=found.lineFinished?.find(x=>x.serial===serial);
    if(extra){unit=extra;setUnits(old=>[...old,extra])}
   }
   if(!unit)throw Error(receiving?'این سریال در انتظار دریافت این بار نیست. کارتن بعدی را اسکن کنید.':'سریال در موجودی آمادهٔ این خط نیست.');
   if(carried&&serial===first){setNote(note);return}
   if(chosen.includes(unit.id))throw Error('سریال '+serial+' قبلاً شمارش شده است.');
   if(!receiving&&chosen.length>=100)throw Error('ظرفیت این بار ۱۰۰ دستگاه است.');
   if(!receiving&&listed.length&&listed[0].source!==unit.source)throw Error('این کارتن متعلق به انبار خط دیگری است.');
   if(receiving)await post('/api/fulfillment',{mode:'receive',warehouseId:dest,handoffId:handoff.id,deviceIds:[unit.id],scannedCodes:[serial]});
   const uid=unit.id;setChosen(prev=>[...prev,uid]);setCode('');setNote(serial+(receiving?' وارد موجودی مقصد شد.':' به بار اضافه شد.'));
  });
 }
 useEffect(()=>{if(!started.current){started.current=true;if(first)add(first)}},[]);
 useEffect(()=>listenTransfer((id,serial)=>{
  if(id===action)add(serial);else setError('این سریال مربوط به این بار نیست. برای تغییر بار ابتدا فرم را ببندید.');
  return true;
 }));
 function send(){
  if(!listed.length||!dest||receiving)return;
  void run(async()=>{
   await post('/api/worker-inventory',{mode:'dispatch_finished',warehouseId:dest,items:listed.map(u=>({deviceId:u.id,revision:u.revision,scannedCode:u.serial}))});
   onClose(true);
  });
 }
 const groups=[...new Set(units.map(u=>u.model==='SA05'?'SA5':u.model))].sort().reverse();
 return <section className="serial-load" dir="rtl">
  <header><div><small>{receiving?'انبار مقصد · '+(destinations.find(d=>d.id===dest)?.name||'دریافت از خط'):'انبار خط تولید · محصول نهایی'}</small>
   <h2>{done?'دریافت بار کامل شد':receiving?'دریافت از خط تولید':'ارسال به انبار مرکزی'}</h2></div>
   <button className="btn" type="button" disabled={busy} onClick={()=>onClose(receiving)}>بستن</button></header>
  <div className="sl-models">{groups.map(m=>{
   const all=units.filter(u=>(u.model==='SA05'?'SA5':u.model)===m),n=all.filter(u=>chosen.includes(u.id)).length;
   return <div key={m}>{['SA5','SA10'].includes(m)&&<img alt="" src={'/serial-qc/model'+(m==='SA10'?10:5)+'.webp'}/>}
    <div><small>{m==='SA10'?'سوشیا ۱۰ لیتری':m==='SA5'?'سوشیا ۵ لیتری':m}</small>
     <strong>{fa(n)}{receiving?' از '+fa(all.length):' دستگاه'}</strong></div></div>
  })}</div>
  <div className="sl-count"><b>{receiving?'دریافت‌شده':'تعداد بار'} · {fa(chosen.length)}</b>
   {receiving&&<span>باقی‌مانده · {fa(remaining.length)}</span>}</div>
  {receiving?<progress max={units.length} value={chosen.length}/>:<label className="field">انبار مقصد<select disabled={busy} value={dest} onChange={e=>setDest(e.target.value)}>
   <option value="">انتخاب مقصد</option>{destinations.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
  {!done&&<><p>{receiving?'هر اسکن معتبر بلافاصله وارد موجودی مقصد می‌شود. کارتن‌های نرسیده در انتظار می‌مانند.':'کارتن‌ها را اسکن کنید. موجودی خط فقط بعد از ارسال کم می‌شود.'}</p>
   <form onSubmit={e=>{e.preventDefault();add(code);input.current?.focus()}}>
    <input ref={input} aria-label="سریال کارتن" autoComplete="off" placeholder="سریال یا کد روی کارتن" value={code} onChange={e=>setCode(e.target.value)}/>
    <button className="btn" disabled={busy||!code.trim()}>{receiving?'ثبت دریافت':'افزودن'}</button>
   </form>
   </>}
  {busy?<p role="status">در حال بررسی و ثبت…</p>:error?<p role="alert" className="notice error">{error}</p>:note?<p className="sl-ok" role="status">{note}</p>:null}
  {!done&&<CameraCodeScanner autoStart={!!first} onScan={value=>add(value,true)}/>}
  {!receiving&&<button type="button" className="btn primary" style={{width:'100%'}} disabled={busy||!dest||!listed.length} onClick={send}>ارسال به انبار · {fa(listed.length)} دستگاه</button>}
  {!!listed.length&&<><h3>{receiving?'در انتظار دریافت':'کارتن‌های این بار'}</h3>
   {listed.map(unit=><div className="sl-unit" key={unit.id}><bdi>{unit.serial}</bdi><span>{unit.model}</span>
    {!receiving&&<button className="btn" type="button" disabled={busy} onClick={()=>{setChosen(prev=>prev.filter(id=>id!==unit.id));setNote('');setError('')}}>حذف</button>}</div>)}</>}
  {done&&<button type="button" className="btn primary" onClick={()=>onClose(true)}>پایان و بازگشت</button>}
 </section>
}
