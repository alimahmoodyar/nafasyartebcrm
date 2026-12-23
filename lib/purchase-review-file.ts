import {digest,evidenceIndex,manifest,normalize,workbookHash,decisionKey,type Evidence,type Material,type Proposal} from './purchase-review';

// Reviewed suggestions link a normalized name fingerprint to one or more source
// sheet rows. Positive numbers refer to 1405, negative numbers to 1404.
// Only a suggestion, never a pre-approved association or an identity key.
const reviewed:Record<string,number[]>={
 '0adaec4925ca1703cc29':[-548],
 '7c1af8e3ed50815a708d':[1355],
 '0417e50526945dc3c7df':[1219],
 '851df8898acfeb5f8f93':[1007],
 'f3ddeb62bcc771a3c4f7':[-919,-1167],
 '604614b67c0373a44ee5':[-97,-394,-112],
 'cd84e76f85cc74424655':[-801,-158],
 'ef2c3e094f638b95a5fb':[723],
 '1c3e3d797df1174a2d31':[-41],
 'ce75a71cc95f47f88873':[-133],
 '62e8a823cb5d2845d15a':[-1571],
 '6f0ac7a9cca0ff20e7ca':[130],
 '56879742edb4a554f41b':[-18],
 '7dd2aa55829309acc1c4':[-887],
 '951092792a12a36f0aa0':[1238],
 'bcb4c6da747aa8eb0734':[-659],
};
export function extractPurchases(sheets:{year:string;rows:unknown[][]}[]){
 const goods=new Map<string,Evidence>(),vendors=new Map<string,Evidence>(),byRow=new Map<number,string>();
 function append(e:Evidence,year:string,n:number){
  e.refs+=e.refs.includes(year+' ردیف ')?', '+n:(e.refs?'، ':'')+year+' ردیف '+n;
 }
 for(const {year,rows} of sheets)rows.forEach((r,i)=>{
  if(!i||!r[7])return;
  const account=String(r[7]).trim(),title=String(r[8]).trim(),date=String(r[2]).trim(),vendor=String(r[5]).trim(),supplier=String(r[6]).trim();
  if(!/^\d{8}$/.test(account)||!title)throw Error('کد یا نام خرید معتبر نیست.');
  const good=goods.get(account)??{account,title,refs:'',vendor:'',supplier:'',date:'',negative:false};
  append(good,year,i+1);goods.set(account,good);byRow.set((year==='1405'?1:-1)*(i+1),account);
  if(!/^\d+$/.test(vendor)||/سفارش|کنترلی|عدد/.test(normalize(supplier)))return;
  const key=account+'/'+vendor;
  const pair=vendors.get(key)??{account,title,refs:'',vendor,supplier,date:'',negative:false};
  if(Number(r[9])<0||Number(r[12])<0)pair.negative=true;
  if(Number(r[9])>0&&Number(r[12])>0){
   if(date>pair.date)pair.date=date;
   append(pair,year,i+1);
  }
  vendors.set(key,pair);
 });
 const sources=[...goods.values(),...[...vendors.values()].filter(e=>e.date)];
 return {goods,byRow,sources};
}
export async function openPurchases(file:File){
 if(file.size!==337661)throw Error('فایل اصلی خرید ۱۴۰۴ و ۱۴۰۵ را انتخاب کنید.');
 const bytes=await file.arrayBuffer();
 if(await digest(bytes)!==workbookHash)throw Error('این نسخه با فایل خرید بررسی‌شده یکسان نیست.');
 const X=await import('xlsx');
 const b=X.read(bytes,{type:'array',cellHTML:false,cellFormula:false});
 const book=extractPurchases(['1405','1404'].map(year=>({year,rows:X.utils.sheet_to_json<unknown[]>(b.Sheets[year],{header:1})})));
 const tree=await evidenceIndex(book.sources);
 if(tree.root!==manifest)throw Error('محتوای خوانده‌شده با گزارش خرید یکسان نیست.');
 return {...book,proof:tree.proof};
}
export type Book=Awaited<ReturnType<typeof openPurchases>>;
export async function proposals(book:Pick<Book,'goods'|'byRow'|'sources'>,materials:Material[]){
 const groups:Proposal[][]=[[],[],[],[]],links=new Map<string,Material[]>();
 const suppliers=new Map<string,Evidence[]>();
 for(const e of book.sources)if(e.vendor){
  if(!suppliers.has(e.account))suppliers.set(e.account,[]);
  suppliers.get(e.account)!.push(e);
 }
 const named=new Map<string,string[]>();
 for(const e of book.goods.values())named.set(normalize(e.title),[...named.get(normalize(e.title))||[],e.account]);
 const hints=new Map<string,string[]>();
 for(const m of materials){
  if(m.account)links.set(m.account,[...links.get(m.account)||[],m]);
  if(!m.archived&&!book.goods.has(m.account)){
   const rows=reviewed[(await digest(normalize(m.name))).slice(0,20)]||[];
   hints.set(m.id,[...new Set([...(named.get(normalize(m.name))||[]),...rows.map(n=>book.byRow.get(n)!).filter(Boolean)])]);
  }
 }
 for(const m of materials){
  if(m.archived)continue;
  const e=book.goods.get(m.account),key=decisionKey(m.id);
  if(!e){
   const choices=hints.get(m.id)||[],group=choices.length?0:2;
   groups[group].push({material:m,key,group,choices});
  }else if(normalize(e.title)!==normalize(m.name)){
   groups[1].push({material:m,key,group:1,choices:[m.account]});
  }else if(links.get(m.account)?.length===1){
   for(const supplier of suppliers.get(m.account)||[])groups[3].push({material:m,key:decisionKey(m.id,supplier),group:3,choices:[m.account],supplier});
  }
 }
 const first=book.byRow.get(1355);
 groups[0].sort((a,b)=>Number(b.choices.includes(first!))-Number(a.choices.includes(first!)));
 return {groups,links};
}
