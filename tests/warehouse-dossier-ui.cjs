const assert=require('node:assert/strict'),ts=require('typescript');
const compile=file=>ts.transpileModule(require('fs').readFileSync(file,'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}
}).outputText;
const code=compile("components/trace/warehouse-dossier.tsx");
const flat=x=>typeof x?.type==="function"?flat(x.type(x.props)):Array.isArray(x)?x.flatMap(flat):x?.props?[x,...flat(x.props.children)]:[];
async function scenario(keeper,preview=false,issueOnly=false){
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
 const m={id:'m',revision:1,code:'100',name:'sample',location:'',photos:1};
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
  return Response.json({keeper,catalog:[m,{...m,id:'n',location:'B'}],pending:job?[job]:[],opening:{enabled:!preview,items:[{id:'m',locations:['F-01-03','F-01-04']}]}});
 };
 const deps={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/material-identity':{materialNameKey:v=>v||''},
  './warehouse-floor-map':{WarehouseFloorMap:'map',WarehouseFloorAddress:'floor'}};
 const env={fetch,AbortController,URLSearchParams,crypto,window:{confirm:()=>true},
  FormData:class{has(k){return k.startsWith('bin')}get(k){return {description:'updated',lot0:'lot A',lot1:'lot B',note:''}[k]}},
  require:n=>deps[n]||{}};
 for(const [key,file] of [['@/lib/warehouse-floor','lib/warehouse-floor.ts'],['./batch-placement','components/trace/batch-placement.tsx'],['./opening-location-form','components/trace/opening-location-form.tsx']]){
  deps[key]={};require('vm').runInNewContext(compile(file),{...env,exports:deps[key]});
 }
 require('vm').runInNewContext(code,{...env,exports:out});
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
 if(!job){await click('بچ آغازین');assert.equal(tree.filter(x=>x.props.className==='wd-row').length,1)}
 await click(job?'باز کردن شناسنامه':'انتخاب برای ساخت و چاپ لیبل');
 assert.ok(tree.some(x=>x.type==='img'));assert.equal(calls.length,0);
 if(preview){assert(!button('ویرایش، عکس و جانمایی'));assert(button('ساخت بچ و آماده‌سازی لیبل').props.disabled);return}
 if(!keeper&&!issueOnly){
  await click('ویرایش، عکس و جانمایی');
  assert(tree.find(x=>x.type==='form').props.noValidate,'photo alone remains possible');
  tree.find(x=>x.type==='select').props.onChange({target:{value:'floor'}});await draw();
  const map=tree.find(x=>x.type==='map');assert(map);assert(!tree.some(x=>x.type==='floor'));
  map.props.onChange('F-01-03');await draw();
  tree.find(x=>x.type==='select').props.onChange({target:{value:'rack'}});await draw();
  for(const [idx,value] of ['A','1','2','3'].entries()){
   const parts=tree.filter(x=>x.type==='input'&&x.props.pattern);
   assert.equal(parts.length,4);parts[idx].props.onChange({target:{value}});await draw();
  }
  await submit();assert.equal(calls[0].location,'A-1-2-3');
  assert.equal(calls[0].mode,'dossier');assert.equal(calls[0].description,'updated');
  assert(!button('ساخت بچ و آماده‌سازی لیبل'));return;
 }
 if(keeper){await click('تأیید و ثبت تغییرات');assert.equal(calls[0].jobId,'p')}
 await submit();assert.equal(calls.at(-1).mode,'opening_labels');assert.equal(JSON.stringify(calls.at(-1).locations),JSON.stringify([{location:'F-01-03',manufacturerLot:'lot A'},{location:'F-01-04',manufacturerLot:'lot B'}]));
 assert(tree.some(x=>x.props.href==='/api/batch-labels?id=b'));
}
(async()=>{await scenario(false);await scenario(true);await scenario(false,true);await scenario(false,false,true);console.log('warehouse dossier UI OK')})().catch(e=>{console.error(e);process.exitCode=1});
