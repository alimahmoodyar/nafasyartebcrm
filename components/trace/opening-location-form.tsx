'use client';
export function OpeningLocationForm({chosen,enabled,issue,back}:{
 chosen:{id:string;code:string;name:string;locations:string[]};
 enabled:boolean;
 issue:(locations:{location:string;manufacturerLot:string}[])=>Promise<void>;
 back:()=>void;
}){
 return <form className="helper-opening-form" key={JSON.stringify([chosen.id,chosen.locations])} onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  const locations=chosen.locations.flatMap((location,i)=>f.has('bin'+i)?[{location,manufacturerLot:String(f.get('lot'+i)||'').trim()}]:[]);
  if(!locations.length||locations.length>20){window.alert('یک تا بیست محل را انتخاب کنید.');return}
  if(enabled)void issue(locations);
 }}>
 <h4>{chosen.code} · {chosen.name}</h4>
 <p>برای هر محل انتخابی یک لیبل ساخته می‌شود. فقط محل‌های انتخاب‌شده از صف خارج می‌شوند. تعداد موجودی در این مرحله ثبت نمی‌شود.</p>
 {chosen.locations.map((loc,i)=><article key={loc}><label style={{display:'flex'}}><input type="checkbox" style={{width:22,minHeight:22}} disabled={!enabled} name={'bin'+i} defaultChecked={chosen.locations.length===1}/><bdi>{loc}</bdi></label>
 <label>لات سازنده (اختیاری)<input disabled={!enabled} name={'lot'+i} maxLength={200}/></label></article>)}
 <button type="submit" className="btn primary" disabled={!enabled}>ساخت بچ و آماده‌سازی لیبل</button>
 <button type="button" className="btn" onClick={back}>بازگشت به فهرست</button>
 </form>
}
