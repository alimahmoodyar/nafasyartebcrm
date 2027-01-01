'use client';
import {useRef,useState} from 'react';

import {CameraCodeScanner} from './camera-code-scanner';
import {missionLabelItems,normalizeTransportScan} from '@/lib/transport-scan-contract';
export type CartonSerial={deviceId:string;serial:string;model:string};
export function CartonSerials({items,selected,onChange,limit,manual=true,camera=false,disabled=false,missionId}:{missionId?:string;items:CartonSerial[];selected:string[];onChange:(ids:string[])=>void;limit?:number;manual?:boolean;camera?:boolean;disabled?:boolean}){
 const [code,setCode]=useState(''),[error,setError]=useState('');
 const latest=useRef(selected);latest.current=selected;
 const chosen=new Set(selected);
 const searchable=manual&&limit!==undefined;
 const searching=searchable&&!!code.trim();
 const query=searching?normalizeTransportScan(code):'';
 const models=new Map<string,{rows:CartonSerial[];marked:number}>();
 let results=0,exact=0;
 for(const item of items){
  const model=item.model||'مدل ثبت‌نشده';
  let group=models.get(model);
  if(!group){group={rows:[],marked:0};models.set(model,group)}
  if(chosen.has(item.deviceId))group.marked++;
  if(searching){
   const serial=normalizeTransportScan(item.serial);
   if(!query||!serial.includes(query))continue;
   if(serial===query)exact++;
  }
  group.rows.push(item);
  results++;
 }
 const resolving=useRef(false);
 async function scan(value=code){
  if(disabled||resolving.current)return;
  if(missionId&&/^(NAFASYAR-(SHIP|DEVICE)\/1:|https?:)/i.test(value.trim())){
   resolving.current=true;
   try{
    const rows=await missionLabelItems(missionId,value);
    const ids=rows.filter(r=>items.some(i=>i.deviceId===r.deviceId&&i.serial===r.serial)&&!latest.current.includes(r.deviceId)).map(r=>r.deviceId);
    if(!ids.length)throw Error('این برچسب سریال دریافت‌نشده‌ای در این فهرست ندارد.');
    const next=[...latest.current,...ids];latest.current=next;onChange(next);setCode('');setError('');
   }catch(e){setError((e as Error).message)}finally{resolving.current=false}
   return;
  }
  const serial=normalizeTransportScan(value);
  const matches=items.filter(row=>normalizeTransportScan(row.serial)===serial);
  const item=matches.length===1?matches[0]:undefined;
  if(!item){setError('این سریال در فهرست این حواله نیست.');return;}
  if(latest.current.includes(item.deviceId)){setError('این سریال قبلاً علامت خورده است.');return;}
  if(limit&&latest.current.length>=limit){setError('تعداد حواله تکمیل شده است. برای تغییر، اول تیک یک سریال را بردارید.');return;}
  const next=[...latest.current,item.deviceId];latest.current=next;onChange(next);setCode('');setError('');
 }
 return <section className="flow-card" style={{gridColumn:'1 / -1'}}>
  {camera&&<CameraCodeScanner onScan={scan} disabled={disabled}/>}
  <label className="field">{searchable?'جست‌وجو یا اسکن سریال کارتن':'اسکن سریال کارتن'}
   <input type={searchable?'search':'text'} placeholder={searchable?'تمام یا بخشی از سریال را وارد کن':undefined}
    disabled={disabled} maxLength={3000} dir="ltr" autoComplete="off" value={code}
    onFocus={searchable?e=>e.currentTarget.select():undefined}
    onChange={e=>{setCode(e.target.value);setError('')}}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){
     e.preventDefault();
     if(searching&&results&&exact!==1)return;
     if(code.trim())scan();
    }}}/>
  </label>
  <button type="button" className="btn" disabled={disabled||!code.trim()||searching&&exact!==1} onClick={()=>scan()}>افزودن سریال اسکن‌شده</button>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {searching&&!error&&<p role="status">{results
   ?results.toLocaleString('fa-IR')+' نتیجه · سریال موردنظر را تیک بزن.'
   :'سریالی با این مشخصات در موجودی قابل انتخاب این حواله پیدا نشد.'}</p>}
  {[...models].map(([model,{rows,marked}])=>{
   if(!rows.length)return null;
   return <fieldset key={model} style={limit?{maxHeight:208,overflowY:"auto",minWidth:0}:undefined}><legend>{model} · {marked.toLocaleString('fa-IR')} از {(limit??rows.length).toLocaleString('fa-IR')}</legend>
    {manual&&!limit&&<button data-pair-open="carton-serials:7e2cc4bfa8a4" type="button" className="btn" disabled={disabled} onClick={()=>onChange(marked===rows.length?selected.filter(id=>!rows.some(row=>row.deviceId===id)):[...new Set([...selected,...rows.map(row=>row.deviceId)])])}>{marked===rows.length?'برداشتن تیک‌های این مدل':'انتخاب همهٔ سریال‌های این مدل'}</button>}
    {rows.map(row=><label className="flow-check" key={row.deviceId}><input type="checkbox" checked={chosen.has(row.deviceId)} disabled={disabled||!manual||!!limit&&selected.length>=limit&&!chosen.has(row.deviceId)} onChange={e=>{setError("");onChange(e.target.checked?[...selected,row.deviceId]:selected.filter(id=>id!==row.deviceId))}}/><bdi>{row.serial}</bdi></label>)}
   </fieldset>;
  })}
 </section>;
}
