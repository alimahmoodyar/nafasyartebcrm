'use client';
import {useEffect,useRef,useState} from 'react';
import {MaterialName} from './material-thumbnail';
import {formatDateTime} from '@/lib/persian-date';
import type {HistoryFilter} from '@/lib/warehouse-history';
const amount=(v:number|null)=>v===null?'—':(v/1000).toLocaleString('fa-IR',{maximumFractionDigits:3});
export function WarehouseHistoryPanel({demo,initial={},workspace='',caseView=false}:{caseView?:boolean;workspace?:string;demo:boolean;initial?:HistoryFilter}){
 const epoch=useRef(0);
 const [query,setQuery]=useState(initial.code||initial.query||''),[context,setContext]=useState(initial),[data,setData]=useState<any>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[selected,setSelected]=useState<any>(null),[busy,setBusy]=useState('');
 useEffect(()=>{setQuery(initial.code||initial.query||'');setContext(initial);setSelected(null);},[initial.code,initial.query,initial.kind,initial.itemId]);
 useEffect(()=>{if(demo)return;epoch.current++;let cancelled=false;setLoading(true);setBusy('');setData(null);setSelected(null);setError('');const timer=setTimeout(()=>{const p=new URLSearchParams(context.code?{code:context.code,kind:context.kind||''}:context.itemId?{itemId:context.itemId}:{query});if(workspace)p.set('workspace',workspace);void fetch('/api/warehouse/history?'+p,{cache:'no-store'}).then(async r=>{const d:any=await r.json();if(!r.ok)throw Error(d.error);if(!cancelled)setData(d);}).catch(e=>{if(!cancelled)setError(e.message)}).finally(()=>{if(!cancelled)setLoading(false)});},250);return()=>{cancelled=true;clearTimeout(timer)};},[demo,query,context.code,context.kind,context.itemId,workspace]);
 async function open(item:any){const generation=++epoch.current;setBusy(item.id);setSelected(null);setError('');try{const r=await fetch('/api/warehouse/history?'+new URLSearchParams({itemId:item.id,...(workspace?{workspace}:{})}),{cache:'no-store'}),d:any=await r.json();if(!r.ok)throw Error(d.error);if(generation===epoch.current)setSelected(d.items[0]);}catch(e:any){if(generation===epoch.current)setError(e.message)}finally{if(generation===epoch.current)setBusy('')}}
 if(demo)return <p className="notice">برای مشاهدهٔ گردش واقعی وارد اطلاعات شرکت شوید.</p>;
 return <section className="panel"><style>{`
 .opening-history{width:100%;margin-block:12px;text-align:right}
 .opening-history th,.opening-history td{padding:10px 8px;text-align:right}
 .opening-history th{background:#eff4f9;color:#465e78}
 .opening-history td{border-bottom:1px solid #dfe7ef}
 .opening-history small{color:#10624d}
 @media(max-width:760px){
  .opening-history,.opening-history tbody,.opening-history tr{display:block}
  .opening-history thead{position:absolute;clip-path:inset(100%);height:1px;width:1px;overflow:hidden}
  .opening-history tr{border:1px solid #dce5ee;border-radius:12px;margin-bottom:10px}
  .opening-history td{display:grid;grid-template-columns:42% minmax(0,1fr);align-items:center;padding:6px 10px;overflow-wrap:anywhere}
  .opening-history td::before{content:attr(data-col);font-size:12px;color:#465e78}
  .opening-history td>*{grid-column:2}
  .opening-history td:last-child{border:0}
 }`}</style><div className="inside"><label className="field">جست‌وجو با نام یا کد کالا، بچ یا سریال<input type="search" value={query} onChange={e=>{epoch.current++;setQuery(e.target.value);setContext({})}} placeholder="نام یا کد کالا را وارد کنید"/></label>
 {error&&<p role="alert" className="notice error">{error}</p>}{loading&&<p role="status">در حال دریافت…</p>}
 {data&&<div style={{overflowX:'auto'}}><table className={caseView||data.items.some((i:any)=>i.originLabel)?'opening-history':undefined}><thead><tr>{['کالا / محصول','کد کالا','بچ / سریال','موجودی مجاز فعلی','واحد',''].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{data.items.map((item:any)=><tr data-pair-row={JSON.stringify(item.id)} key={item.id}><td data-col="کالا / محصول"><MaterialName materialId={item.materialId} name={item.name}/>{item.originLabel&&<small style={{display:'block'}}>{item.originLabel}</small>}</td><td data-col="کد کالا"><bdi dir="ltr">{item.itemCode||'—'}</bdi></td><td data-col="بچ / سریال"><button type="button" className="link" disabled={!!busy} onClick={()=>void open(item)}><bdi dir="ltr">{item.code}</bdi></button></td><td data-col="موجودی مجاز فعلی">{amount(item.quantity)}</td><td data-col="واحد">{item.unit}</td><td data-col="جزئیات"><button type="button" className="link" disabled={!!busy} onClick={()=>void open(item)}>{busy===item.id?'در حال دریافت…':'گردش'}</button></td></tr>)}</tbody></table>{!data.items.length&&<p className="empty">کالا یا بچ مطابق جست‌وجو در دسترسی شما نیست.</p>}</div>}
 {selected&&<section aria-label={'گردش '+selected.code}><h3>{selected.name} · <bdi dir="ltr">{selected.code}</bdi></h3>{selected.originLabel&&<p className="notice">منشأ · {selected.originLabel}</p>}<div style={{overflowX:'auto'}}><table className={caseView||selected.originLabel||selected.movements.some((m:any)=>m.actorName!==undefined)?'opening-history':undefined}><thead><tr>{['تاریخ','عملیات','مبدأ / وضعیت','مقصد / وضعیت','انبارهای مرتبط','مقدار','سند عملیات'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{selected.movements.map((m:any)=><tr data-pair-row={JSON.stringify(m.id)} key={m.id}><td data-col="تاریخ">{formatDateTime(m.at)}</td><td data-col="عملیات"><span>{m.label}</span>{m.actorName!==undefined&&<small style={{display:'block',overflowWrap:'anywhere'}}>ثبت‌کننده · {m.actorName||'نام در دسترس نیست'}</small>}</td><td data-col="مبدأ / وضعیت">{m.from}</td><td data-col="مقصد / وضعیت">{m.to}</td><td data-col="انبارهای مرتبط">{m.warehouses||'در سابقه مشخص نشده'}</td><td data-col="مقدار">{amount(m.quantity)} {selected.unit}</td><td data-col="سند عملیات"><bdi dir="ltr">{m.id}</bdi></td></tr>)}</tbody></table>{!selected.movements.length&&<p className="empty">گردش انبار ثبت‌شده‌ای در دسترسی شما نیست.</p>}</div></section>}
 </div></section>;
}
