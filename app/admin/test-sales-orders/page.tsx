import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {testOrderAdmin} from '@/lib/test-sales-orders';
import {TestSalesOrdersPanel} from './test-sales-orders-panel';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'سفارش‌های آزمایشی فروش | هم‌نفس'};

export default async function TestSalesOrdersPage(){
 const user=await testOrderAdmin().catch(()=>null);
 if(!user)redirect('/');
 return <main className="shell" dir="rtl" style={{maxWidth:820}}>
  <a className="link" href="/">بازگشت به خانهٔ مدیر</a>
  <h1>پاک‌سازی سفارش‌های آزمایشی فروش</h1>
  <TestSalesOrdersPanel accountId={user.userId}/>
 </main>;
}
