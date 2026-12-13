import {rial,salesAccounts,salesSecuredCredit} from './sales-contract';

export type Demand={productId:string;quantity:number};
export const isPartnerBuyer=(a:any)=>['representative','reseller'].includes(a?.data.kind);
export const monthKey=(iso:string)=>new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit'}).format(new Date(iso));
export function buyerCredit(rows:any[],agent:any,today:string,exclude=''){
 const a=salesAccounts(rows,agent.id,today);
 const held=rows.filter(x=>x.type==='sales_order'&&x.data.agentId===agent.id&&x.id!==exclude&&(x.data.state==='sales_approved'||x.data.state==='approved'&&x.data.invoiceOnDispatch)).reduce((n,x)=>n+rial(x.data.invoiceOnDispatch?x.data.securedHold:x.data.amount),BigInt(0));
 const security=salesSecuredCredit(rows,agent.id,today,exclude);
 const net=agent.data.kind==='representative'?rial(security.netAvailable):rial(agent.data.creditLimit)+rial(security.importedLimit)-rial(a.balance)-held;
 return {overdue:a.overdue,available:String(net>BigInt(0)?net:BigInt(0)),net:String(net)};
}
export function quotaFor(rows:any[],agent:any,productId:string,now:string){
 const policy=rows.find(x=>x.type==='sales_quota'&&x.data.productId===productId)?.data;
 if(!policy?.enabled)return null;
 const period=monthKey(now),special=policy.buyers?.find((x:any)=>x.agentId===agent.id);
 const limit=(special?.limit??policy[agent.data.kind])+(special?.month===period?special.extra:0);
 let used=0;
 for(const x of rows){
  if(x.type!=='sales_order'||x.data.agentId!==agent.id||!['sales_approved','approved'].includes(x.data.state)||monthKey(x.data.allocatedAt||x.created)!==period)continue;
  used+=x.data.lines.find((l:Demand)=>l.productId===productId)?.quantity||0;
 }
 return {period,limit,used,left:Math.max(0,limit-used)};
}
export const liveOffer=(d:any,now:string)=>['ready','choice'].includes(d.state)&&d.until>now;
export function heldUnits(rows:any[],productId:string,now:string,exclude=''){
 return rows.reduce((n,x)=>n+(x.type==='sales_request'&&x.id!==exclude&&liveOffer(x.data,now)?x.data.offer.find((l:Demand)=>l.productId===productId)?.quantity||0:0),0);
}
// One turn per buyer, FIFO within that buyer. Unused capacity is shared only after the capped round.
export function distribute(stock:number,requests:{id:string;buyer:string;qty:number;limit:number}[],surplus:boolean){
 const result=new Map<string,number>(),groups=new Map<string,typeof requests>(),taken=new Map<string,number>();
 for(const x of requests){const list=groups.get(x.buyer)||[];list.push(x);groups.set(x.buyer,list)}
 for(const pass of (surplus?[0,1]:[0])){
  while(stock>0){
   let changed=false;
   for(const [buyer,list] of groups){
    if(!stock)break;
    const x=list.find(r=>(result.get(r.id)||0)<r.qty),used=taken.get(buyer)||0;
    if(!x||(!pass&&used>=x.limit))continue;
    result.set(x.id,(result.get(x.id)||0)+1);taken.set(buyer,used+1);stock--;changed=true;
   }
   if(!changed)break;
  }
 }
 return result;
}
export function remainder(items:Demand[],part:Demand[]){
 return items.map(x=>({productId:x.productId,quantity:x.quantity-(part.find(y=>y.productId===x.productId)?.quantity||0)})).filter(x=>x.quantity>0);
}
export function publicTerms(t:any){
 if(!t)return t;
 const {minCashBps,maxCashBps,maxDays,maxMonths,minMonths,...value}=t;return value;
}
export function requestView(x:any,rep:boolean,now:string){
 const d=x.data,expired=['ready','choice'].includes(d.state)&&!liveOffer(d,now);
 const state=expired?'expired':d.state;
 if(!rep)return {...x,data:{...d,state}};
 if(['manager','returned'].includes(state))return null;
 const {agentId,code,items,offer,until,parts,together}=d;
 return {id:x.id,revision:x.revision,created:x.created,data:{agentId,code,items,offer,until,parts,together,state}};
}
