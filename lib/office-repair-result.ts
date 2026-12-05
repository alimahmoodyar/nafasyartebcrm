export type RepairDecision={lineId:string;used:boolean|null;quantity:string};
export type RepairExtra={partCode:string;quantity:string};
export type OfficeRepairResult={parts:RepairDecision[];extras:RepairExtra[]};

export type RepairEstimatePart={id:string;partCode:string;name:string;unit:string;quantity:number;withoutLabor?:boolean};
type LaborLine={tariffId:string;name:string;partCode?:string};

export function initialRepairResult(lines:RepairEstimatePart[]):OfficeRepairResult{
 return {parts:lines.map(({id,quantity})=>({lineId:id,used:null,quantity:String(quantity/1000)})),extras:[]};
}

export function repairResultDiffers(lines:RepairEstimatePart[],result:OfficeRepairResult){
 return result.extras.length>0||result.parts.some(part=>part.used===false
  ||part.used===true&&part.quantity!==''&&Math.round(Number(part.quantity)*1000)!==lines.find(line=>line.id===part.lineId)?.quantity);
}

export function repairSystemWork(lines:LaborLine[],tariffs:any[]){
 const byId=new Map(tariffs.map(t=>[t.id,t.data.partCode||'']));
 return lines.map(line=>({id:line.tariffId,name:line.name,partCode:line.partCode??byId.get(line.tariffId)??''}));
}

export function repairReviewDraft(review:any,lines:any[]){
 if(!review?.pending)return null;
 const byId=new Map(review.parts.map((part:any)=>[part.lineId,part.quantity]) as [string,number][]);
 return [
  ...lines.filter(line=>(byId.get(line.id)||0)>0).map(line=>({...line,quantity:String(byId.get(line.id)!/1000)})),
  ...review.extras.map((part:any)=>({partCode:part.partCode,quantity:String(part.quantity/1000),coverage:'paid',fault:'',cause:'unknown',coverageReason:''})),
 ];
}
