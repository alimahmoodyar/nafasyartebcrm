'use client';
import { ArrowRight, CarFront, ChevronLeft } from 'lucide-react';
import '@/components/trace/line-manager-home.css';
import './fleet.css';
import './documents.css';
import {CostEntry,FleetCosts} from '@/components/trace/fleet-costs';
import type {CostSource} from '@/lib/fleet-cost-contract';
import {localDay} from '@/lib/persian-date';
import {DocumentFields,FleetSummary,VehicleDocs} from './documents';
import {kinds,type DocumentKind} from '@/lib/fleet-documents';
import { useEffect, useRef, useState } from 'react';
const labels: Record<string, string> = {
  register: 'ثبت خودرو',
  assign: 'تخصیص خودرو',
  cancel: 'لغو تخصیص',
  pickup: 'تحویل گرفتن خودرو',
  return: 'تحویل دادن خودرو',
  reading: 'ثبت کیلومتر',
  daily: 'شروع کار امروز',
  accept: 'تأیید دریافت خودرو',
  correct: 'برگشت برای اصلاح',
  workshop: 'تأیید عودت و انتقال به تعمیرگاه',
  release: 'بازگشت از تعمیرگاه',
  interval: 'تعریف بازهٔ تعویض قطعه',
  service: 'ثبت سرویس انجام‌شده',
  repair: 'درخواست تعمیر',
  resolve: 'ثبت نتیجهٔ تعمیر',
  fine: 'ثبت خلافی',
  confirm_fine: 'تأیید انتساب به راننده',
  fine_response: 'ارسال رسید یا توضیح',
  settle: 'تأیید تسویهٔ جریمه',
};
const states: Record<string, string> = {
  free: 'آزاد',
  reserved: 'منتظر دریافت راننده',
  held: 'در اختیار راننده',
  return_review: 'منتظر تأیید عودت',
  history: 'سوابق من',
  workshop: 'در تعمیرگاه',
};
const fmt = (n: number) => n.toLocaleString('fa-IR'),
  when = (t: string) =>
    new Date(t).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
