'use client';
import {useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import type {Member} from '@/lib/permissions';

export function AccountResetDialog({resetTarget,ownerId,close,saved}:{resetTarget:Member;ownerId:string;close:()=>void;saved:()=>void}){
  const [resetError,setResetError]=useState(''),[resetting,setResetting]=useState(false);
  const [complete,setComplete]=useState(false);
  const representative=!!(resetTarget.permissions.salesAgentId||resetTarget.permissions.serviceAgentId);
  const manual=!representative&&!resetTarget.personnelLink?.profile;
  async function resetPassword(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!resetTarget||resetting||complete)return;
    setResetting(true);setResetError('');
    try{
      const response=await fetch('/api/users',{method:'PATCH',headers:{'Content-Type':'application/json','x-assistant-account':ownerId},body:JSON.stringify({mode:'reset_password',id:resetTarget.id,revision:resetTarget.revision,contactRevision:resetTarget.contactRevision??0,confirmed:true,temporaryPassword:manual?new FormData(e.currentTarget).get("temporaryPassword"):undefined})});
      const data=await response.json() as {saved?:boolean;error?:string};
      if(!response.ok||data.saved!==true)throw Error(data.error||'تأیید بازنشانی از سرور دریافت نشد.');
      setComplete(true);
      saved();
    }catch(e){setResetError((e as Error).message)}finally{setResetting(false)}
  }
  return (
  <Dialog open={!!resetTarget} onOpenChange={open=>{if(!open&&!resetting)close()}}>
   <DialogContent dir="rtl">
    <DialogTitle style={{paddingInlineStart:28,overflowWrap:"anywhere"}}>{complete?'رمز '+resetTarget.name+' بازنشانی شد':'بازنشانی رمز '+resetTarget.name}</DialogTitle>
    {complete?<div role="status" style={{display:'grid',gap:16}}>
     <DialogDescription>
      {manual?'کاربر با نام کاربری قبلی و رمز موقت وارد شود.':
       representative?'برای ورود از کد ملی و موبایل فعلی مسئول در پروندهٔ نمایندگی استفاده کنید.':
       'برای ورود از کد ملی و موبایل ثبت‌شدهٔ کارمند استفاده کنید.'}
      {' '}اگر مرورگر رمز قبلی را پر کرد، آن را پاک کنید. کاربر پس از ورود باید رمز تازه انتخاب کند.
     </DialogDescription>
     <button autoFocus type="button" className="btn primary" onClick={close}>بازگشت به فهرست</button>
    </div>:<>
    <DialogDescription>
     {manual?'نام کاربری فعلی حفظ می‌شود. برای این حساب بدون پرونده شخصی، رمز موقت تعیین کنید.':
      representative?'نام کاربری به کد ملی مسئول و رمز اولیه به شماره موبایل فعلی او در پرونده نمایندگی برمی‌گردد.':
      'نام کاربری به کد ملی و رمز اولیه به شماره موبایل ثبت‌شده کارمند برمی‌گردد.'}
     {' '}رمز فعلی جایگزین و نشست‌های قبلی بسته می‌شود. کاربر در ورود بعدی باید رمز تازه انتخاب کند.
    </DialogDescription>
    <form onSubmit={resetPassword}>
     {manual&&<label className="field" style={{marginBottom:12}}>رمز موقت (۱۰ تا ۱۲۸ نویسه)<input name="temporaryPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={128}/></label>}
     {resetError&&<p role="alert" className="notice error">{resetError}</p>}
     <div className="tools"><button className="btn primary" disabled={resetting}>{resetting?'در حال بازنشانی…':'تأیید بازنشانی'}</button>
      <button type="button" className="btn" disabled={resetting} onClick={()=>close()}>انصراف</button></div>
    </form>
    </>}
   </DialogContent>
  </Dialog>
  );
}
