import {AccessError,checkOrigin} from '@/lib/authorization';
import {stationResponse,stationBody,listStations,createTicket,renewStationTicket,revokeStation,assignStationEvent,setStationFaceEnrollment} from '@/lib/personnel-stations';
export function GET(req:Request){return stationResponse(()=>listStations(req))}
export function POST(req:Request){return stationResponse(async()=>{checkOrigin(req);return createTicket(await stationBody(req))})}
export function PATCH(req:Request){return stationResponse(async()=>{
 checkOrigin(req);
 const body=await stationBody(req);
 if(body.action==='event_assignment')return assignStationEvent(body);
 if(body.action==='face_enrollment')return setStationFaceEnrollment(body);
 if(body.action==='face_model')throw new AccessError('انتخاب مدل در نسخهٔ جدید برداشته شده است. صفحه را تازه‌سازی کنید.',409);
 return renewStationTicket(body);
})}
export function DELETE(req:Request){return stationResponse(async()=>{checkOrigin(req);return revokeStation(await stationBody(req))})}
