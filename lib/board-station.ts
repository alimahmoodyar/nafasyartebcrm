// No incoming or test binary is authorized for production. A release must have
// passed the ST-LINK readback test and be tied to the exact product and board.
export type StationRelease={versionId:string,sha256:string,productId:string,deviceModel:string,board:string};
import approved from './board-station-approved.json';
export const testedReleases:readonly StationRelease[]=approved;
export const stationProtocol='HN-SWD-1';
export function matchesBoard(serial:string,uid:string,code:string){
 if(!/^[0-9]{5}$/.test(serial)||!/^[a-f0-9]{24}$/.test(uid)||!/^[0-9]{10}$/.test(code)||!code.startsWith(serial))return false;
 // UID is the raw byte string in ascending memory address order.
 let tail=0;
 for(let i=0;i<24;i+=2)tail=(tail*256+parseInt(uid.slice(i,i+2),16))%10000;
 if(Number(code.slice(5,9))!==tail)return false;
 return [...code].reduce((sum,d,i)=>sum+Number(d)*(i%2?1:3),0)%10===0;
}
