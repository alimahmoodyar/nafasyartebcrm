import {requireAdmin} from '@/lib/authorization';
import {tracksDailyWork} from '@/lib/daily-work';
import {dailyWorkTitle} from '@/lib/daily-work-contract';
import {redirect} from 'next/navigation';
import type {Metadata} from 'next';
import {DailyWorkPanel} from './daily-work-panel';
import './daily-work.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:dailyWorkTitle};

export default async function DailyWorkPage(){
 const user=await requireAdmin().catch(()=>null);
 if(!user||!tracksDailyWork(user))redirect('/');
 return <main className="shell daily-work-page" dir="rtl">
  <div className="daily-work-header">
   <a className="link" href="/">بازگشت به خانهٔ مدیر</a>
   <h1>{dailyWorkTitle}</h1>
  </div>
  <DailyWorkPanel accountId={user.userId}/>
 </main>;
}