async function api(url: string, body?: unknown) {
  const r = await fetch('/api/fleet' + url, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const j: any = await r.json();
  if (!r.ok) throw Error(j.error || 'عملیات انجام نشد.');
  return j;
}
async function picture(file: File) {
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1000 / Math.max(img.height, img.width)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('خواندن عکس ممکن نیست.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4, 0.25]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= 110000) return data;
    }
    throw Error('حجم عکس زیاد است.');
  } finally {
    img.close();
  }
}
export default function Fleet() {
  const [data, setData] = useState<any>(),
    [id, select] = useState(''),
    [mode, setMode] = useState(''),
    [kind, setKind] = useState('independent'),
    [mission, setMission] = useState(''),
    [item, setItem] = useState(''),
    [err, error] = useState(''),
    [busy, lock] = useState(false),
    [images, photos] = useState<string[]>([]),
    [sheet, setSheet] = useState<any[]>([]),
    [fineRow, setFineRow] = useState<any>(null);
  const [target,focusDoc]=useState<DocumentKind|null>(null);
  const [ledger,showLedger]=useState(''), [cost,startCost]=useState<{source?:CostSource}|null>(null);
  const [costMessage,setCostMessage]=useState('');
  function beginCost(source?:CostSource){open('');showLedger('');startCost({source});}
  const [savedDoc,saved]=useState('');
  function focusVehicle(key:string,kind:DocumentKind){
    select(key);focusDoc(kind);open('');
    if(key===id)document.getElementById('fleet-'+kind)?.scrollIntoView({block:'center'});
  }
  const [pendingAssignment, setPendingAssignment] = useState('');
  const [fromOffice, setFromOffice] = useState(false);
  useEffect(() => {
    const q=new URLSearchParams(window.location.search);
    setFromOffice(q.get('from')==='office-manager');
    const doc=q.get('doc') as DocumentKind;
    if(q.get('vehicle')&&kinds.includes(doc)){select(q.get('vehicle')!);focusDoc(doc);}
  }, []);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (mode) formRef.current?.scrollIntoView({ block: 'start' });
  }, [mode, item]);
  const version = useRef(0),
    retry = useRef({ key: '', id: '' });
  async function load(key = id) {
    const n = ++version.current;
    try {
      const j = await api(key ? '?vehicle=' + encodeURIComponent(key) : '');
      if (n === version.current) setData(j);
    } catch (e) {
      if (n === version.current) error(String(e));
    }
  }
  useEffect(() => {
    setData(undefined);
    startCost(null);showLedger('');setCostMessage('');
    setMode('');
    photos([]);
    setSheet([]);
    void load(id);
    return () => {
      version.current++;
    };
  }, [id]);
  const v = data?.vehicles.find((x: any) => x.id === id),
    m = data?.missions.find((x: any) => x.id === mission),
    manager = data?.manager;
  useEffect(() => {
    if (data && pendingAssignment && id === pendingAssignment) {
      setMode('assign');
      setPendingAssignment('');
    }
  }, [id, data, pendingAssignment]);
  useEffect(()=>{
    if(v&&manager&&target&&!mode)document.getElementById('fleet-'+target)?.scrollIntoView({block:'center'});
  },[v,manager,target,mode]);
  function open(action: string, ref = '') {
    saved('');
    startCost(null);setCostMessage('');
    setMode(action);
    setItem(ref);
    error('');
    setFineRow(null);
    retry.current = { key: '', id: '' };
  }
  const btn = (action: string, ref = '') => (
    <button type="button" className={action === 'register' ? 'btn primary' : 'btn'} onClick={() => open(action, ref)}>
      {labels[action]}
    </button>
  );
  const field = (
    key: string,
    title: string,
    type = 'text',
    required = true,
    value: any = '',
  ) => (
    <label className="field">
      {title}
      <input
        name={key}
        type={type}
        required={required}
        defaultValue={value}
        min={type === 'number' ? 0 : undefined}
        accept={type === 'file' ? 'image/*' : undefined}
      />
    </label>
  );
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    lock(true);
    error('');
    try {
      const body: any = {
        mode,
        vehicle: id,
        revision: v?.revision || 0,
        confirmed: true,
      };
      for (const [k, val] of form.entries()) {
        if (val instanceof File) {
          if (val.size) body[k] = await picture(val);
        } else if (val !== '') {
          body[k] = ['km', 'step', 'warning', 'amount', 'discount'].includes(k)
            ? Number(val)
            : ['date', 'from', 'to'].includes(k)
              ? new Date(
                  (val.length === 10 ? val + 'T00:00' : val) + '+03:30',
                ).toISOString()
              : val;
        }
      }
      if (mode==='document'&&(!body.start||!body.end))throw Error('تاریخ شروع و پایان را به شمسی وارد کنید.');
      if (item && mode!=='document') body.item = item;
      const key = JSON.stringify(body);
      if (key !== retry.current.key)
        retry.current = { key, id: crypto.randomUUID() };
      const res = await api('', { ...body, id: retry.current.id });
      open('');
      if (mode==='document') saved(body.item?'تمدید ثبت شد و دورهٔ قبلی در سوابق ماند.':'مدرک ثبت شد و یادآوری سررسید فعال است.');
      if (mode === 'register') select(res.id);
      else await load();
    } catch (e) {
      error(String(e));
    } finally {
      lock(false);
    }
  }
  async function evidence(key: string) {
    try {
      const result = await api('?evidence=' + encodeURIComponent(key));
      photos(Object.values(result.photos));
    } catch (e) {
      error(String(e));
    }
  }
  async function readSheet(file?: File) {
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.read(await file.arrayBuffer());
      setSheet(
        XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]]).slice(0, 500),
      );
      error('');
    } catch {
      error('فایل خوانده نشد.');
    }
  }
  return (
    <main className="shell line-manager-home fleet-workspace" dir="rtl">
      <nav className="workspace-breadcrumb fleet-breadcrumb" aria-label="مسیر صفحه">
        <span className="role-brand-lockup"><img src="/brand/nafasyar-icon.svg" alt="" /><strong>نفس‌یار طب</strong></span>
        <a className="btn" href={fromOffice ? '/?workspace=office-manager' : '/'}>
          <ArrowRight size={18} aria-hidden="true" />
          {fromOffice ? 'بازگشت به خانهٔ نقش' : 'بازگشت به خانه'}
        </a>
      </nav>
      <header className="line-manager-hero">
        <div><p>{manager || fromOffice ? 'اداری و اموال' : 'خودروهای شرکت'}</p><h1>{data && !manager ? 'خودروی من' : 'مدیریت خودروها'}</h1></div>
        {manager && <div className="line-manager-hero-actions">{btn('register')}</div>}
      </header>
      {!data && !err && <p role="status">در حال دریافت خودروها…</p>}
      {err && (
        <p role="alert" className="notice error">
          {err}{' '}
          <button
            type="button"
            className="btn"
            onClick={() => {
              error('');
              void load();
            }}
          >
            تازه‌سازی
          </button>
        </p>
      )}
      {data && (
        <>
          <div className="fc-links">
            <button type="button" className="btn" aria-expanded={ledger==='mine'} onClick={()=>showLedger(ledger==='mine'?'':'mine')}>هزینه‌ها و مطالبات من</button>
            {manager&&<button type="button" className="btn" aria-expanded={ledger==='office'} onClick={()=>showLedger(ledger==='office'?'':'office')}>بررسی هزینه‌ها و گزارش خودروها</button>}
          </div>
          {ledger==='mine'&&<FleetCosts key="mine" view="mine"/>}
          {manager&&ledger==='office'&&<FleetCosts key="office" view="office"/>}
          {manager&&<FleetSummary vehicles={data.vehicles} today={data.today} focus={focusVehicle}/>}
          {manager && data.missions.length > 0 && (
            <section>
              <h2>درخواست‌های خودرو از مأموریت‌ها</h2>
              <div className="line-manager-queue">
              {data.missions.map((x: any) => (
                <div className="line-manager-job" key={x.id}>
                  <div><strong>{x.title}</strong><small>{x.from?.replace('T', ' ') || 'شروع تعیین نشده'}</small></div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const free = data.vehicles.find(
                        (c: any) => c.stage === 'free',
                      );
                      if (!free) {
                        error('خودروی آزاد موجود نیست.');
                        return;
                      }
                      setKind('mission');
                      setMission(x.id);
                      select(free.id);
                      setPendingAssignment(free.id);
                    }}
                  >
                    تخصیص خودرو
                  </button>
                </div>
              ))}
              </div>
            </section>
          )}
          {!manager &&
            !data.vehicles.some((x: any) => x.driver === data.me) && (
              <p>خودروی فعالی در اختیار شما نیست.</p>
            )}
          <section aria-label="فهرست خودروها">
            <h2>خودروها</h2>
            {manager && !data.vehicles.length && <p>هنوز خودرویی ثبت نشده است.</p>}
            <div className="line-warehouse-tools">
            {data.vehicles.map((x: any) => (
              <button type="button" className="line-manager-tile line-warehouse-tile" aria-pressed={id === x.id} key={x.id} onClick={() => {focusDoc(null);saved('');select(x.id);}}>
                <span className="line-manager-icon"><CarFront size={20} aria-hidden="true" /></span>
                <span className="line-warehouse-tile-copy">
                  <strong>{x.name} · {x.plate}</strong>
                  <small>{states[x.stage]} {x.driverName}{x.kind === 'routine' ? ' · تخصیص مستمر تدارکات' : ''}</small>
                </span>
                <ChevronLeft size={17} className="line-warehouse-arrow" aria-hidden="true" />
              </button>
            ))}
            </div>
          </section>
          {v && (
            <section className="panel fleet-detail" aria-label="پروندهٔ خودرو">
              <div className="inside">
                <h2>
                  {v.name} · {v.plate}
                </h2>
                <p>
                  {states[v.stage]} {v.driverName}{' '}
                  {v.km != null && ' · ' + fmt(v.km) + ' کیلومتر'} {v.specs}
                </p>
                {v.from && (
                  <p>
                    شروع پیشنهادی {when(v.from)}{' '}
                    {v.to && ' · بازگشت تقریبی ' + when(v.to)}{' '}
                    {v.stage === 'held' &&
                      Date.parse(v.to) < Date.now() &&
                      ' · نیازمند پیگیری بازگشت'}
                  </p>
                )}
                {v.stage === 'return_review' && (
                  <p>
                    دریافت راننده · {when(v.pickupAt)} · {fmt(v.pickupKm)}{' '}
                    کیلومتر
                    <br />
                    عودت راننده · {when(v.returnAt)} · {fmt(v.km)} کیلومتر
                    <br />
                    مسافت طی‌شده · {fmt(v.km - v.pickupKm)} کیلومتر
                  </p>
                )}
                {v.correction && <p>{v.correction}</p>}
                <div className="actions">
                  {manager && v.stage === 'workshop' && btn('release')}
                  {manager && v.stage === 'free' && btn('assign')}
                  {manager && v.stage === 'reserved' && btn('cancel')}
                  {v.driver === data.me &&
                    v.stage === 'reserved' &&
                    btn('pickup')}
                  {v.driver === data.me && v.stage === 'held' && (
                    <>
                      {v.kind === 'routine' &&
                        v.day !==
                          new Date().toLocaleDateString('en-CA', {
                            timeZone: 'Asia/Tehran',
                          }) &&
                        btn('daily')}
                      {btn('reading')}
                      {btn('repair')}
                      {btn('return')}
                    </>
                  )}
                  {manager && v.stage === 'return_review' && (
                    <>
                      {btn('accept')}
                      {btn('workshop')}
                      {btn('correct')}
                    </>
                  )}
                </div>
                <div className="fc-links">
                  {(manager||(v.driver===data.me&&v.stage==='held'))&&<button type="button" className="btn primary" onClick={()=>beginCost()}>ثبت هزینه خودرو</button>}
                  <button type="button" className="btn" aria-expanded={ledger==='car'} onClick={()=>showLedger(ledger==='car'?'':'car')}>هزینه‌های این خودرو</button>
                </div>
                {costMessage&&<p role="status" className="notice">{costMessage}</p>}
                {cost&&<CostEntry key={cost.source?.id||'manual'} car={v} source={cost.source} manager={manager} today={data.today} picture={picture} close={ok=>{
                  startCost(null);showLedger('');
                  if(ok)setCostMessage(manager?'هزینه برای بررسی مدیر مالی ارسال شد.':'هزینه برای بررسی مسئول دفتر ارسال شد.');
                }}/>}
                {ledger==='car'&&<FleetCosts key={v.id} view={manager?'office':'mine'} vehicle={v.id}/>}
                {manager && (
                  <>
                    {savedDoc&&<p role="status" className="notice">{savedDoc}</p>}
                    <VehicleDocs fileCost={beginCost} key={v.id} v={v} today={data.today} api={api} selected={target||''}
                      edit={kind=>{focusDoc(kind);open('document',kind);}}/>
                    <h3>سرویس و نگهداری</h3>
                    {btn('interval')} {btn('service')}
                  </>
                )}
                {Object.entries(v.services || {}).map(
                  ([p, s]: [string, any]) => (
                    <p key={p}>
                      {p} · هر {fmt(s.step)} کیلومتر ·{' '}
                      {s.last == null
                        ? 'آخرین تعویض ثبت نشده'
                        : (s.last + s.step - v.km <= s.warning
                            ? 'هشدار سرویس · '
                            : '') +
                          fmt(s.last + s.step - v.km) +
                          ' کیلومتر تا تعویض'}
                    </p>
                  ),
                )}
                {manager && (
                  <>
                    <h3>تعمیرات و خلافی</h3>
                    {v.repairs?.map((r: any) => (
                      <p key={r.id}>
                        {r.note} · {r.done || btn('resolve', r.id)}
                      </p>
                    ))}
                    {btn('fine')}
                    <details>
                      <summary>ورود خلافی از اکسل</summary>
                      <p>
                        ستون‌ها را با عنوان «شناسه»، «تاریخ» و «مبلغ» (تومان)
                        وارد کنید. تاریخ را به‌صورت متن میلادی با ساعت بنویسید.
                      </p>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={(e) => void readSheet(e.target.files?.[0])}
                      />
                      {sheet.map((r, i) => (
                        <button
                          className="btn"
                          key={i}
                          onClick={() => {
                            setMode('fine');
                            setItem('');
                            setFineRow(r);
                          }}
                        >
                          {String(r['شناسه'] || 'بدون شناسه')} · بررسی و ثبت
                        </button>
                      ))}
                    </details>
                    {v.fines?.map((f: any) => (
                      <p key={f.id}>
                        {f.ref} · {fmt(f.amount)} تومان · {f.response}{' '}
                        {data.members.find((u: any) => u.id === f.driver)
                          ?.name || 'راننده نامشخص'}{' '}
                        ·{' '}
                        {f.paid
                          ? 'تسویه شد'
                          : f.confirmed
                            ? btn('settle', f.id)
                            : btn('confirm_fine', f.id)}
                      </p>
                    ))}
                  </>
                )}
                {!manager &&
                  v.fines?.map((f: any) => (
                    <p key={f.id}>
                      {f.ref} · {fmt(f.amount)} تومان ·{' '}
                      {f.paid ? 'تسویه شد' : btn('fine_response', f.id)}
                    </p>
                  ))}
                <details className="fleet-history" open={v.stage === 'return_review'}>
                  <summary>سوابق، عکس‌ها و کیلومتر</summary>
                  {data.events.map((ev: any) => (
                    <p key={ev.id}>
                      {when(ev.at)} · {labels[ev.mode]} · {ev.actor} {ev.part}{' '}
                      {ev.km != null && fmt(ev.km) + ' کیلومتر'}{' '}
                      {ev.date && when(ev.date)} {ev.note}{' '}
                      {manager&&['service','resolve','fine'].includes(ev.mode)&&ev.amount!==0&&
                        <button type="button" className="btn" onClick={()=>beginCost({id:ev.id,category:ev.mode,amount:ev.amount,ref:ev.ref,km:ev.km,day:localDay(ev.date||ev.at),description:ev.part||ev.note})}>ثبت هزینه از این سابقه</button>}
                      {ev.photos && (
                        <button
                          className="btn"
                          onClick={() => void evidence(ev.id)}
                        >
                          نمایش عکس‌ها
                        </button>
                      )}
                    </p>
                  ))}
                  {images.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      width="220"
                      alt="عکس ثبت‌شدهٔ خودرو"
                    />
                  ))}
                </details>
              </div>
            </section>
          )}
          {mode && (
            <form key={mode + item} ref={formRef} className="panel fleet-form" onSubmit={submit}>
              <fieldset className="inside" disabled={busy}>
                <legend>{mode==='document'?(v.documents?.[item]?'تمدید مدرک':'ثبت اولیه مدرک'):labels[mode]}</legend>
                {mode==='document'&&manager&&<DocumentFields kind={item as DocumentKind} v={v}/>}
                {mode==='document'&&err&&<p className="notice error" role="alert">{err}</p>}
                {mode === 'register' && (
                  <>
                    {field('name', 'نام و مدل')}
                    {field('plate', 'پلاک')}
                    {field('note', 'رنگ، سال ساخت و مشخصات', 'text', false)}
                    {field('photo', 'عکس خودرو', 'file')}
                    {field('km', 'کیلومتر فعلی', 'number')}
                  </>
                )}
                {mode === 'assign' && (
                  <>
                    <label className="field">
                      نوع تخصیص
                      <select
                        name="kind"
                        value={kind}
                        onChange={(e) => setKind(e.target.value)}
                      >
                        <option value="independent">مستقل</option>
                        <option value="mission">مأموریت تأییدشده</option>
                        <option value="routine">مستمر تدارکات</option>
                      </select>
                    </label>
                    {kind === 'mission' && (
                      <label className="field">
                        مأموریت
                        <select
                          name="mission"
                          required
                          value={mission}
                          onChange={(e) => setMission(e.target.value)}
                        >
                          <option value="">انتخاب کنید</option>
                          {data.missions.map((x: any) => (
                            <option key={x.id} value={x.id}>
                              {x.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="field">
                      راننده
                      <select name="driver" required>
                        {data.members
                          .filter(
                            (x: any) =>
                              kind !== 'mission' || m?.members.includes(x.id),
                          )
                          .map((x: any) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div key={kind + mission}>
                    {kind === 'mission' && m?.scheduledBy && <small>آخرین ثبت زمان · {m.scheduledBy}</small>}
                      {field(
                        'from',
                        'شروع پیشنهادی',
                        'datetime-local',
                        true,
                        kind === 'mission' ? m?.from : '',
                      )}
                      {kind !== 'routine' &&
                        field(
                          'to',
                          'بازگشت تقریبی',
                          'datetime-local',
                          false,
                          kind === 'mission' ? m?.to : '',
                        )}
                    </div>
                  </>
                )}
                {['daily', 'pickup'].includes(mode) && (
                  <p className="notice">
                    پیش از حرکت، سطح روغن موتور و آب خودرو را بررسی کنید.
                  </p>
                )}
                {['pickup', 'return', 'daily', 'reading', 'service'].includes(
                  mode,
                ) && field('km', 'عدد کیلومتر', 'number', true, v?.km)}
                {['pickup', 'return'].includes(mode) && (
                  <>
                    {field('body', 'عکس بدنه', 'file')}
                    {field('meter', 'عکس کیلومترشمار', 'file')}
                    {field('note', 'آسیب یا توضیح', 'text', false)}
                  </>
                )}
                {['interval', 'service'].includes(mode) && (
                  <label className="field">
                    قطعه
                    <select name="part">
                      {data.parts.map((p: string) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                )}
                {mode === 'interval' && (
                  <>
                    {field('step', 'بازهٔ تعویض (کیلومتر)', 'number')}
                    {field('warning', 'هشدار از چند کیلومتر مانده', 'number')}
                  </>
                )}
                {mode === 'service' && (
                  <>
                    {field('date', 'تاریخ سرویس', 'date')}
                    {field('note', 'جزئیات سرویس', 'text', false)}
                  </>
                )}
                {['repair', 'resolve', 'correct', 'fine_response'].includes(
                  mode,
                ) && field('note', 'شرح')}
                {mode === 'fine_response' &&
                  field('photo', 'تصویر رسید', 'file', false)}
                {mode === 'repair' && field('photo', 'عکس مشکل', 'file', false)}
                {mode === 'confirm_fine' && (
                  <label className="field">
                    رانندهٔ مسئول
                    <select
                      name="driver"
                      required
                      defaultValue={
                        v.fines.find((f: any) => f.id === item)?.driver || ''
                      }
                    >
                      <option value="">انتخاب کنید</option>
                      {data.members.map((x: any) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {mode === 'fine' && (
                  <div key={String(fineRow?.['شناسه'])}>
                    {field(
                      'ref',
                      'شناسهٔ جریمه',
                      'text',
                      true,
                      fineRow?.['شناسه'],
                    )}
                    {field(
                      'date',
                      'زمان تخلف',
                      'datetime-local',
                      true,
                      String(fineRow?.['تاریخ'] || '').replace(' ', 'T'),
                    )}
                    {field(
                      'amount',
                      'مبلغ (تومان)',
                      'number',
                      true,
                      fineRow?.['مبلغ'],
                    )}
                  </div>
                )}
                <div className="fleet-form-actions tools">
                  <button className="btn primary">تأیید و ثبت</button>
                  <button className="btn" type="button" onClick={() => open('')}>
                    انصراف
                  </button>
                </div>
              </fieldset>
            </form>
          )}
        </>
      )}
    </main>
  );
}
