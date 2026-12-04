import {getCountryCallingCode,isSupportedCountry,parsePhoneNumberFromString,type CountryCode} from 'libphonenumber-js/min';
import {exhibitionMobile} from './exhibition-contract';
import {latinDigits} from './persian-date';

export function exhibitionCountry(value:string):CountryCode|undefined {
 return isSupportedCountry(value)?value:undefined;
}

export function exhibitionVisitPhone(value:string,country=''){
 const digits=latinDigits(value).replace(/[\s()-]/g,'');
 if(!country||digits.startsWith('+')||digits.startsWith('00'))return exhibitionMobile(digits);
 const defaultCountry=exhibitionCountry(country);
 if(!defaultCountry||!/^\d+$/.test(digits))return '';
 const local=parsePhoneNumberFromString(digits,defaultCountry);
 if(!local?.isPossible())return '';
 return exhibitionMobile(local.number);
}

export function exhibitionVisitPhoneCountry(phone:string,preferred=''):CountryCode|undefined {
 const country=exhibitionCountry(preferred);
 const normalized=exhibitionVisitPhone(phone,country);
 if(!normalized)return country;
 if(!normalized.startsWith('+'))return 'IR';
 const parsed=parsePhoneNumberFromString(normalized);
 if(parsed?.country)return parsed.country;
 return country&&parsed?.countryCallingCode===getCountryCallingCode(country)?country:undefined;
}
