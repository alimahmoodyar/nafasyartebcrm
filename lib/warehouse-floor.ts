export const floorRows=4;
export const floorBays=6;
export const floorLocation=(row:number,bay:number)=>'F-01-'+String((row-1)*floorBays+bay).padStart(2,'0');
export const floorLocations=Array.from({length:floorRows},(_,row)=>Array.from({length:floorBays},(_,bay)=>floorLocation(row+1,bay+1))).flat();
export function isFloorLocation(value:string){return /^F-01-(0[1-9]|1[0-9]|2[0-4])$/.test(value);}
export function floorSlot(location:string){return isFloorLocation(location.slice(location.indexOf('|')+1));}
export function floorAddressSql(address:string){
 const label=`substr(${address},instr(${address},'|')+1)`;
 return `(${label} GLOB 'F-01-0[1-9]' OR ${label} GLOB 'F-01-1[0-9]' OR ${label} GLOB 'F-01-2[0-4]')`;
}
export function validWarehouseLocation(location:string,configured:string[],defaultLocation=''){
 return isFloorLocation(location)||
  /^[^\s|]+-[^\s|]+-[^\s|]+-[^\s|]+$/.test(location)&&
  (!configured.length||configured.includes(location)||location===defaultLocation);
}
export const storageFloorKeys=(warehouseId:string,locations:string[])=>locations.map(location=>warehouseId+'|'+location);
export type FloorStock={location:string;batch:string;materialCode:string;name:string;unit:string;quantity:number;note:string};
