import {requireAdmin,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {fields,readFin,saveFin} from '@/lib/finnotech-config';
import {serverAddresses} from '@/lib/finnotech-registration';
import {testFinnotech} from '@/lib/finnotech';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function handle(request:Request){
 try{
  if(request.method!=='GET')checkOrigin(request);
  const admin=await requireAdmin();
  if(admin.rolePreview||admin.profileReview)throw new AccessError('با حساب مدیر وارد شوید.',403);
  if(request.method==='GET')return reply(fields(await readFin()));
  if(request.method==='POST'&&new URL(request.url).searchParams.get('registration')==='1')return reply(await serverAddresses());
  if(request.method==='POST')return reply({verified:await testFinnotech(new URL(request.url).searchParams.get('detail')==='1')});
  return reply(await saveFin(JSON.parse(new TextDecoder().decode(await boundedBody(request,5000)))));
 }catch(err){
  return accessResponse(err)??reply({error:'دسترسی به تنظیمات فینوتک ممکن نشد.'},503);
 }
}
export {handle as GET,handle as POST,handle as PUT};