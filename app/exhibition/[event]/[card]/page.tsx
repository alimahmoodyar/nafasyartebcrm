import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {publicBoothCard} from '@/lib/exhibition-public';
import {companyContactName} from '@/lib/exhibition-contract';
import {ExhibitionCatalogs} from './exhibition-catalogs';
import './exhibition-public.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'کاتالوگ‌ها و اطلاعات تماس | نفس‌یار طب',robots:{index:false,follow:false}};
export default async function ExhibitionVisitorPage({params}:{params:Promise<{event:string;card:string}>}){
 const {event,card}=await params,value=await publicBoothCard(event,card);
 if(!value)notFound();
 const asset='/exhibition/'+event+'/'+card+'/asset';
 return <main className="exhibition-public shell" dir="rtl">
  <header className="exhibition-public-brand"><img src="/brand/nafasyar-icon.svg" width="34" height="38" alt=""/><strong>{companyContactName}</strong></header>
  <section className="exhibition-public-hero">
   <h1>{value.event}</h1>
   {value.presenter&&<p>{value.presenter} · کارشناس غرفه</p>}
  </section>
  <ExhibitionCatalogs catalogs={value.catalogs} asset={asset} initialCatalogId={value.catalogs[0]?.id}/>
  <section className="flow-card exhibition-contact">
   <h2>تماس با شرکت</h2>
   <dl>
    <dt>نام مخاطب</dt><dd>{value.contact.name}</dd>
    {value.contact.mobile&&<><dt>موبایل</dt><dd><a href={'tel:'+value.contact.mobile}><bdi>{value.contact.mobile}</bdi></a></dd></>}
    {value.contact.landline&&<><dt>تلفن ثابت</dt><dd><a href={'tel:'+value.contact.landline}><bdi>{value.contact.landline}</bdi></a></dd></>}
    {value.contact.email&&<><dt>ایمیل</dt><dd><bdi>{value.contact.email}</bdi></dd></>}
    {value.contact.website&&<><dt>وب‌سایت</dt><dd><a href={value.contact.website} rel="noopener noreferrer" target="_blank"><bdi>{value.contact.website}</bdi></a></dd></>}
   </dl>
   <a className="btn primary" href={asset+'?contact=1'}>ذخیره اطلاعات تماس</a>
  </section>
 </main>;
}
