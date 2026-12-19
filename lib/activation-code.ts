import {boardCodeError} from './activation-input';
// Server only: compatibility with Activation.vb GenerateActivationCode(..., True).
// The tenth digit is deliberately discarded by the original algorithm.
export function normalizeActivationInput(value:unknown):string {
 if(typeof value!=='string')throw new Error('کد دستگاه باید متن ۱۰رقمی باشد.');
 const code=value.trim().replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?0x6f0:0x660))),error=boardCodeError(code);
 if(error)throw new Error(error);
 return code;
}
export function generateActivationCode(value:unknown):string {
 return activationFromValidatedDigits(normalizeActivationInput(value));
}
// Only called after a legacy format check or a verified HN-SWD-2 readback.
export function activationFromValidatedDigits(code:string){
 if(!/^[0-9]{10}$/.test(code))throw Error('کد دستگاه نامعتبر است.');
 const a=Number(code.slice(0,5)),b=Math.floor(Number(code.slice(5))/10);
 const coefficients=[[427,123],[742,485],[72,363],[10,742],[537,181],[763,211],[219,431],[745,521],[436,858],[910,435]];
 const [x,y]=coefficients[(a*a+b*b)%10];
 // Integer intermediates are below 2^53 for all ten-digit inputs.
 return String((x*a*a+y*b)%100000).padStart(5,'0');
}
