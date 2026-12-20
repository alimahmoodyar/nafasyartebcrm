'use client';
import {useState} from 'react';
import {releaseNumber} from '@/lib/release-number';

export function ReleaseNotice({version}:{version:number}){
 const [dismissed,dismiss]=useState(0);
 if(version<=Math.max(releaseNumber,dismissed))return null;
 return <aside className="notice" role="status" style={{display:'flex',gap:10,alignItems:'center',flexDirection:'row',flexWrap:'wrap',marginBlock:10}}>
  <span style={{flex:'1 1 220px'}}>نسخهٔ {version.toLocaleString('fa-IR',{useGrouping:false})} هم‌نفس آماده است. بعد از ذخیرهٔ کارتان صفحه را تازه کنید.</span>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
  <button type="button" className="btn" onClick={()=>dismiss(version)}>بعداً</button>
  <button type="button" className="btn" onClick={()=>{
   if(window.confirm('کارهای ذخیره‌نشده با تازه‌سازی از دست می‌روند. کارتان را ذخیره کرده‌اید؟'))window.location.reload();
  }}>تازه‌سازی صفحه</button>
  </div>
 </aside>;
}
