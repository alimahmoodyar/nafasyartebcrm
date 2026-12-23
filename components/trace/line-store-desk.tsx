import {useState} from 'react';
import {Boxes,ChevronLeft,ClipboardList,FolderKanban,LayoutGrid,ListChecks,PackageCheck,RotateCcw,Search,Users,X} from 'lucide-react';
import {lineCustodySection,lineWarehouseLinks} from '@/lib/line-warehouse-home';
import {parseWarehouseTarget} from '@/lib/warehouse-workspace';
import type {RoleHomeProps} from './line-manager-home';
import './central-keeper-desk.css';
import './line-store-desk.css';

const icons={inbound:ClipboardList,stock:Boxes,workers:Users,output:PackageCheck,returns:RotateCcw,projects:FolderKanban};
const groups=[
  {id:'materials',title:'مواد و موجودی خط',queue:'درخواست و دریافت مواد',icon:Boxes,tools:['inbound','stock','workers']},
  {id:'outputs',title:'دریافت تولیدات',queue:'خروجی و بسته‌بندی',icon:PackageCheck,tools:['output']},
  {id:'returns',title:'برگشت به انبار مرکزی',queue:'مغایرت برگشت',icon:RotateCcw,tools:['returns']},
  {id:'projects',title:'پروژه‌ها',queue:'تطبیق پروژه',icon:FolderKanban,tools:['projects']},
] as const;
type Group=typeof groups[number]['id'];
type Job=RoleHomeProps['work'][number];

// Group by the existing destinations. The original targets, including row IDs, pass through unchanged.
function jobGroup({section,target=''}:Job):Group|'other'{
  if(section==='build-projects')return 'projects';
  if(section==='warehouse'){
    const view=parseWarehouseTarget(target)?.view;
    if(view==='requests'||view==='stock')return 'materials';
  }
  if(section==='routine-production'&&target.startsWith('worker-custody:'))
    return lineCustodySection(target.slice('worker-custody:'.length))??'other';
  return 'other';
}

const normalize=(text:string)=>text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک')
  .replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d\s]/g,'').toLowerCase();
const count=(n:number)=>n.toLocaleString('fa-IR');

