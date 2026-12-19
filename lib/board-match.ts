export function matchesBoard(serial:string,uid:string,code:string){
 const six=serial.length===6;
 if(!/^[0-9]{5,6}$/.test(serial)||/^0+$/.test(serial)||/^0+$|^f+$/.test(uid)||!/^[a-f0-9]{24}$/.test(uid)||!/^[0-9]{10}$/.test(code)||!code.startsWith(serial))return false;
 // UID is the raw byte string in ascending memory address order.
 let tail=0;
 for(let i=0;i<24;i+=2)tail=(tail*256+parseInt(uid.slice(i,i+2),16))%(six?1000:10000);
 if(Number(code.slice(serial.length,9))!==tail)return false;
 return [...code].reduce((sum,d,i)=>sum+Number(d)*(i%2?1:3),0)%10===0;
}
