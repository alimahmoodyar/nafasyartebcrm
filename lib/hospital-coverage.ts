import {addSolarMonths} from './sales-payment-terms';
import {isIsoDay,solarParts,solarToIso,solarMonthDays} from './persian-date';

export function hospitalWarrantyStart(d:{warrantyStartBasis?:string;warrantyStart?:string;installedOn?:string;deliveredOn?:string}){
 if(d.warrantyStartBasis==='delivery')return d.deliveredOn||'';
 if(d.warrantyStartBasis==='installation')return d.installedOn||'';
 return d.warrantyStart||d.installedOn||'';
}

export function warrantyEnd(d:any){
 const start=hospitalWarrantyStart(d),months=Number(d.warrantyMonths);
 const calculated=isIsoDay(start)&&Number.isSafeInteger(months)&&months>0?addSolarMonths(start,months):'';
 return d.warrantyStartBasis?calculated:d.warrantyUntil||calculated;
}
export function hospitalWarrantyActive(d:any,today:string){
 const start=hospitalWarrantyStart(d),end=warrantyEnd(d);
 return Number(d.warrantyMonths)>0&&isIsoDay(start)&&isIsoDay(end)&&start<=today&&today<=end;
}
export function hospitalContractFollowup(asset:any,today:string){
 const d=asset.data,end=warrantyEnd(d);
 if(end&&Number(d.warrantyMonths)>0&&(!d.warrantyStart||d.warrantyStart<=today)&&today<=end)return null;
 const c=d.serviceContract||{};let reason='',title='';
 if(c.status==='yes'&&isIsoDay(c.until)){
  const p=solarParts(c.until),n=p.year*12+p.month-2,y=Math.floor(n/12),m=n%12+1;
  const reminder=solarToIso(y,m,Math.min(p.day,solarMonthDays(y,m)));
  if(c.from&&today<c.from){return {assetId:asset.id,revision:asset.revision,centerId:d.centerId,serial:d.serial,model:d.model,reason:'gap',title:'قرارداد خدمات هنوز شروع نشده است',from:c.from,until:c.until,cycle:[c.status,c.from,c.until,end||''].join(':')};}if(today<reminder)return null;
  reason=today>c.until?'expired':'renew';title=reason==='expired'?'قرارداد خدمات منقضی شده':'تمدید قرارداد؛ یک ماه تا پایان';
 }else{reason=c.status==='no'?'new':'unknown';title=reason==='new'?'پیگیری عقد قرارداد خدمات':'تعیین وضعیت قرارداد خدمات';}
 return {assetId:asset.id,revision:asset.revision,centerId:d.centerId,serial:d.serial,model:d.model,reason,title,from:c.from||'',until:c.until||'',cycle:[c.status||'unknown',c.from||'',c.until||'',end||''].join(':')};
}

export function installationMilestones(input:any,previous:any,installedOn:string,today:string,warrantyMonths:number){
 const deliveredOn=input.deliveredOn??previous?.deliveredOn??'';
 if(deliveredOn!==''&&(!isIsoDay(deliveredOn)||deliveredOn>today))throw Error('تاریخ تحویل معتبر و حداکثر تا امروز باشد.');
 const basis=input.warrantyStartBasis??previous?.warrantyStartBasis??'';
 if(!['','delivery','installation'].includes(basis))throw Error('مبنای گارانتی، تحویل یا نصب دستگاه است.');
 const raw=input.componentWarranties??previous?.componentWarranties??[];
 if(!Array.isArray(raw)||raw.length>50)throw Error('حداکثر ۵۰ گارانتی قطعه ثبت کنید.');
 const componentWarranties=raw.map(term=>{
  const name=typeof term?.name==='string'?term.name.trim():'',months=term?.months;
  if(!name||name.length>160||!/^\d{1,3}$/.test(String(months))||Number(months)<1||Number(months)>120)throw Error('نام و مدت ۱ تا ۱۲۰ ماه گارانتی قطعه لازم است.');
  return {name,months:Number(months)};
 });
 const names=new Set(componentWarranties.map(term=>term.name.normalize('NFKC').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ').toLowerCase()));
 if(names.size!==componentWarranties.length)throw Error('نام قطعه در گارانتی تکراری است.');
 const start=basis==='delivery'?deliveredOn:basis==='installation'?installedOn:input.warrantyStart??previous?.warrantyStart??'';
 if(input.warrantyStartBasis!==undefined&&!basis&&(warrantyMonths>0||componentWarranties.length)&&
   (!previous||previous.warrantyStartBasis||start!==(previous.warrantyStart||previous.installedOn)))throw Error('مبنای شروع گارانتی را از تاریخ تحویل یا نصب انتخاب کنید.');
 if(basis&&(warrantyMonths>0||componentWarranties.length)&&!isIsoDay(start))throw Error('تاریخ تحویل یا نصبِ انتخاب‌شده برای شروع گارانتی را ثبت کنید.');
 if(componentWarranties.length&&!isIsoDay(start))throw Error('برای گارانتی قطعه تاریخ شروع گارانتی لازم است.');
 return {deliveredOn,warrantyStartBasis:basis,componentWarranties,warrantyStart:start};
}

/** New forms have explicit yes/no; legacy snapshots remain readable without inventing a start. */
export function installationCoverage(input:any,warrantyMonths:number,installedOn:string,today:string,previousContract?:any){
 const modern=Array.isArray(input.services);
 if(modern&&!['yes','no'].includes(input.warrantyStatus))throw Error('داشتن یا نداشتن گارانتی را مشخص کنید.');
 if(modern&&(input.warrantyStatus==='yes')!==(warrantyMonths>0))throw Error('وضعیت گارانتی با مدت توافق‌شده قرارداد یکسان باشد.');
 const warrantyStart=warrantyMonths>0?(input.warrantyStart||(!modern?installedOn:'')):'';
 if(warrantyMonths>0&&!isIsoDay(warrantyStart))throw Error('تاریخ شروع گارانتی لازم است.');
 const warrantyUntil=warrantyMonths>0?addSolarMonths(warrantyStart,warrantyMonths):'';
 const active=hospitalWarrantyActive({warrantyMonths,warrantyStart,warrantyUntil},today);
 // Hidden contract fields in a passport are not contract edits. Keep the saved agreement.
 if(modern&&active)return {warrantyStatus:'yes',warrantyStart,warrantyUntil,serviceContract:previousContract?{...previousContract}:{status:'',from:'',until:''}};
 const expired=!active,status=input.contractStatus||'';
 if(!['','yes','no'].includes(status)||expired&&!status)throw Error('داشتن یا نداشتن قرارداد خدمات را مشخص کنید.');
 const from=status==='yes'?input.contractFrom||'':'',until=status==='yes'?input.contractUntil||'':'';
 if(status==='yes'&&(!isIsoDay(until)||modern&&!isIsoDay(from)||from&&(!isIsoDay(from)||from>until)))throw Error('تاریخ شروع و پایان قرارداد خدمات معتبر باشد.');
 return {warrantyStatus:warrantyMonths>0?'yes':'no',warrantyStart,warrantyUntil,serviceContract:{...(status==='yes'&&previousContract?.status==='yes'?previousContract:{}),status,from,until}};
}
