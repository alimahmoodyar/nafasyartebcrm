import {AccessError} from './authorization';

export const repeatActivationMessage='برای این شماره همراه یا کد ملی یک دستگاه ثبت شده است. برای دستگاه‌های دیگر با خدمات پس از فروش جهت فعال‌سازی گروهی تماس بگیرید.';

type Identity={mobile:string;nationalId:string};
const otherSerial="json_extract(data,'$.serial')<>?";
const legacyMobile="json_extract(data,'$.event.details.mobile')";

function otherDevice(serial:string,{mobile,nationalId}:Identity){
 const profile="type='phone_activation_device'";
 const codeOnly="type='phone_activation_event' AND json_extract(data,'$.legacyCodeOnly')=1";
 const legacy="flow_entities.type='legacy_activation_event' AND json_extract(data,'$.event.status')='0' AND json_extract(data,'$.event.activeDate')>'1900-12-31'";
 const legacyOtherSerial=`COALESCE(json_extract(data,'$.event.deviceSetSerial'),'')<>?
  AND COALESCE(json_extract(data,'$.event.setSerial'),'')<>?
  AND COALESCE(json_extract(data,'$.event.serial'),'')<>?`;
 const bareMobile=mobile.slice(1);
 const mobileVariants=JSON.stringify([mobile,bareMobile,'98'+bareMobile,'+98'+bareMobile,'0098'+bareMobile]);
 // Separate EXISTS checks avoid D1's compound SELECT limit. An equality
 // lookup for each mobile variant also keeps the legacy mobile index usable.
 return {
  condition:`(
   EXISTS(SELECT 1 FROM flow_entities WHERE ${profile} AND json_extract(data,'$.customer.mobile')=? AND ${otherSerial})
   OR EXISTS(SELECT 1 FROM flow_entities WHERE ${profile} AND json_extract(data,'$.customer.nationalId')=? AND ${otherSerial})
   OR EXISTS(SELECT 1 FROM flow_entities WHERE ${codeOnly} AND json_extract(data,'$.customer.mobile')=? AND ${otherSerial})
   OR EXISTS(SELECT 1 FROM flow_entities WHERE ${codeOnly} AND json_extract(data,'$.customer.nationalId')=? AND ${otherSerial})
   OR EXISTS(SELECT 1 FROM flow_entities WHERE ${legacy} AND json_extract(data,'$.event.details.nationalId')=? AND ${legacyOtherSerial})
   OR EXISTS(SELECT 1 FROM json_each(?) AS mobile_variants
   CROSS JOIN flow_entities
   WHERE ${legacy} AND ${legacyMobile}=mobile_variants.value AND ${legacyOtherSerial})
  )`,
  args:[mobile,serial,nationalId,serial,mobile,serial,nationalId,serial,nationalId,serial,serial,serial,
   mobileVariants,serial,serial,serial],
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