export function LineStoreDesk({profile,work,limited,loading,error,onNavigate}:RoleHomeProps){
  const [query,setQuery]=useState('');
  const [group,setGroup]=useState<Group|'all'>('all');
  const [filter,setFilter]=useState<Group|'all'|'other'>('all');
  const [limit,setLimit]=useState(6);
  const links=lineWarehouseLinks.filter(item=>profile.links.some(link=>link.section===item.section&&(link.target||'')===item.target));
  const tools=groups.filter(g=>links.some(link=>g.tools.some(id=>id===link.id)));
  const selected=tools.find(g=>g.id===group);
  const words=query.split(/\s+/).map(normalize).filter(Boolean);
  const matches=links.filter(link=>{
    const text=normalize(link.title+' '+link.hint);
    return (!selected||selected.tools.some(id=>id===link.id))&&words.every(word=>text.includes(word));
  });
  const jobs=work.map(item=>({item,group:jobGroup(item)}));
  const stages=groups.filter(g=>tools.includes(g)||jobs.some(job=>job.group===g.id));
  const others=jobs.filter(job=>job.group==='other').length;
  const active=(filter==='other'?others>0:stages.some(g=>g.id===filter))?filter:'all';
  const visible=active==='all'?jobs:jobs.filter(job=>job.group===active);
  const ready=!loading&&(!error||work.length>0);
  function showJobs(id:typeof filter){setFilter(id);setLimit(6)}
  function showTools(id:typeof group){setGroup(id);setQuery('')}

  return <section className="ck-desk ls-desk" aria-label="میز کار انبار خط تولید">
    <div className="ck-layout">
      <nav className="ck-side" aria-label="گروه ابزارهای خط">
        <button type="button" aria-current={!selected?'page':undefined} onClick={()=>showTools('all')}><LayoutGrid/>همهٔ ابزارها</button>
        <h3>گروه ابزارها</h3>
        {tools.map(({id,title,icon:Icon})=><button type="button" key={id} aria-current={selected?.id===id?'page':undefined} onClick={()=>showTools(id)}><Icon/>{title}</button>)}
      </nav>
      <div className="ck-body">
        <div className="ck-bar">
          <h2>میز کار انبار خط تولید</h2>
          <label className="ck-search">
            <Search aria-hidden="true"/>
            <input aria-label="جست‌وجوی ابزارهای خط" placeholder="نام ابزار یا کاری که می‌خواهید انجام دهید…" value={query}
              onChange={event=>{setQuery(event.target.value);setGroup('all')}}/>
            {query&&<button type="button" aria-label="پاک کردن جست‌وجو" onClick={()=>showTools('all')}><X/></button>}
          </label>
          <select className="ls-select" aria-label="گروه ابزارهای خط" value={selected?.id??'all'} onChange={event=>showTools(event.target.value as typeof group)}>
            <option value="all">همهٔ ابزارها</option>
            {tools.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </div>
        <section className="ck-quick ls-tools" aria-label="ابزارهای انبار خط تولید">
          {matches.map(({id,title,hint,section,target})=>{
            const Icon=icons[id];
            return <button type="button" key={id} data-line-tool={id} onClick={()=>onNavigate(section,target)}>
              <Icon/><span>{title}<small>{hint}</small></span><ChevronLeft aria-hidden="true"/>
            </button>;
          })}
        </section>
        {!matches.length&&<p role="status" className="ck-empty">{links.length?'ابزاری با این عبارت پیدا نشد.':'برای این نقش ابزاری در دسترس نیست.'}</p>}
        <section className="ck-board" aria-label="کارهای منتظر اقدام">
          <div className="ck-bar">
            <h3><ListChecks/>کارهای منتظر اقدام</h3>
            <button type="button" onClick={()=>onNavigate('tasks')}>مشاهده همهٔ کارها<ChevronLeft/></button>
          </div>
          {loading&&<p role="status" className="ck-empty">در حال دریافت کارتابل…</p>}
          {error&&<p role="alert" className="ck-empty">{error}</p>}
          {ready&&<>
            {limited&&<small role="status">تعدادها فقط برای کارهای دریافت‌شده‌اند. فهرست کامل را در «مشاهده همهٔ کارها» ببینید.</small>}
            <div className="ck-stages" role="group" aria-label="فیلتر کارهای خط">
              {stages.map(({id,queue,icon:Icon})=><button type="button" key={id} aria-pressed={active===id}
                onClick={()=>showJobs(active===id?'all':id)}>
                <span><Icon/><strong>{count(jobs.filter(job=>job.group===id).length)}</strong></span>{queue}
              </button>)}
            </div>
            <div className="ck-bar ls-filters">
              <button type="button" aria-pressed={active==='all'} onClick={()=>showJobs('all')}>همه ({count(jobs.length)})</button>
              {!!others&&<button type="button" aria-pressed={active==='other'} onClick={()=>showJobs('other')}>سایر کارها ({count(others)})</button>}
            </div>
            {!visible.length&&<p className="ck-empty" role="status">{limited?'در بخش دریافت‌شده کاری برای نمایش نیست.':active==='all'?'کاری در انتظار اقدام نیست.':'در این گروه کاری باقی نمانده است.'}</p>}
            {visible.slice(0,limit).map(({item})=><div className="line-manager-job" key={item.id}>
              <div><strong>{item.title}</strong>{(item.reference||item.context)&&<small>{[item.context,item.reference].filter(Boolean).join(' · ')}</small>}</div>
              <button type="button" className="btn primary" aria-label={'باز کردن کار: '+item.title}
                onClick={()=>onNavigate(item.section||'tasks',item.target)}>باز کردن کار<ChevronLeft/></button>
            </div>)}
            {visible.length>limit&&<button type="button" className="btn ls-more" onClick={()=>setLimit(n=>n+6)}>نمایش بیشتر ({count(visible.length-limit)} کار دیگر)</button>}
          </>}
        </section>
      </div>
    </div>
  </section>;
}
