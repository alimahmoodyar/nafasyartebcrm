import {exhibitionVCard} from '@/lib/exhibition-contract';
import {publicBoothCard,publicBoothCatalog} from '@/lib/exhibition-public';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"sandbox; default-src 'none'"};
type Path={params:Promise<{event:string;card:string}>};
export async function GET(request:Request,{params}:Path){
 const {event,card}=await params,query=new URL(request.url).searchParams;
 try{
  if(query.has('contact')){
   const value=await publicBoothCard(event,card);
   if(value)return new Response(exhibitionVCard(value.contact),{headers:{...headers,'Content-Type':'text/vcard; charset=utf-8','Content-Disposition':'attachment; filename="nafasyar-teb.vcf"'}});
  }else{
   const id=query.get('catalog')||'',value=await publicBoothCatalog(event,card,id);
   if(value){
    const filename=encodeURIComponent(value.file.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    return new Response(value.body,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':"attachment; filename=catalog.pdf; filename*=UTF-8''"+filename,'Content-Length':String(value.file.size)}});
   }
  }
 }catch{return new Response('فایل موقتاً در دسترس نیست.',{status:503,headers});}
 return new Response('فایل پیدا نشد.',{status:404,headers});
}
