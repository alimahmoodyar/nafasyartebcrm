const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const react=require('react');
const root=path.resolve(__dirname,'..');
const slots=[];
let cursor=0;
const hooks={...react,useId:()=>'calendar',useState(initial){
 const index=cursor++;
 if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;
 return [slots[index],value=>{slots[index]=value;}];
}};
function load(file){
 const exports={};
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(js,{exports,require(name){
  if(name==='react')return hooks;
  if(name.endsWith('.css'))return {};
  if(name.startsWith('@/'))return load(name.slice(2)+'.ts');
  if(name.startsWith('.'))return load(path.join(path.dirname(file),name)+'.ts');
  return require(name);
 }},{filename:file});
 return exports;
}
const {SolarCalendarDate}=load('components/trace/solar-calendar-date.tsx');
const calendar=load('lib/persian-date.ts');
let value=calendar.solarToIso(1405,1,1);
function nodes(){
 cursor=0;
 const walk=node=>Array.isArray(node)?node.flatMap(walk):node?.props?[node,...walk(node.props.children)]:[];
 return walk(SolarCalendarDate({label:'سررسید',value,required:false,onChange:next=>{value=next;}}));
}
const toggle=()=>nodes().find(node=>node.props['aria-expanded']!==undefined);
const control=name=>nodes().find(node=>node.props['aria-label']===name);
assert.equal(nodes().some(node=>node.type==='input'),false,'typing is not required');
toggle().props.onClick();
control('ماه قبل').props.onClick();
assert.equal(control('سررسید — سال').props.value,1404);
assert.equal(control('سررسید — ماه').props.value,12);
assert.equal(nodes().filter(node=>node.props['aria-pressed']!==undefined).length,calendar.solarMonthDays(1404,12));
control('سررسید — سال').props.onChange({target:{value:'1403'}});
const leapDay=calendar.solarToIso(1403,12,30);
assert.ok(leapDay,'Esfand has day 30 in a leap year');
control(calendar.formatDate(leapDay)).props.onClick();
assert.equal(value,leapDay);
assert.equal(toggle().props['aria-expanded'],false);
nodes().find(node=>node.props.children==='پاک کردن تاریخ').props.onClick();
assert.equal(value,'');
console.log('PASS Persian calendar picker: rollover, leap Esfand, selection and optional reset without text input.');
