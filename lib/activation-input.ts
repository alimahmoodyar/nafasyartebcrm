// Board challenges are identifiers. Preserve every digit, including leading zeroes.
export function boardDigits(value:string){
 return value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?0x6f0:0x660)))
  .replace(/[\s\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g,'').replace(/([0-9])-(?=[0-9])/g,'$1');
}

export function boardCodeError(code:string,serial=""){
 if(!/^[0-9]{10}$/.test(code))return 'کد نمایش‌داده‌شده روی دستگاه را دقیقاً با ۱۰ رقم وارد کنید.';
 // The server decides from the stored reservation, never from a UI flag.
 if(!/^[0-9]{6}$/.test(boardDigits(serial))&&!/[0-3]/.test(code[3]))return 'رقم چهارم کد دستگاه باید صفر، یک، دو یا سه باشد.';
 return '';
}

export function activationRequestId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
