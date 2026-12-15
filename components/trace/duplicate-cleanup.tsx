'use client';
import {useState} from 'react';
import {materialNameKey,accountKey} from '@/lib/material-identity';
type Item={id:string;code:string;name:string;unit:string;accountingCode:string|null;revision:number;archived:number;photos:number;locations:number;placements?:{warehouseId:string;warehouseName:string|null}[];batches:number;bomVersions:number;supplierLinks:number};
function related(a:Item,b:Item){
 return a.id!==b.id&&!b.archived&&(
  (!!materialNameKey(a.name)&&materialNameKey(a.name)===materialNameKey(b.name))||
  (!!accountKey(a.accountingCode)&&accountKey(a.accountingCode)===accountKey(b.accountingCode)));
}
export function DuplicateCleanup(){
 const [items,setItems]=useState<Item[]>([]),[query,setQuery]=useState(''),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 const [choice,setChoice]=useState<Item|null>(null),[typed,setTyped]=useState('');
 async function find(){
  if(busy)return;
  setBusy(true);setError('');setChoice(null);setItems([]);setMessage('');
  try{
   const params=new URLSearchParams({audit:'report',view:'dependencies',query:query.trim(),limit:'25'});
   const response=await fetch('/api/material-import?'+params,{cache:'no-store'});
   const data=await response.json() as {items?:Item[];nextOffset?:number|null;error?:string};
   if(!response.ok||!Array.isArray(data.items))throw Error(data.error||'فهرست دریافت نشد.');
   if(data.nextOffset!=null)throw Error('بیش از ۲۵ مورد پیدا شد. نام دقیق‌تر یا کد کالا را وارد کنید.');
   const rows:Item[]=data.items.filter((item:Item)=>!item.archived);
   const active=rows.filter(a=>rows.some(b=>related(a,b)));
   setItems(active.sort((a,b)=>materialNameKey(a.name).localeCompare(materialNameKey(b.name),'fa')));
   if(!active.length)setMessage('شناسنامهٔ فعال با نام یا کد حسابداری مشترک پیدا نشد.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function remove(row:Item){
  const peer=items.find(b=>related(row,b));
  if(!peer||busy||typed!==row.code||choice!==row)return;
  setBusy(true);setError('');setMessage('');
  try{
   const response=await fetch('/api/flow',{method:'DELETE',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({materialId:row.id,revision:row.revision,confirmed:true,duplicate:{peerId:peer.id,peerRevision:peer.revision,code:typed,photos:row.photos,locations:row.locations}})});
   const data=await response.json() as {deleted?:boolean;error?:string};
   if(!response.ok||!data.deleted)throw Error(data.error||'نتیجهٔ حذف مشخص نشد. فهرست را دوباره بررسی کنید.');
   const remaining=items.filter(a=>a.id!==row.id);
   setItems(remaining.filter(a=>remaining.some(b=>related(a,b))));
   setMessage('شناسنامهٔ '+row.code+' حذف شد. اطلاعاتی به کالای دیگری منتقل نشد.');
  }catch(e){setError((e as Error).message)}finally{setChoice(null);setBusy(false)}
 }
 return <section className="panel" dir="rtl">
  <h3>حذف شناسنامه‌های تکراری</h3>
  <p>نام یا کد حسابداری مشترک، یکسان بودن کالا را ثابت نمی‌کند. پیش از حذف، کد و واحد هر ردیف را بررسی کنید.</p>
  <form className="tools" onSubmit={e=>{e.preventDefault();void find()}}>
   <label>نام یا کد کالا (اختیاری)<input disabled={busy} maxLength={100} value={query} onChange={e=>{setQuery(e.target.value);setChoice(null);setItems([]);setError('');setMessage('')}}/></label>
   <button className="btn primary" disabled={busy}>نمایش موارد تکراری</button>
  </form>
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="notice error">{error}</p>}
  {items.map(row=><article key={row.id} className="flow-card">
   <strong>{row.name} · {row.unit}</strong>
   <p>هم‌نفس <bdi>{row.code}</bdi> · حسابداری <bdi>{row.accountingCode||'ندارد'}</bdi> · عکس {row.photos} · جانمایی {row.locations}</p>
   {row.placements?.map(place=><p key={place.warehouseId}>انبار جانمایی پیش‌فرض · {place.warehouseName||'نام انبار در دسترس نیست'}</p>)}
   {row.batches||row.bomVersions||row.supplierLinks?
    <p>حذف مسدود است. بچ {row.batches} · فهرست مواد {row.bomVersions} · ارتباط تأمین‌کننده {row.supplierLinks}</p>:
    choice===row?<div className="notice error">
     <p>حذف دائمی شناسنامهٔ {row.code}، همراه با حذف دسترسی به {row.photos} عکس و {row.locations} جانمایی. هیچ اطلاعاتی منتقل نمی‌شود. این کار از این صفحه قابل بازگشت نیست.</p>
     <label>برای تأیید، کد هم‌نفس ردیف حذفی را وارد کنید<input autoComplete="off" dir="ltr" disabled={busy} value={typed} onChange={e=>setTyped(accountKey(e.target.value))}/></label>
     <div className="tools"><button type="button" className="btn" disabled={busy} onClick={()=>setChoice(null)}>انصراف</button>
     <button type="button" className="btn danger" disabled={busy||typed!==row.code} onClick={()=>remove(row)}>حذف قطعی این شناسنامه</button></div>
    </div>:<button type="button" className="btn" disabled={busy} onClick={()=>{setChoice(row);setTyped('');setMessage('');setError('')}}>بررسی حذف</button>}
  </article>)}
 </section>;
}
