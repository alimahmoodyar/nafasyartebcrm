import {formatDate, persianDigits} from './persian-date';

export const documentKinds = {
  third: 'بیمه شخص ثالث',
  body: 'بیمه بدنه',
  inspection: 'معاینه فنی',
};
export type DocumentKind = keyof typeof documentKinds;
export const kinds = Object.keys(documentKinds) as DocumentKind[];
export type FleetDocument = {
  id: string;
  issuer: string;
  ref: string;
  start: string;
  end: string;
  amount?: number;
  discount?: number;
  priorEnd?: string;
  priorStart?: string;
};
export type VehicleDocuments = Partial<Record<DocumentKind,FleetDocument>>;
export type VehicleBrief = { id:string; name:string; plate:string; documents?:VehicleDocuments };
export type FleetAlert = {vehicle:string; name:string; plate:string; kind:DocumentKind; end:string; days:number; key:string; label:string; gap:boolean};
export const daysBetween = (end:string, start:string) => (Date.parse(end)-Date.parse(start))/86400000;
export function documentState(doc:FleetDocument, today:string) {
  const days = daysBetween(doc.end, today);
  const gap = doc.start > today && !!doc.priorEnd && daysBetween(doc.start,doc.priorEnd)>1;
  const waiting = doc.start>today && (!doc.priorStart || doc.priorStart>today || !doc.priorEnd || doc.priorEnd<today);
  const group = days<0 || (gap && waiting) ? 'expired' : days<=30 || gap ? 'near' : waiting ? 'future' : 'valid';
  const label = gap ? (waiting?'وقفه در اعتبار تا ':'فاصله بین دو دوره تا ')+formatDate(doc.start) :
    waiting ? 'شروع از '+formatDate(doc.start) : days<0 ? persianDigits(String(-days))+' روز از انقضا گذشته' :
    days===0 ? 'امروز آخرین روز اعتبار' : persianDigits(String(days))+' روز مانده';
  return {days,group,label,gap};
}
// One alert per current document. Missed intervals catch up to the latest threshold.
export function reminderPhase(days:number, today:string) {
  if(days<0) return today;
  if(days===0) return 'today';
  return [1,7,15,30].find(n=>days<=n)?.toString() || '';
}
