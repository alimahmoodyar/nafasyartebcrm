'use client';
import {useEffect,useState} from 'react';
type Settings={clientId:string;mode:string;unit:string;version:string;hasSecret:boolean;hasNid:boolean};
export function FinSettings(){
 const [saved,setSaved]=useState<Settings>(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [mode,setMode]=useState('sandbox'),[client,setClient]=useState(''),[dirty,setDirty]=useState(false);
 const changed=client!==saved?.clientId||mode!==saved?.mode;
 async function send(method:string,form?:HTMLFormElement,detail=false){
  const payload=form?JSON.stringify({...Object.fromEntries(new FormData(form)),version:saved?.version}):undefined;
  setBusy(true);setMessage('');
  try{
   const res=await fetch('/api/admin/finnotech'+(detail?'?detail=1':''),{method,body:payload,cache:'no-store',headers:{'Content-Type':'application/json'}});
   const data=await res.json() as any;
   if(!res.ok)throw Error(data.error||'عملیات انجام نشد.');
   if(method==='POST'){
    setMessage('توکن استعلام '+(detail?'جزئیات':'عادی')+(data.verified?' با موفقیت دریافت شد.':' دریافت نشد. مجوز و اطلاعات برنامه را بررسی کنید.'));
    return;
   }
   setSaved(data);setMode(data.mode);setClient(data.clientId);setDirty(false);
   if(form)setMessage('تنظیمات رمزگذاری و ذخیره شد. اکنون دریافت توکن را آزمایش کنید.');
  }catch(err){setMessage((err as Error).message);}
  finally{setBusy(false);}
 }
 useEffect(()=>{void send('GET');},[]);
 return <>
 {saved&&<form key={saved.version} onChange={()=>{setDirty(true);setMessage('');}} onSubmit={ev=>{ev.preventDefault();void send('PUT',ev.currentTarget);}}>
  <fieldset disabled={busy} style={{display:'grid',gap:14,border:0}}>
   <label className="field">محیط<select name="mode" value={mode} onChange={ev=>setMode(ev.target.value)}>
    <option value="sandbox">آزمایشی</option><option value="production">عملیاتی</option></select></label>
   {mode==='production'&&<small>استعلام اشتراک‌های زمان‌بندی‌شده در محیط عملیاتی می‌تواند هزینه داشته باشد.</small>}
   <label className="field">شناسه برنامه (Client ID)<input name="clientId" required dir="ltr" value={client} onChange={ev=>setClient(ev.target.value.trim())}/></label>
   <label className="field">رمز برنامه (Client Secret)<input name="secret" type="password" dir="ltr" autoComplete="new-password" required={changed||!saved.hasSecret} placeholder={!changed&&saved.hasSecret?'برای حفظ رمز فعلی خالی بگذارید':''}/></label>
   <label className="field">شناسه هویتی مجاز (NID)<input name="nid" type="password" autoComplete="new-password" dir="ltr" inputMode="numeric" required={changed||!saved.hasNid} placeholder={!changed&&saved.hasNid?'برای حفظ شناسه فعلی خالی بگذارید':''}/></label>
   <label className="field">واحد مبلغ در پاسخ فینوتک<select name="unit" required defaultValue={saved.unit}>
    <option value="">طبق اعلام فینوتک انتخاب کنید</option><option value="IRR">ریال</option><option value="TOMAN">تومان</option></select></label>
   <button className="btn primary" type="submit">ذخیره تنظیمات</button>
   <button className="btn" type="button" disabled={dirty||!saved.hasSecret} onClick={()=>void send('POST')}>آزمون توکن استعلام عادی</button>
   <button className="btn" type="button" disabled={dirty||!saved.hasSecret} onClick={()=>void send('POST',undefined,true)}>آزمون توکن استعلام جزئیات</button>
  </fieldset>
 </form>}
 <p role="status">{busy?'در حال انجام…':message}</p>
 {!saved&&!busy&&<button className="btn" onClick={()=>void send('GET')}>تلاش دوباره</button>}
 </>;
}