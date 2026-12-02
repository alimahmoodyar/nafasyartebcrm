import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {publicBoothCard} from '@/lib/exhibition-public';
import {companyContactName} from '@/lib/exhibition-contract';
import {ExhibitionCatalogs} from '../exhibition-catalogs';
import '../exhibition-public.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'کاتالوگ‌ها و اطلاعات تماس | نفس‌یار طب',robots:{index:false,follow:false}};
export default async function ExhibitionVisitorPage({params,searchParams}:{params:Promise<{event:string;card:string}>;searchParams:Promise<{catalog?:string}>}){
 const {event,card}=await params,value=await publicBoothCard(event,card);
 if(!value)notFound();
 const selected=(await searchParams).catalog;
 if(!value.catalogs.some(file=>file.id===selected))notFound();
 const asset='/exhibition/'+event+'/'+card+'/asset';
 return <main className="exhibition-public shell" dir="rtl">
  <header className="exhibition-public-brand"><img src="/brand/nafasyar-icon.svg" width="34" height="38" alt=""/><strong>{companyContactName}</strong></header>
  <section className="exhibition-public-hero">
   <h1>{value.event}</h1>
   {value.presenter&&<p>{value.presenter} · کارشناس غرفه</p>}
  </section>
  <a className="btn primary" href={asset+'?contact=1'}>ذخیرهٔ اطلاعات تماس</a>
  <ExhibitionCatalogs catalogs={value.catalogs} asset={asset} initialCatalogId={selected} listUrl={'/exhibition/'+event+'/'+card}/>
 </main>;
}
