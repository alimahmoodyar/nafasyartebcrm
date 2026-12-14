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
      changes.push([stmt.body.getStart(src)+1,'await __appClock.ready();']);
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
   const wrap=changes.some(c=>c[1]==='__clocked(')?
    'function __clocked(fn:any){return async function(...args:any[]){await __appClock.ready();return fn.apply(this,args)}}':'';
   // Keep framework directives in first position.
   return {code:code+'\nimport { clock as __appClock'+(date?', applicationDate as Date':'')+' } from "@/lib/internet-clock";\n'+wrap+'\n',map:null};
  }};
}
