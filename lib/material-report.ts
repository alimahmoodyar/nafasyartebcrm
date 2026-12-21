import {materialCodes} from './material-public-codes';
import {AccessError} from './authorization';
import {duplicateGroups,materialDuplicateReport} from './material-duplicate-report';
import {materialNameKey} from './material-identity';

type Master={id:string;code:string;accountingCode:string|null;name:string;unit:string;kind:string|null;archived:number;revision:number;created:string;hasSource:number;importKind:string|null};
const groupNames={both:'byBoth',accounting:'byAccounting',name:'byName',internal:'byCode'} as const;
type Group=keyof typeof groupNames;
const kinds=Object.keys(groupNames) as Group[];
const invalid=(message:string,status=400):never=>{throw new AccessError(message,status)};

async function loadReport(db:D1Database,details:boolean,codes:Awaited<ReturnType<typeof materialCodes>>){
 const started=Date.now();
 // One narrow read for ordinary reports. No file data, supplier contacts, notes or transaction payloads.
 async function basic(){
  const rows=(await db.prepare("SELECT id,created,revision,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.unit') unit,json_extract(data,'$.kind') kind,json_extract(data,'$.accountingCode') accountingCode,json_extract(data,'$.importKind') importKind,coalesce(json_extract(data,'$.importSource'),'')<>'' hasSource,coalesce(json_extract(data,'$.deletedAt'),'')<>'' archived FROM flow_entities WHERE type='material' ORDER BY id LIMIT 20001").all<Master>()).results;
  if(rows.length>20000)invalid('سقف گزارش ۲۰ هزار شناسنامه است. گزارش ناقص ارائه نشد.',409);
  return {report:duplicateGroups(rows),materials:rows.map(({hasSource,importKind,...m})=>({...m,origin:importKind||(hasSource?'import_unspecified':'unknown')}))};
 }
 const {report,materials}=details?await materialDuplicateReport(db).then(report=>({report,materials:report.materials})):await basic();
 const index=new Map<string,Partial<Record<Group,string[]>>>();
 for(const kind of kinds)for(const {ids} of report[groupNames[kind]]){
  for(const id of ids){
   const links=index.get(id)||{};
   links[kind]=ids;
   index.set(id,links);
  }
 }
 const {total,asOf,affected,missingAccounting,groupCounts}=report;
 return {id:crypto.randomUUID(),started,aliases:codes.active,meta:{total,asOf,affected,missingAccounting,groupCounts},index,
  rows:materials.map(row=>({row:codes.project(row),keys:[row.name,row.code,codes.display(row.code),row.accountingCode].map(materialNameKey)}))};
}
type Snapshot=Awaited<ReturnType<typeof loadReport>>;
type Slot={value?:Snapshot;busy?:boolean};
// At most one catalog and one dependency snapshot per DB in this isolate. Authorization precedes every lookup.
// Never share an in-flight promise across worker requests or enqueue a second costly computation.
const caches=new WeakMap<D1Database,{basic:Slot;details:Slot}>();
export function invalidateMaterialReports(db:D1Database){caches.delete(db)}
export async function readMaterialReport(db:D1Database,p:URLSearchParams){
 const view=p.get('view')??'summary',group=p.get('group') as Group|null,raw=p.get('query')??'',query=materialNameKey(raw);
 const limit=Number(p.get('limit')??10),offset=Number(p.get('offset')??0),snapshot=p.get('snapshot'),fresh=p.get('fresh')==='true';
 const details=view==='dependencies';
 const codes=await materialCodes(db);
 if(view==='lookup'){
  if(!/^[0-9]{2,12}$/.test(query)||snapshot||offset||group||raw.length>100)invalid('کد داخلی دقیق کالا را وارد کنید.');
  const result=await db.prepare("SELECT id,revision,created,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.accountingCode') accountingCode,json_extract(data,'$.unit') unit,coalesce(json_extract(data,'$.deletedAt'),'')<>'' archived FROM flow_entities WHERE id=? AND type='material'").bind('material:'+codes.resolve(query)).first<{code:string}>();
  return {view,asOf:new Date().toISOString(),reused:false,matched:result?1:0,items:result?[codes.project(result)]:[],nextOffset:null};
 }
 if(!['summary','catalog','duplicates','dependencies'].includes(view)||raw.length>100||((raw||view==='catalog')&&query.length<2)
  ||(group!==null&&(!kinds.includes(group)||view==='summary'||view==='catalog'))||(view==='summary'&&(raw||offset))
  ||!Number.isInteger(limit)||limit<1||limit>25||!Number.isInteger(offset)||offset<0||offset>20000
  ||(offset&&!snapshot)||(snapshot&&fresh))invalid('فیلتر یا صفحه نامعتبر است. برای جست‌وجو حداقل دو نویسه و برای ادامه شناسهٔ گزارش لازم است.');
 let slots=caches.get(db);
 if(!slots){slots={basic:{},details:{}};caches.set(db,slots)}
 const slot=details?slots.details:slots.basic;
 let data=slot.value;
 const age=data?Date.now()-data.started:Infinity;
 if(age<0||age>=120000||data?.aliases!==codes.active)data=slot.value=undefined;
 if(snapshot&&data?.id!==snapshot)invalid('گزارش قبلی در دسترس نیست. از صفحهٔ اول شروع کنید.',409);
 if(fresh&&data&&age<10000)invalid('برای تهیهٔ دوبارهٔ گزارش ده ثانیه صبر کنید.',429);
 const reused=!!data&&!fresh;
 if(!data||fresh){
  if(slots.basic.busy||slots.details.busy)invalid('گزارش دیگری در حال تهیه است.',429);
  slot.busy=true;
  try{data=slot.value=await loadReport(db,details,codes)}finally{slot.busy=false}
 }
 const {index,rows,meta}=data;
 const base={...meta,view,snapshot:data.id,reused,ageSeconds:Math.max(0,Math.floor((Date.now()-data.started)/1000)),includesArchived:true};
 if(view==='summary')return base;
 const selected=new Set<string>();
 const expanded=new Set<string[]>();
 for(const {row,keys} of rows){
  if(query&&!keys.some(k=>k.includes(query)))continue;
  if(view==='catalog'){selected.add(row.id);continue}
  const links=index.get(row.id);
  if(!links)continue;
  for(const k of group?[group]:kinds){
   const ids=links[k];if(!ids||expanded.has(ids))continue;
   expanded.add(ids);for(const id of ids)selected.add(id);
  }
 }
 const matches=rows.filter(({row})=>selected.has(row.id));
 const items=matches.slice(offset,offset+limit).map(({row})=>{
  const links=index.get(row.id);
  return {...row,groupSizes:Object.fromEntries(kinds.map(k=>[k,links?.[k]?.length||0]))};
 });
 return {...base,matched:matches.length,offset,nextOffset:offset+items.length<matches.length?offset+items.length:null,items};
}
