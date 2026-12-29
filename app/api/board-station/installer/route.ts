import {requireAccess,accessResponse,AccessError,checkOrigin} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';
import {boundedBody,firmwareBucket} from '@/lib/firmware-storage';
import {sha256} from '@/lib/firmware';

// This is the Windows installer only. No user-selected keys, firmware or device access.
const digest='5c957ef3d5cf522fa53d41206639e5f24cb41eb5fe946a44bfe822cc2ee6cf62';
const size=33788928, chunk=8388608;
const parts=[
 'e35b75616a8dbd852a995477b89f984e96058b376f12c745e06b7fc6911a73bf',
 '6e44b5b7965d1f0ff6532b91abcf378e8a91460547ff116ce755191029791ab5',
 '1ff3009d32a2b50ef82a7f618f69956834ea8f42eb33155cd8a55c011033188c',
 'd83e481bda32765f3efe113f654a8dbe67a2e6944a09545e8cbbcf5c82b13629',
 '092999e079a4817698a86cd36b7eaa7e2d5a8d62e86e7267737c26e642780a7a'
];
const current={version:'1.0.18',size,digest};
const previous={version:'1.0.17',size:33787392,digest:'1bc90f018870f1778883dd51776870d09169715e6a5233f40b4612b7df4d1fd5'};
const key=(i:number,pkg=current)=>'private-installers/board/'+pkg.version+'/'+pkg.digest+'/part-'+i;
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
const incomplete=()=>new AccessError('نصاب ۱٫۰٫۱۸ هنوز آماده نیست. به مدیر سامانه اطلاع دهید.',409);
async function assemble(last?:Uint8Array,pkg=current){
 const {size,digest}=pkg;
 const data=new Uint8Array(size);
 for(let i=0;i<parts.length;i++){
  if(last&&i===parts.length-1){data.set(last,i*chunk);break}
  const piece=await firmwareBucket().get(key(i,pkg));
  if(!piece||piece.size!==Math.min(chunk,size-i*chunk))throw incomplete();
  data.set(new Uint8Array(await piece.arrayBuffer()),i*chunk);
 }
 if(await sha256(data)!==digest)throw incomplete();
 return data;
}
export async function GET(req:Request){
 try{
  const query=new URL(req.url).searchParams,status=query.has('status');
  // Keep the 1.0.17 download pinned for existing bookmarks and cached pages.
  const pkg=query.get('v')==='1.0.17-1bc90f01'?previous:current;
  await authorize(status);
  if(status){
   // The small final part is written only after verifying the complete package.
   const last=await firmwareBucket().get(key(parts.length-1,pkg));
   const lastHash=pkg===previous?'5e29d0dc4a1ccdd029ae8edaf5ea741644a6408ae39aa2c0a086cd9f8a5c9b71':parts.at(-1);
   return Response.json({ready:!!last&&await sha256(await last.arrayBuffer())===lastHash},{headers});
  }
  return new Response(await assemble(undefined,pkg),{headers:{...headers,'Content-Type':'application/octet-stream',
   'Content-Disposition':'attachment; filename="HamNafas-Station-'+pkg.version+'-Full-x64.exe"','Content-Length':String(pkg.size)}});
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
