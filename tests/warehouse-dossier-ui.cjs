const assert=require('node:assert/strict'),ts=require('typescript');
const code=ts.transpileModule(require('fs').readFileSync('components/trace/warehouse-dossier.tsx','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}
}).outputText;
const flat=x=>Array.isArray(x)?x.flatMap(flat):x?.props?[x,...flat(x.props.children)]:[];
async function scenario(keeper,preview=false){
 const out={},slots=[],calls=[],jsx=(type,props)=>({type,props});
 let i,dirty,tree,job=keeper&&!preview?{id:'p',materialId:'m',revision:4,materialRevision:1,canReview:true}:null;
 const hooks={
  useState(v){const k=i++;if(!(k in slots))slots[k]=v;return [slots[k],value=>{
   const next=typeof value==='function'?value(slots[k]):value;
   if(next!==slots[k])dirty=true;slots[k]=next;
  }]},
  useRef(v){return slots[i++]??={current:v}},
  useEffect(fn,deps){const k=i++,prev=slots[k];
   if(!prev||deps.some((v,j)=>v!==prev.deps[j])){prev?.stop?.();slots[k]={deps,stop:fn()}}
  }
 };
 const m={id:'m',revision:1,code:'100',name:'sample',location:'A',photos:1};
 const fetch=async(url,opt)=>{
  if(opt.method==='POST'){
   assert(!preview);const body=JSON.parse(opt.body);calls.push(body);
   assert.equal(body.warehouseId,'w');
   if(body.mode==='approve')job=null;
   if(body.mode==='dossier')job={materialId:'m',materialRevision:1};
   return Response.json(body.mode==='opening_labels'?{batches:[{id:'b',code:'001'}]}:{});
  }
  const q=new URL(url,'https://test.local').searchParams;
  assert.equal(q.get(preview?'previewOpening':'warehouseId'),preview?'1':'w');
  if(q.get('view')==='passport'){
   assert.equal(q.get('materialId'),'m');
   return Response.json({...m,description:'',note:'',photos:[{id:'img'}],labels:[]});
  }
  return Response.json({keeper,catalog:[m,{...m,id:'n',location:'B'}],pending:job?[job]:[],opening:{enabled:!preview,items:[{id:'m',locations:['A']},{id:'n',locations:['A']}]}});
 };
 require('vm').runInNewContext(code,{exports:out,fetch,AbortController,URLSearchParams,crypto,window:{confirm:()=>true},
  FormData:class{get(k){return {description:'updated',location:'A',note:''}[k]}},
  require:n=>n==='react'?hooks:n==='react/jsx-runtime'?{jsx,jsxs:jsx}:n.endsWith('warehouse-floor')?{floorLocations:['A']}:n.endsWith('material-identity')?{materialNameKey:v=>v||''}:{}});
 async function draw(){
  for(let n=0;n<10;n++){
   dirty=false;i=0;tree=flat(out.WarehouseDossier({wid:'w',warehouse:'sample',preview}));
   await new Promise(resolve=>setImmediate(resolve));if(!dirty)return;
  }
  assert.fail('render loop');
 }
 const button=text=>tree.find(x=>x.type==='button'&&[x.props.children].flat()[0]===text);
 async function click(text){assert.ok(button(text),text);button(text).props.onClick();await draw()}
 async function submit(){tree.find(x=>x.type==='form').props.onSubmit({preventDefault(){}});await draw()}
 await draw();
 if(!job){await click('آمادهٔ بچ');assert.equal(tree.filter(x=>x.props.className==='wd-row').length,1)}
 await click('باز کردن شناسنامه');
 assert.ok(tree.some(x=>x.type==='img'));assert.equal(calls.length,0);
 if(preview){assert(!button('ویرایش، عکس و جانمایی'));assert(button('ساخت بچ و آماده‌سازی لیبل').props.disabled);return}
 if(!keeper){
  await click('ویرایش، عکس و جانمایی');await submit();
  assert.equal(calls[0].mode,'dossier');assert.equal(calls[0].description,'updated');
  assert(!button('ساخت بچ و آماده‌سازی لیبل'));return;
 }
 await click('تأیید و ثبت تغییرات');assert.equal(calls[0].jobId,'p');
 await submit();assert.equal(calls[1].mode,'opening_labels');assert.equal(calls[1].locations[0].location,'A');
 assert(tree.some(x=>x.props.href==='/api/batch-labels?id=b'));
}
(async()=>{await scenario(false);await scenario(true);await scenario(false,true);console.log('warehouse dossier UI OK')})().catch(e=>{console.error(e);process.exitCode=1});
