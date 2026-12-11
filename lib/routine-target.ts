import {workMembers} from './routine-planning';
export function allocateDailyRest(jobs:any[]){const used=new Set<string>(),result=new Map<string,{minutes:number;configured:boolean}>();
 const ordered=[...jobs].filter(j=>(j.data||j).state!=='cancelled').sort((a:any,b:any)=>{const x=a.data||a,y=b.data||b;return String(x.day).localeCompare(String(y.day))||Number(x.start)-Number(y.start)||String(a.id||'').localeCompare(String(b.id||''));});
 for(const item of ordered){const j=item.data||item,id=item.id||j.id||'',members=workMembers(j),keys=members.map((m:any)=>j.day+'|'+m.id),first=keys.some((key:string)=>!used.has(key)),configured=j.restMinutes!=null||j.policy?.restMinutes!=null,rest=j.restMinutes??j.policy?.restMinutes??0;
  result.set(id,{minutes:first?Number(rest)||0:0,configured});for(const key of keys)used.add(key);
 }return result;}
export function targetFor(j:any,dailyRest?:{minutes:number;configured:boolean}){const p=j.policy,s=j.step,span=j.end-j.start,rest=dailyRest?.minutes??j.restMinutes??p.restMinutes??0,restConfigured=dailyRest?.configured??(j.restMinutes??p.restMinutes)!=null,setup=j.setupMinutes??p.setupMinutes??0;
 const useful=Math.max(0,span-j.leaveMinutes-j.downtimeMinutes-rest-setup)*(p.efficiencyPercent??100)/100;
 const standard=Math.floor(useful*60/s.seconds),lower=Math.floor(standard*(p.lowerPercent??100)/100),upper=Math.floor(standard*(p.upperPercent??100)/100);
 const provisional=j.rework===true||!restConfigured||(j.setupMinutes??p.setupMinutes)===null||p.efficiencyPercent===null||p.lowerPercent===null||p.upperPercent===null;
 const regular=j.outputs.filter((x:any)=>!x.overtime).reduce((n:number,x:any)=>n+x.good,0),overtime=j.outputs.filter((x:any)=>x.overtime).reduce((n:number,x:any)=>n+x.good,0);
 const target=Math.min(standard,j.assigned),low=Math.min(lower,j.assigned),high=Math.min(upper,j.assigned);
 return {usefulMinutes:useful,standard,target,lower:low,upper:high,provisional,regular,overtime,shortfall:Math.max(0,low-regular),attainment:target?Math.round(regular/target*1000)/10:null};}
