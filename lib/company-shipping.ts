import {storage} from './storage';
import {asciiDigits} from './batch-number';

export const shippingKey='company_shipping:contact';

export function shippingMobile(phone:string){
 const value=asciiDigits(phone).replace(/[\s()-]/g,'').replace(/^(?:\+98|0098)/,'0');
 return /^09[0-9]{9}$/.test(value)?value:'';
}

export async function shippingContact(){
 const row=await storage().prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='company_shipping'").bind(shippingKey).first<{data:string;revision:number}>();
 const data=row?JSON.parse(row.data):{};
 return {name:data.name||'',province:data.province||'',city:data.city||'',address:data.address||'',
  phone:data.phone||'',contactName:data.contactName||'',mobile:data.mobile||'',revision:row?.revision??0};
}
