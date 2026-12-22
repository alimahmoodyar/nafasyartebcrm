import type {Plugin} from 'vite';
import ts from 'typescript';
import {relative} from 'node:path';

// Inject a module-local Date only in our backend, leaving the browser, dependencies,
// date parsing, explicit constructors and the global runtime untouched.
export function applicationClock():Plugin{
 return {name:'hamnafas-application-clock',enforce:'pre',
  transform(code,id,options){
   if(!options?.ssr||id.includes('?'))return;
   const file=relative(process.cwd(),id).replaceAll('\\','/');
   if(!/^(app|lib)\/.*\.tsx?$/.test(file)||file==='lib/internet-clock.ts'||file==='lib/mcp/read-protection.ts')return;
   const route=file.endsWith('/route.ts')||/^lib\/(passkeys|asset-documents|hospital-gas-survey|phone-activation-service)\.ts$/.test(file);
   const date=/\bnew\s+Date\s*\(\s*\)|\bDate\.now\b/.test(code);
   if(!route&&!date)return;
   const changes:[number,string][]=[];
   // Apply one audit boundary to the same API entry points as the server clock.
   const audit=(file.startsWith('app/api/')||file.startsWith('lib/'))&&route&&
    !/^app\/api\/(auth\/|role-profiles\/|session\/)/.test(file);
   const endpoint=JSON.stringify(file);
   if(route){
    const src=ts.createSourceFile(file,code,ts.ScriptTarget.Latest,true);
    const method=/^(GET|HEAD|POST|DELETE|PUT|PATCH|OPTIONS)$/;
    for(const stmt of src.statements){
     if(ts.isFunctionDeclaration(stmt)&&stmt.body&&stmt.name&&
       (method.test(stmt.name.text)||file==='lib/passkeys.ts'&&/^passkey(Get|Post)$/.test(stmt.name.text)||file==='app/api/admin/finnotech/route.ts'&&stmt.name.text==='handle')){
      if(!stmt.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)){
       const keyword=stmt.getChildren(src).find(n=>n.kind===ts.SyntaxKind.FunctionKeyword)!;
       changes.push([keyword.getStart(src),'async ']);
      }
      changes.push([stmt.body.getStart(src)+1,'await __appClock.ready();'+(audit?'return __roleBoundary(arguments[0],async()=>{':'')]);
      if(audit)changes.push([stmt.body.end-1,'});']);
     }
     if(ts.isVariableStatement(stmt)&&stmt.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)){
      for(const decl of stmt.declarationList.declarations){
       if(!decl.initializer||!method.test(decl.name.getText(src)))continue;
       changes.push([decl.initializer.getStart(src),'__clocked('],[decl.initializer.end,')']);
      }
     }
    }
   }
   for(const [pos,text] of changes.sort((a,b)=>b[0]-a[0]))code=code.slice(0,pos)+text+code.slice(pos);
   const boundary=audit&&changes.length?`
async function __roleBoundary(req:any, dispatch:any){
 if(!req?.headers?.get||/^(HEAD|OPTIONS)$/.test(req.method)||
  req.method==='GET'&&${JSON.stringify(!/(batch-labels|\/export|\/download)\//.test(file))}||
  !(req.headers.get('cookie')||'').includes('__Host-nafasyar-profile-review=op.')&&!req.headers.has('x-hamnafas-role-operation'))return dispatch();
 return (await import('@/lib/role-operation-audit')).auditedRoleRequest(req,${endpoint},dispatch);
}`:'';
   const wrap=changes.some(c=>c[1]==='__clocked(')?
    'function __clocked(fn:any){return async function(...args:any[]){await __appClock.ready();return '+(audit?'__roleBoundary(args[0],()=>fn.apply(this,args))':'fn.apply(this,args)')+'}}':'';
   // Keep framework directives in first position.
   return {code:code+'\nimport { clock as __appClock'+(date?', applicationDate as Date':'')+' } from "@/lib/internet-clock";\n'+wrap+boundary+'\n',map:null};
  }};
}
