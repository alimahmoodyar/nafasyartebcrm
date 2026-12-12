import {requireAdmin} from '@/lib/authorization';
import {redirect} from 'next/navigation';
import {Registration} from './registration';
import {FinSettings} from './settings';
import '../../../public/warranty-form/form.css';
export const dynamic='force-dynamic';
export default async function Page(){
 const user=await requireAdmin().catch(()=>null);
 if(!user||user.rolePreview||user.profileReview)redirect('/');
 return <main className="public-warranty-page" dir="rtl"><section className="public-warranty-card">
  <div className="public-warranty-body">
   <a className="link" href="/">بازگشت به خانهٔ مدیر</a>
   <h1>استعلام قبوض فینوتک</h1>
   <Registration/>
   <h2>تنظیمات اتصال</h2>
   <p>اطلاعات برنامه را از پنل فینوتک وارد کنید. هم‌نفس توکن را خودکار دریافت می‌کند.</p>
   <FinSettings/>
  </div>
 </section></main>;
}