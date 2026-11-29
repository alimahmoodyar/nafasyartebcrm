import {hospitalPartStates} from '@/lib/hospital-parts-labels';

const fa=(n:number)=>n.toLocaleString('fa-IR');
type StockRow={batchId:string;code:string;partCode:string;name?:string;quantity?:number;available?:number;location?:string};

export function HospitalServiceStock({technician,warehouse,canSeeWarehouse}:{technician:StockRow[];warehouse:StockRow[];canSeeWarehouse:boolean}){
 const list=(rows:StockRow[])=>rows.length?rows.map(row=><div className="kv" key={row.batchId+'@'+(row.location||'')}>
  <p>{row.name||row.partCode} · بچ <bdi>{row.code}</bdi>{row.location?' · '+row.location:''}</p>
  <strong>{fa((row.quantity??row.available??0)/1000)} عدد</strong>
 </div>):<p>موجودی ثبت‌شده‌ای برای این بخش وجود ندارد.</p>;
 return <section className="flow-card"><h3>قطعات نزد من</h3><div className="detailgrid">{list(technician)}</div>
  {canSeeWarehouse&&<><h3>موجودی قابل برداشت انبار خدمات</h3><div className="detailgrid">{list(warehouse)}</div></>}
 </section>;
}

export function HospitalServiceReport({jobs,parts,states}:{jobs:{data:{state:string}}[];parts:{data:{state:string}}[];states:Record<string,string>}){
 return <section className="flow-card">
  <h3>عملکرد خدمات در محدودهٔ انتخاب‌شده</h3>
  <div className="stats">
   {[[jobs.length,'کل درخواست‌های خدمات'],[jobs.filter(job=>!['confirmed','declined'].includes(job.data.state)).length,'پرونده‌های باز'],
     [jobs.filter(job=>job.data.state==='confirmed').length,'خدمات تأییدشده'],[parts.length,'درخواست‌های قطعه']].map(([value,title])=>
    <div className="stat" key={title}><div><p>{title}</p><strong>{fa(Number(value))}</strong></div></div>)}
  </div>
  {[{rows:jobs,labels:states,title:'پرونده‌های خدمات'},{rows:parts,labels:hospitalPartStates,title:'گردش قطعه'}].map(({rows,labels,title})=>{
   const totals=new Map<string,number>();
   for(const row of rows)totals.set(row.data.state,(totals.get(row.data.state)||0)+1);
   return <section key={title}><h4>{title}</h4>{totals.size?<table><thead><tr><th scope="col">وضعیت</th><th scope="col">تعداد</th></tr></thead>
    <tbody>{[...totals].map(([state,total])=><tr key={state}><td>{labels[state]||state}</td><td>{fa(total)}</td></tr>)}</tbody></table>:
    <p>در این محدوده ردیفی ثبت نشده است.</p>}</section>;
  })}
 </section>;
}
