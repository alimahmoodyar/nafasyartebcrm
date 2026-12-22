import {requireAccess,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';

// Read-only station capability. Do not load device release manifests into MCP.
export async function GET(){
 try{
  const actor=await requireAccess();
  if(actor.profileReview||actor.rolePreview||trainingContext.getStore())
   throw new AccessError('این عملیات فقط در حساب واقعی نقش مجاز است.',403);
  const local=actor.userId.startsWith('local:');
  const found=await storage().prepare(`SELECT 1 FROM app_members m
    JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
    WHERE m.status='active' AND ${local?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
    AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId')='board-operator')`
  ).bind(local?actor.userId.slice(6):actor.userId).first();
  if(!found)throw new AccessError('دسترسی مسئول پروگرام تأیید نشد.',403);
  return Response.json({protocol:'HN-O2-1',target:'STM32F030K6',release:null},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){
  return accessResponse(e)??Response.json({error:'وضعیت سنسور دریافت نشد.'},{status:503});
 }
}
