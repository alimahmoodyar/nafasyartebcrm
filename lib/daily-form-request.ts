import {dailyOperationPattern} from './daily-work-contract';

type Measurement={seconds:number;save:(key:string,seconds:number)=>void};
let current:(()=>Measurement|null)|undefined;

export function observeFormRequests(observer:()=>Measurement|null){
 current=observer;
 return ()=>{if(current===observer)current=undefined};
}

// Some workspaces assign the operation ID only when the user submits the form.
// Read only that ID and associate the measurement after the request succeeds.
export function dailyFormFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const measurement=init?.method?.toUpperCase()==='POST'?current?.():null;
 let key='';
 if(measurement&&typeof input==='string'&&input.startsWith('/api/')){
  try{
   const body=init?.body;
   if(body instanceof FormData)key=String(body.get('requestId')||body.get('id')||'');
   else if(typeof body==='string'&&body.length<256_000){
    const payload=JSON.parse(body);
    key=String(payload.id||payload.requestId||'');
   }
  }catch{/* A non-JSON request has no form operation to measure. */}
 }
 const result=window.fetch(input,init);
 if(measurement&&dailyOperationPattern.test('op-'+key)){
  void result.then(response=>{if(response.ok)measurement.save('op-'+key,measurement.seconds)}).catch(()=>{});
 }
 return result;
}
