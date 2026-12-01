import {exhibitionVCard} from '@/lib/exhibition-contract';
import {exhibitionAssetHeaders as headers,exhibitionPdfResponse,publicBoothCard,publicBoothCatalog} from '@/lib/exhibition-public';

export const dynamic='force-dynamic';
type Path={params:Promise<{event:string;card:string}>};
export async function GET(request:Request,{params}:Path){
 const {event,card}=await params,query=new URL(request.url).searchParams;
 try{
  if(query.has('contact')){
   const value=await publicBoothCard(event,card);
   if(value)return new Response(exhibitionVCard(value.contact),{headers:{...headers,'Content-Type':'text/vcard; charset=utf-8','Content-Disposition':'attachment; filename="nafasyar-teb.vcf"'}});
  }else{
   const id=query.get('catalog')||'',value=await publicBoothCatalog(event,card,id);
   if(value)return exhibitionPdfResponse(value);
  }
 }catch{return new Response('فایل موقتاً در دسترس نیست.',{status:503,headers});}
 return new Response('فایل پیدا نشد.',{status:404,headers});
}
