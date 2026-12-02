'use client';
import {useEffect,useState} from 'react';
import {CompanyBrand} from './company-brand';
import {PasswordLogin} from './password-login';
import {notifyAccountChange} from '@/lib/account-change';

type Props={checking?:boolean;error?:string;onLogin:()=>void;onCheck:()=>void};
export function LoginScreen({checking,error,onLogin,onCheck}:Props){
 const [showLegacy,setShowLegacy]=useState(false),[legacyError,setLegacyError]=useState('');
 useEffect(()=>{setShowLegacy(window.location.hostname!=='newcrm.nafasyar.com')},[]);
 return <div className="login-screen"><main className="access-gate"><CompanyBrand login/>
  <h1>ورود به هم‌نفس</h1><p className="login-app-subtitle">سامانه جامع نفس‌یار</p>
  {checking?<p role="status">در حال بررسی حساب و دسترسی…</p>:<>
   <p role="alert">{legacyError||error||'با نام کاربری و رمز عبور وارد شوید.'}</p>
   <PasswordLogin onLogin={onLogin}/>
   <div className="tools">{showLegacy&&<a className="btn primary" href="/signin-with-chatgpt?return_to=%2F" target="_top" onClick={async e=>{
    e.preventDefault();
    try{const response=await fetch('/api/auth/logout',{method:'POST'});if(!response.ok)throw Error();notifyAccountChange();window.location.href='/signin-with-chatgpt?return_to=%2F'}
    catch{setLegacyError('آماده‌سازی ورود مدیر انجام نشد؛ دوباره تلاش کنید.')}
   }}>ورود مدیر / حساب قدیمی</a>}
   <button className="btn" onClick={()=>{setLegacyError('');onCheck()}}>بررسی مجدد</button></div>
  </>}
 </main></div>
}
