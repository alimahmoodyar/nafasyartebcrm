'use client';
import {PanelSettings} from './panel-settings';
import {useRef,useState} from 'react';

export function SmsTestButton(){
 const sending=useRef(false);
 const [busy,setBusy]=useState<'sms'|'warranty-link'|null>(null);
 const [warrantyLink,setWarrantyLink]=useState('');
 const [message,setMessage]=useState('');
 async function send(test:'sms'|'warranty-link'){
  if(sending.current)return;
  sending.current=true;
  setBusy(test);
  setMessage('');
  setWarrantyLink('');
  try{
   const response=await fetch('/api/admin/sms-panel'+(test==='warranty-link'?'?test=warranty-link':''),{method:'POST'});
   const result=await response.json() as {accepted?:boolean;error?:string;messageId?:number;mobileLast4?:string;warrantyLink?:string};
   if(!response.ok || !result.accepted)throw new Error(result.error || 'ارسال پیامک تأیید نشد.');
   if(result.warrantyLink)setWarrantyLink(result.warrantyLink);
   setMessage('پنل ارسال پیامک به شمارهٔ منتهی به '+result.mobileLast4+' را پذیرفت. شناسهٔ پیامک '+result.messageId);
  }catch(error){
   setMessage(error instanceof SyntaxError?'پاسخ سرور قابل خواندن نبود.':error instanceof Error?error.message:'ارتباط با سرور برقرار نشد.');
  }finally{
   sending.current=false;
   setBusy(null);
  }
 }
 return <>
  <div className="tools">
   <button className="btn" type="button" disabled={!!busy} onClick={()=>void send('sms')}>{busy==='sms'?'در حال ارسال…':'تست پیامک'}</button>
   <button className="btn" type="button" disabled={!!busy} onClick={()=>void send('warranty-link')}>{busy==='warranty-link'?'در حال ارسال لینک…':'ارسال لینک تست گارانتی'}</button>
  </div>
  <PanelSettings/>
  {message&&<p className="notice" role="status">{message}</p>}
  {warrantyLink&&<a className="link" href={warrantyLink} target="_blank" rel="noopener noreferrer">باز کردن فرم گارانتی</a>}
 </>;
}
