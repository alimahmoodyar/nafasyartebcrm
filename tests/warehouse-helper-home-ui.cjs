const ts=require('typescript'),assert=require('node:assert/strict'),out={};
const slots=[{warehouses:[{id:'w',helper:true,keeper:false}]},'w',{catalog:[],pending:[],destinations:[],locations:[],items:[],work:[],keepers:[],opening:{enabled:true,items:[],recent:[]}}];
let i;
const jsx=(type,props)=>({type,props});
const state=v=>{let k=i++;if(!(k in slots))slots[k]=v;return [slots[k],x=>slots[k]=x]};
const code=ts.transpileModule(require('fs').readFileSync('components/trace/warehouse-helpers.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
require('vm').runInNewContext(code,{exports:out,require:n=>n==='react'?{useRef:()=>({}),useState:state,useEffect(){}}:n==='react/jsx-runtime'?{jsx,jsxs:jsx}:new Proxy({},{get:(_,k)=>k})});
const flat=x=>Array.isArray(x)?x.flatMap(flat):x?.props?[x,...flat(x.props.children)]:[];
function draw(){i=0;return flat(out.WarehouseHelpers({central:true}))}
const nav=nodes=>flat(nodes.find(x=>x.type==='nav')).filter(x=>x.type==='button');
for(let k=0;k<4;k++){
 const groups=nav(draw());
 assert.equal(groups.length,4);
 groups[k].props.onClick();
 const nodes=draw();
 assert.equal(nav(nodes).length,[3,3,3,1][k]);
 if(!k)assert.ok(nodes.some(x=>x.type?.name==='OpeningQueue'));
 nodes.find(x=>x.type==='button'&&typeof x.props.children==='string'&&x.props.children.startsWith('بازگشت')).props.onClick();
}
slots.length=0;
function preview(){i=0;return flat(out.WarehouseHelpers({central:true,preview:true}))}
assert.equal(nav(preview()).length,4);
nav(preview())[1].props.onClick();
assert.ok(preview().some(x=>x.type==='button'&&x.props.disabled&&x.props.className==='btn primary'));
assert.ok(!preview().some(x=>x.type==='CameraCodeScanner'));
assert.match(require('fs').readFileSync('components/trace/role-testing-panel.tsx','utf8'),/!assigned&&id==='central-store-helper'[\s\S]{0,650}<WarehouseHelpers central preview/);
console.log('PASS helper: all four groups, opening queue, no keeper review, return');
