import {checkOrigin} from '@/lib/authorization';
import {stationResponse,stationBody,linkStation,stationConnection} from '@/lib/personnel-stations';
export function GET(req:Request){return stationResponse(()=>stationConnection(req))}
export function POST(req:Request){return stationResponse(async()=>{checkOrigin(req);return linkStation(await stationBody(req,16_384))})}
