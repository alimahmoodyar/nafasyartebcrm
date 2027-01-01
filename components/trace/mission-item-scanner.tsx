'use client';
import {useRef,useState} from 'react';
import {CameraCodeScanner} from './camera-code-scanner';
import {missionLabelItems,transportScanMatches,type TransportScanItem} from '@/lib/transport-scan-contract';
export function MissionItemScanner({items,codes,onChange,disabled=false,missionId}:{missionId?:string;items:TransportScanItem[];codes:string[];onChange:(codes:string[])=>void;disabled?:boolean}){
 const [code,setCode]=useState(''),[error,setError]=useState('');const current=useRef(codes);current.current=codes;
 const resolving=useRef(false);
 async function add(raw:string){if(disabled||resolving.current)return;
 if(missionId&&/^(NAFASYAR-(SHIP|DEVICE)\/1:|https?:)/i.test(raw.trim())){
  resolving.current=true;setError('');
  try{
   const found=await missionLabelItems(missionId,raw);
   const next=[...current.current];
   for(const row of found){
    const indices=transportScanMatches(items,row.serial);
    if(indices.length!==1||items[indices[0]].deviceId!==row.deviceId)throw Error('این کالا مربوط به مرحلهٔ جاری نیست.');
    if(!next.some(v=>transportScanMatches(items,v).includes(indices[0])))next.push(row.serial);
   }
   if(next.length===current.current.length)throw Error('این برچسب قبلاً تطبیق داده شده است.');
   if(next.length>100)throw Error('حداکثر ۱۰۰ قلم در هر نوبت قابل تطبیق است.');
   current.current=next;onChange(next);setCode('');
  }catch(e){setError((e as Error).message)}finally{resolving.current=false}
  return;
 }
 if(current.current.length>=100){setError('حداکثر ۱۰۰ قلم در هر نوبت قابل تطبیق است.');return;}const matches=transportScanMatches(items,raw);if(matches.length!==1){setError(matches.length?'این کد به چند قلم می‌خورد؛ سریال یا بچ دقیق را اسکن کنید.':'این کد در فهرست این مأموریت نیست.');return}if(current.current.some(value=>transportScanMatches(items,value).includes(matches[0]))){setError('این قلم قبلاً به فهرست اضافه شده است.');return}const next=[...current.current,raw];current.current=next;onChange(next);setCode('');setError('')}
 return <section className="flow-card wide"><h4>تطبیق کالاهای این مأموریت</h4><CameraCodeScanner onScan={add} disabled={disabled}/><label className="field">ورود دستی سریال، کد کالا یا بچ<input value={code} disabled={disabled} dir="ltr" onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(code.trim())add(code)}}}/></label><button type="button" className="btn" disabled={disabled||!code.trim()} onClick={()=>add(code)}>افزودن به فهرست</button>{error&&<p role="alert" className="notice error">{error}</p>}<p className="subtle">تعداد، مقدار درج‌شده در مأموریت است؛ اسکن تکراری تعداد را زیاد نمی‌کند. دریافت یا تحویل فقط با «تأیید و ثبت» انجام می‌شود.</p><p>{codes.length.toLocaleString('fa-IR')} قلم تطبیق داده شده</p>{codes.map((raw,index)=>{const item=items[transportScanMatches(items,raw)[0]];return <div className="notice" key={index}><strong>{item?.name||item?.model||item?.partCode||'کالا'}</strong><p><bdi>{item?.serial||item?.batchCode||item?.partCode||raw}</bdi> · مقدار مأموریت: {item?.quantity??1} {item?.unit||''}</p><button data-pair-open="mission-item-scanner:f021e6282531" type="button" className="btn" disabled={disabled} onClick={()=>{const next=codes.filter((_,i)=>i!==index);current.current=next;onChange(next)}}>برداشتن از فهرست</button></div>})}</section>;
}
