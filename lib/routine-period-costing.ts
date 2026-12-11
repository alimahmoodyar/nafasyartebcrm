import {allocateDailyRest,targetFor} from './routine-target';
import {workMembers} from './routine-planning';

const microsecondsPerSecond=1_000_000;

export function routinePeriodCosting(entities:any[],period:{start:string;end:string;normalMinutes:number},fixed:bigint){
 const jobs=entities.filter(entry=>entry.type==='routine_job'&&entry.data.state!=='cancelled'&&
  entry.data.day>=period.start&&entry.data.day<=period.end).sort((a,b)=>a.id.localeCompare(b.id));
 const rest=allocateDailyRest(jobs),rows=jobs.map(({id,data:job})=>{
  const planned=targetFor({...job,downtimeMinutes:0,leaveMinutes:0},rest.get(id));
  const adjusted=job.closedReport||targetFor(job,rest.get(id));
  const crew=workMembers(job).length,seconds=job.step.seconds*crew;
  const closed=job.state==='closed',eligible=closed&&!adjusted.provisional&&!job.rework;
  const regular=job.outputs.filter((output:any)=>!output.overtime);
  const good=regular.reduce((sum:number,row:any)=>sum+row.good,0);
  const scrap=regular.reduce((sum:number,row:any)=>sum+row.scrap,0);
  const rework=regular.reduce((sum:number,row:any)=>sum+row.rework,0);
  const overtimeGood=job.outputs.filter((output:any)=>output.overtime).reduce((sum:number,row:any)=>sum+row.good,0);
  const unexplained=closed?Math.max(0,adjusted.target-good-scrap-rework):null;
  return {id,lotId:job.lotId,day:job.day,operation:job.step.title,crew,closed,provisional:!!adjusted.provisional,
   planned:planned.target,adjusted:adjusted.target,good,scrap,rework,overtimeGood,unexplained,
   downtimeMinutes:job.downtimeMinutes*crew,unexplainedMinutes:unexplained===null?null:unexplained*seconds/60,
   earnedMicroseconds:eligible?BigInt(Math.round(job.step.seconds*microsecondsPerSecond))*BigInt((good+overtimeGood)*crew):BigInt(0),reviewJob:job.rework===true};
 });
 const earnedMicroseconds=rows.reduce((sum,row)=>sum+row.earnedMicroseconds,BigInt(0));
 const normalSeconds=period.normalMinutes*60;
 const normalMicroseconds=BigInt(normalSeconds)*BigInt(microsecondsPerSecond);
 const denominator=normalMicroseconds>earnedMicroseconds?normalMicroseconds:earnedMicroseconds;
 let cumulative=BigInt(0),allocated=BigInt(0);
 const allocations=rows.map(({earnedMicroseconds,...row})=>{
  cumulative+=earnedMicroseconds;
  const next=denominator?fixed*cumulative/denominator:BigInt(0);
  const absorbedFixed=next-allocated;
  allocated=next;
  return {...row,earnedSeconds:Number(earnedMicroseconds)/microsecondsPerSecond,absorbedFixed};
 });
 return {rows:allocations,earnedSeconds:Number(earnedMicroseconds)/microsecondsPerSecond,normalSeconds,absorbedFixed:allocated,unabsorbedFixed:fixed-allocated};
}
