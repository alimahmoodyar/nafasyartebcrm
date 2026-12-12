function publicIPv4(value:string){
 if(!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value))return false;
 const octets=value.split('.').map(Number),[a,b,c]=octets;
 return octets.every(n=>n<256)&&a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&
  !(a===172&&b>=16&&b<=31)&&!(a===100&&b>=64&&b<=127)&&
  !(a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99))&&
  !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);
}
export async function serverAddresses(){
 const samples=await Promise.all(['https://api.ipify.org','https://checkip.amazonaws.com/'].map(async url=>{
  try{
   const res=await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(4500)});
   if(!res.ok)return '';
   const value=(await res.text()).trim();
   return publicIPv4(value)?value:'';
  }catch{return '';}
 }));
 const valid=samples.filter(Boolean);
 return {ips:[...new Set(valid)],checks:valid.length};
}