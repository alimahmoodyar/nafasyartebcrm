import {checkOrigin} from '@/lib/authorization';
import {stationResponse,stationBody} from '@/lib/personnel-stations';
import {stationFaces,saveStationFace} from '@/lib/station-faces';

export function GET(req:Request){return stationResponse(()=>stationFaces(req))}
export function POST(req:Request){
 return stationResponse(async()=>{checkOrigin(req);return saveStationFace(req,await stationBody(req,24_000))});
}
