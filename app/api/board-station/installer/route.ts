import {requireAccess,accessResponse,AccessError,checkOrigin} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';
import {boundedBody,firmwareBucket} from '@/lib/firmware-storage';
import {sha256} from '@/lib/firmware';

// This is the Windows installer only. No user-selected keys, firmware or device access.
const digest='1bc90f018870f1778883dd51776870d09169715e6a5233f40b4612b7df4d1fd5';
const size=33787392, chunk=8388608;
const parts=[
 'c93a08d05ac16f7f4f2dc606fe40c3c51eb9a1a80f8afe9ed7abd792c912ccc3',
 'b7057a215f4039a371d06691385ec7e3b10059cf6e972f3fe2db927b4f8fe595',
 '5dad2b2f0dc2db35e409ca22ba73e3b987668fdf4a87f011cdcc77d0d45afb75',
 'e654b560e7a230a8a9fc2d0f67f9f22503001858841d6756ec748a259a6da6df',
 '5e29d0dc4a1ccdd029ae8edaf5ea741644a6408ae39aa2c0a086cd9f8a5c9b71'
];
const key=(i:number)=>'private-installers/board/1.0.17/'+digest+'/part-'+i;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const failure=(err:unknown)=>accessResponse(err)??Response.json({error:'دریافت بسته ممکن نشد.'},{status:503,headers});
async function authorize(adminOnly:boolean){
 const u=await requireAccess();
 const denied=new AccessError('دسترسی به نصب‌کننده مجاز نیست.',403);
 if(trainingContext.getStore()||u.profileReview||u.rolePreview)throw denied;
 if(u.isAdmin&&!u.actingRole)return;
 if(adminOnly)throw denied;
 if(u.actingRole){
  if(['board-operator','technical'].includes(u.actingRole.id))return;
  throw denied;
 }
 const local=u.userId.startsWith('local:');
 const found=await storage().prepare(`SELECT 1 FROM app_members m JOIN flow_entities a
 ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
 WHERE m.status='active' AND ${local?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
 AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId') IN ('technical','board-operator'))`)
 .bind(local?u.userId.slice(6):u.userId).first();
 if(!found)throw denied;
}
const incomplete=()=>new AccessError('نصاب ۱٫۰٫۱۷ هنوز آماده نیست. به مدیر سامانه اطلاع دهید.',409);
async function assemble(last?:Uint8Array){
 const data=new Uint8Array(size);
 for(let i=0;i<parts.length;i++){
  if(last&&i===parts.length-1){data.set(last,i*chunk);break}
  const piece=await firmwareBucket().get(key(i));
  if(!piece||piece.size!==Math.min(chunk,size-i*chunk))throw incomplete();
  data.set(new Uint8Array(await piece.arrayBuffer()),i*chunk);
 }
 if(await sha256(data)!==digest)throw incomplete();
 return data;
}
export async function GET(req:Request){
 try{
  const status=new URL(req.url).searchParams.has('status');
  await authorize(status);
  if(status){
   // The small final part is written only after verifying the complete package.
   const last=await firmwareBucket().get(key(parts.length-1));
   return Response.json({ready:!!last&&await sha256(await last.arrayBuffer())===parts.at(-1)},{headers});
  }
  return new Response(await assemble(),{headers:{...headers,'Content-Type':'application/octet-stream',
   'Content-Disposition':'attachment; filename="HamNafas-Station-1.0.17-Full-x64.exe"','Content-Length':String(size)}});
 }catch(err){return failure(err)}
}
export async function POST(req:Request){
 try{
  checkOrigin(req);
  await authorize(true);
  const index=parts.findIndex((_,i)=>String(i)===new URL(req.url).searchParams.get('part'));
  if(index<0)throw new AccessError('بخش نامعتبر است.',400);
  const expected=Math.min(chunk,size-index*chunk);
  const bytes=await boundedBody(req,expected);
  if(bytes.length!==expected||await sha256(bytes)!==parts[index])throw new AccessError('فایل با نصاب تأییدشده تطابق ندارد.',400);
  const ready=index===parts.length-1;
  if(ready)await assemble(bytes);
  const bucket=firmwareBucket(), previous=await bucket.get(key(index));
  if(!previous||await sha256(await previous.arrayBuffer())!==parts[index])await bucket.put(key(index),bytes);
  return Response.json({ready},{headers});
 }catch(err){return failure(err)}
}
