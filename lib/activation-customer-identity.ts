import {AccessError} from './authorization';

export const repeatActivationMessage='برای این شماره همراه یا کد ملی یک دستگاه ثبت شده است. برای دستگاه‌های دیگر با خدمات پس از فروش جهت فعال‌سازی گروهی تماس بگیرید.';

type Identity={mobile:string;nationalId:string};
const otherSerial="json_extract(data,'$.serial')<>?";
const legacyMobile="json_extract(data,'$.event.details.mobile')";

function otherDevice(serial:string,{mobile,nationalId}:Identity){
 const profile="type='phone_activation_device'";
 const codeOnly="type='phone_activation_event' AND json_extract(data,'$.legacyCodeOnly')=1";
 const legacy="type='legacy_activation_event' AND json_extract(data,'$.event.status')='0' AND json_extract(data,'$.event.activeDate')>'1900-12-31'";
 const legacyOtherSerial=`COALESCE(json_extract(data,'$.event.deviceSetSerial'),'')<>?
  AND COALESCE(json_extract(data,'$.event.setSerial'),'')<>?
  AND COALESCE(json_extract(data,'$.event.serial'),'')<>?`;
 // Use equality lookups so SQLite can use the legacy mobile expression index.
 // An IN list let the planner select the generic type index and scan the legacy records.
 return {
  condition:`EXISTS(
   SELECT 1 FROM flow_entities WHERE ${profile} AND json_extract(data,'$.customer.mobile')=? AND ${otherSerial}
   UNION ALL SELECT 1 FROM flow_entities WHERE ${profile} AND json_extract(data,'$.customer.nationalId')=? AND ${otherSerial}
   UNION ALL SELECT 1 FROM flow_entities WHERE ${codeOnly} AND json_extract(data,'$.customer.mobile')=? AND ${otherSerial}
   UNION ALL SELECT 1 FROM flow_entities WHERE ${codeOnly} AND json_extract(data,'$.customer.nationalId')=? AND ${otherSerial}
   UNION ALL SELECT 1 FROM flow_entities WHERE ${legacy} AND json_extract(data,'$.event.details.nationalId')=? AND ${legacyOtherSerial}
   UNION ALL SELECT 1
   FROM (VALUES (?),(?),(?),(?),(?)) AS mobile_variants
   CROSS JOIN flow_entities
   WHERE ${legacy} AND ${legacyMobile}=mobile_variants.column1 AND ${legacyOtherSerial}
  )`,
  args:[mobile,serial,nationalId,serial,mobile,serial,nationalId,serial,nationalId,serial,serial,serial,
   mobile,mobile.slice(1),'98'+mobile.slice(1),'+98'+mobile.slice(1),'0098'+mobile.slice(1),serial,serial,serial],
 };
}

export function activationIdentityGuard(serial:string,identity:Identity){
 const {condition,args}=otherDevice(serial,identity);
 return {condition:'NOT ('+condition+')',args};
}

export async function assertActivationIdentity(db:D1Database,serial:string,identity:Identity){
 const {condition,args}=otherDevice(serial,identity);
 if(await db.prepare('SELECT 1 WHERE '+condition).bind(...args).first())throw new AccessError(repeatActivationMessage,409);
}
