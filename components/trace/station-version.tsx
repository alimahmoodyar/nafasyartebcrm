import {Download} from 'lucide-react';
import './station-version.css';

export const releases={
 board:{label:'واسط پروگرام',version:'1.0.14',url:'/board-station/1.0.14/HamNafasStationSetup.exe?v=1.0.14-d28f545a',file:'HamNafas-Station-1.0.14-Full-x64.exe'},
 print:{label:'واسط چاپ',version:'1.2.4',url:'/label-printer/HamnafasPrintSetup-1.2.4.exe',file:''},
 support:{label:'واسط پشتیبانی',version:'1.0.0',url:'/online-support/HamNafasSupport-1.0.0.exe',file:''},
 finance:{label:'رابط مالی',version:'0.2.4',url:'/downloads/nafasyar-windows-bridge-0.2.4.zip',file:''}
} as const;

export function stationVersion(raw:unknown){
 return typeof raw==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(raw)?raw:'';
}
type Props={kind:keyof typeof releases; installed?:unknown; connected?:boolean; checking?:boolean; managed?:boolean; hint?:string; locked?:boolean};
export function StationVersion({kind,installed,connected,checking,managed,hint,locked}:Props){
 const {label,version,url,file}=releases[kind];
 const active=stationVersion(installed);
 const comparison=active?active.split('.').map((x,i)=>Number(x)-Number(version.split('.')[i])).find(x=>x!==0)??0:null;
 const floor=!active&&kind==='board'&&managed&&connected;
 const note=checking?'در حال بررسی…':comparison===null?(floor?'شمارهٔ دقیق گزارش نمی‌شود':connected?'نسخه گزارش نمی‌شود':hint||'واسط پاسخ نداده'):comparison<0?'به‌روزرسانی موجود است':comparison>0?'جدیدتر از بستهٔ فعلی':'به‌روز است';
 const action=comparison===0?'دانلود مجدد':comparison!==null&&comparison<0||connected&&!active?'دانلود به‌روزرسانی':'دریافت نصب‌کننده';
 return <div className="hn-version-strip" data-version-kind={kind} aria-label={label} role="group" dir="rtl">
  <strong>{label}</strong>
  <span>نسخهٔ نصب‌شده <bdi dir="ltr">{checking?'…':active||(floor?'1.0.12+':'نامشخص')}</bdi></span>
  <span>آخرین نسخه <bdi dir="ltr">{version}</bdi></span>
  <span role="status" data-state={checking?'wait':comparison===0?'ok':comparison!==null&&comparison<0?'old':'wait'}>{note}</span>
  {!checking&&!(comparison!==null&&comparison>0)&&(locked?<small>دریافت پس از پایان عملیات</small>:<a href={url} download={file||true}><Download size={15}/>{action}{kind==='board'?' · ۶۴ بیتی':''}</a>)}
 </div>;
}
