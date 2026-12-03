import {isIsoDay} from './persian-date';

export type BoothAttendanceException = {memberId:string;days:string[]};
type AttendancePlan = {
 start:string;
 end:string;
 manager:string;
 team:string[];
 attendanceExceptions?:BoothAttendanceException[];
};

/** An explicit empty list enables every event day. Older events retain their manual plans until saved. */
export function boothAttendanceScheduled(event:AttendancePlan,memberId:string,day:string){
 return Array.isArray(event.attendanceExceptions)&&day>=event.start&&day<=event.end&&
  (memberId===event.manager||event.team.includes(memberId))&&
  !event.attendanceExceptions.some(item=>item.memberId===memberId&&item.days.includes(day));
}

export function parseBoothAttendance(value:unknown,ids:string[],start:string,end:string):BoothAttendanceException[]{
 if(!Array.isArray(value)||value.length>ids.length)throw Error('برنامهٔ حضور تیم معتبر نیست.');
 const seen=new Set<string>();
 return value.map(item=>{
  if(!item||!ids.includes(item.memberId)||seen.has(item.memberId)||!Array.isArray(item.days)||
     item.days.some((day:unknown)=>!isIsoDay(day)||day<start||day>end)){
   throw Error('روزهای حضور باید به فرد عضو تیم و بازهٔ همین رویداد مربوط باشند.');
  }
  seen.add(item.memberId);
  return {memberId:item.memberId,days:[...new Set<string>(item.days)].sort()};
 }).filter(item=>item.days.length);
}
