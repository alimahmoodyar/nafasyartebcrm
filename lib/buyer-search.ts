export type BuyerChoice={id:string;name:string;detail?:string};
export function orderBuyerChoice(buyer:{id:string;data:{name:string;tradeName?:string;contact?:string;city?:string};orderNames?:string[]}):BuyerChoice{
 const {name,tradeName,contact,city}=buyer.data;
 const seen=new Set([buyerSearchText(name)]);
 const aliases:string[]=[];
 for(const value of [tradeName,contact,...(buyer.orderNames||[])]){
  if(typeof value!=='string')continue;
  const key=buyerSearchText(value);
  if(!key||seen.has(key))continue;
  seen.add(key);
  aliases.push(value.trim());
 }
 return {id:buyer.id,name,detail:[...aliases,city].filter(Boolean).join(' · ')};
}
export function buyerSearchText(v:string){return v.normalize('NFKC').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[\u200c\u200d]/g,' ').replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\s+/g,' ').trim().toLocaleLowerCase();}
export function searchBuyers<T extends BuyerChoice>(choices:T[],query:string){const words=buyerSearchText(query).split(' ').filter(Boolean);return choices.filter(c=>{const text=buyerSearchText(c.name+' '+(c.detail||''));return words.every(w=>text.includes(w));});}
