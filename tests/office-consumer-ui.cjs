const assert=require('node:assert/strict'),React=require('react'),ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
const hooks=[],effects=[],posts=[];
let i=0;
const react={...React,useState(init){const k=i++;if(!(k in hooks))hooks[k]=init;return [hooks[k],v=>hooks[k]=v]},useRef(init){return hooks[i++]??={current:init}},useEffect(fn,deps){const k=i++,s=JSON.stringify(deps);if(hooks[k]!==s)effects.push(fn);hooks[k]=s}};
const exportsUI={},catalog=[{id:'p',name:'SA5',price:'100000',free:1,revision:1,rule:{min:5000,full:800,part:400,max:30}}];
const source=fs.readFileSync(require.resolve('../components/trace/office-sales.tsx'),'utf8');
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{
 exports:exportsUI,require:n=>n==='react'?react:n==='react/jsx-runtime'?require(n):n.endsWith('batch-number')?{asciiDigits:s=>s}:n==='lucide-react'?new Proxy({},{get:()=>()=>null}):{},
 window:{dispatchEvent(){}},URLSearchParams,Event,crypto:globalThis.crypto,fetch:async(url,opt)=>{if(opt.body)posts.push(JSON.parse(opt.body));return Response.json({enabled:true,seller:true,office:'Office',source:'Parand',items:catalog,orders:[],requests:[]})}
});
const consumers=[{id:'known',data:{mobile:'09123456789',name:'Existing'}}];
function render(){i=0;return exportsUI.OfficeSales({view:'sell',consumers})}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[];
const field=title=>nodes(nodes(render()).find(n=>n.type==='label'&&n.props.children[0]===title)).find(n=>['input','select'].includes(n.type));
const submit=()=>nodes(render()).find(n=>n.type==='button'&&n.props.children==='صدور پیش‌فاکتور و رزرو');
const type=(key,value)=>field(key).props.onChange({target:{value}});
(async()=>{
 render();effects.splice(0).forEach(f=>f());await new Promise(r=>setImmediate(r));
 assert.ok(nodes(render()).some(n=>n.props.products?.[0]?.id==='p'&&n.props.value==='p')&&field('تعداد دستگاه')&&submit().props.disabled);
 type('موبایل مشتری','09123456789');assert.equal(field('نام و نام خانوادگی').props.value,'Existing');
 type('موبایل مشتری','09123456780');type('نام و نام خانوادگی','New buyer');
 assert.equal(submit().props.disabled,true);type('کد ملی مشتری','0123456789');
 const sliders=()=>nodes(render()).filter(n=>n.type==='input'&&n.props.type==='range');
 assert.equal(sliders()[0].props.min,5000);assert.equal(sliders().at(-1).props.max,800);
 sliders()[0].props.onChange({target:{value:'6000'}});
 assert.equal(sliders().at(-1).props.max,400);
 sliders().at(-1).props.onChange({target:{value:'300'}});
 assert.equal(posts.length,0);assert.equal(submit().props.disabled,false);
 await submit().props.onClick();assert.equal(posts.length,1);assert.equal(posts[0].mode,'order');assert.equal(posts[0].productId,'p');assert.equal(posts[0].amount,'97000');assert.equal(posts[0].pct,6000);assert.equal(posts[0].nationalId,'0123456789');
 assert.deepEqual(posts[0].customer,{name:'New buyer',mobile:'09123456780'});assert.equal(field('موبایل مشتری').props.value,'');
 console.log('PASS direct consumer form: inline details, automatic lookup and one submission');
})().catch(e=>{console.error(e);process.exitCode=1});
