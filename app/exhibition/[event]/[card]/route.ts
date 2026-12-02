import {publicBoothCard} from '@/lib/exhibition-public';
import {companyContactName,exhibitionCardPath} from '@/lib/exhibition-contract';

export const dynamic='force-dynamic';
const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export async function GET(_request:Request,{params}:{params:Promise<{event:string;card:string}>}){
 const {event,card}=await params,value=await publicBoothCard(event,card);
 const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'"};
 if(!value)return new Response('صفحهٔ رویداد پیدا نشد.',{status:404,headers});
 const path=exhibitionCardPath(event,card),c=value.contact;
 const titles=value.catalogs.map(file=>`<li><a href="${path}/read?catalog=${encodeURIComponent(file.id)}">${escape(file.title)}</a></li>`).join('');
 const phones=[c.mobile,c.landline].filter(Boolean).map(number=>`<a href="tel:${escape(number)}"><bdi>${escape(number)}</bdi></a>`).join(' · ');
 return new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(value.event)} | کاتالوگ‌ها</title>
 <style>*{box-sizing:border-box}body{margin:0;background:#f4f6fb;color:#203047;font:16px/1.7 system-ui,sans-serif}main{max-width:40rem;margin:auto;padding:16px}header,section{background:white;border:1px solid #dce5eb;border-radius:16px;padding:16px;margin-bottom:12px}header{background:#234c48;color:white}header img{vertical-align:middle;background:white;border-radius:8px;padding:4px}h1,h2,p{margin:.4em 0}h1{font-size:1.55rem}h2{font-size:1.15rem}a{color:#155d56;overflow-wrap:anywhere}ul{list-style:none;padding:0;margin:0}li a,.save{display:block;padding:10px 14px;border:1px solid #cededb;border-radius:10px;margin-top:8px;text-decoration:none}.save{background:#167747;color:white;text-align:center}</style>
 <main><header><img src="/brand/nafasyar-icon.svg" width="32" height="36" alt=""> ${escape(companyContactName)}<h1>${escape(value.event)}</h1>${value.presenter?'<p>'+escape(value.presenter)+' · کارشناس غرفه</p>':''}</header>
 <a class="save" href="${path}/asset?contact=1">ذخیرهٔ اطلاعات تماس</a>
 ${titles?`<section><h2>کاتالوگ‌ها</h2><ul>${titles}</ul></section>`:''}
 <section><h2>تماس با شرکت</h2><p>${escape(c.name)}</p><p>${phones}</p>${c.email?'<p><bdi>'+escape(c.email)+'</bdi></p>':''}${c.website&&/^https?:\/\//i.test(c.website)?'<a href="'+escape(c.website)+'" target="_blank" rel="noopener noreferrer">'+escape(c.website)+'</a>':''}</section></main></html>`,{headers});
}
