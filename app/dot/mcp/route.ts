import {access,issuer,resource,json} from '@/lib/dot-oauth';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {materialWarehouses} from '@/lib/material-warehouses';
import {nextWork,supplyEntities} from '@/lib/sourcing';
import {versions,rpcError} from '@/lib/mcp/protocol';

const challenge=()=>new Response(null,{status:401,headers:{
 'WWW-Authenticate':'Bearer resource_metadata="'+issuer+'/.well-known/oauth-protected-resource/dot/mcp", scope="hamnafas.read"',
 'Cache-Control':'no-store'
}});
const names=['dot_warehouses','dot_purchase_decisions'];
const tools=names.map((name,i)=>({name,description:i?'Current CEO purchasing decision steps in sourcing plans, excluding production approvals.':'Company warehouse names and active status only.',
 inputSchema:{type:'object',properties:{},additionalProperties:false},
 annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
 securitySchemes:[{type:'oauth2',scopes:['hamnafas.read']}]}));

async function report(name:string){
 if(name==='dot_warehouses'){
  const warehouses=(await materialWarehouses()).filter(w=>!w.data.deletedAt).map(w=>({name:String(w.data.name),active:!!w.data.active}));
  return {count:warehouses.length,warehouses};
 }
 const [plans,quotes,orders]=await Promise.all(['sourcing_plan','sourcing_quote','purchase_order'].map(supplyEntities));
 const decisions=plans.flatMap(p=>nextWork(p,quotes,orders,p.data.lines||[])
  .filter(step=>step.role==='ceo'&&step.key!=='approve')
  .map(step=>({plan:String(p.data.productName||''),decision:step.title})));
 return {count:decisions.length,decisions};
}
export function GET(){return new Response(null,{status:405,headers:{Allow:'POST'}});}
export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(origin&&![issuer,'https://chatgpt.com'].includes(origin))return new Response(null,{status:403});
 if(new URL(request.url).search)return json({error:'invalid_request'},400);
 const version=request.headers.get('mcp-protocol-version');
 if(version&&!versions.includes(version))return json({error:'unsupported_version'},400);
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'invalid_request'},415);
 let msg;
 try{msg=JSON.parse(new TextDecoder().decode(await boundedBody(request,65536)));}
 catch{return json(rpcError(null,-32700,'Parse error'),400);}
 if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||(msg.id!==undefined&&!['number','string'].includes(typeof msg.id)))return json(rpcError(null,-32600,'Invalid request'),400);
 const {id,method,params}=msg;
 if(id===undefined)return new Response(null,{status:202});
 const reply=(result:unknown)=>json({id,jsonrpc:'2.0',result});
 if(method==='initialize')return reply({protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'hamnafas-dot-readonly',version:'1.0.0'}});
 if(method==='ping')return reply({});
 if(method==='tools/list')return reply({tools});
 if(method!=='tools/call')return json(rpcError(id,-32601,'Method not found'));
 try{
  const actor=await access(request);
  if(!actor)return challenge();
  const args=params?.arguments??{};
  if(!names.includes(params?.name)||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length)return json(rpcError(id,-32602,'Only the listed reports without arguments are allowed'));
  const result=await report(params.name);
  await storage().prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'dot_read',?,?)")
   .bind(crypto.randomUUID(),actor.subject,actor.id,JSON.stringify({tool:params.name}),new Date().toISOString()).run();
  return reply({content:[{type:'text',text:JSON.stringify(result)}]});
 }catch{return reply({isError:true,content:[{type:'text',text:'Report unavailable'}]});}
}
