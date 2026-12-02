import {AccessError} from './authorization';
export const inboxVoiceLimit=20*1024*1024;
export function validateInboxVoice(filename:string,bytes:Uint8Array){
 if(!filename||filename.length>240||/[\x00-\x1f]/.test(filename)||!bytes.length||bytes.length>inboxVoiceLimit)throw new AccessError('پیام صوتی غیرخالی و حداکثر ۲۰ مگابایت لازم است.',400);
 return containerMime(filename,bytes);
}
function containerMime(filename:string,bytes:Uint8Array){
 const head=new TextDecoder('latin1').decode(bytes.slice(0,65536)),tail=new TextDecoder('latin1').decode(bytes.slice(-65536)),ext=filename.split('.').at(-1)?.toLowerCase();
 if(ext==='webm'&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3&&head.includes('webm')&&head.includes('A_OPUS')&&!head.includes('V_VP'))return 'audio/webm';
 if(ext==='ogg'&&head.startsWith('OggS')&&(head.includes('OpusHead')||head.includes('vorbis')))return 'audio/ogg';
 if(['m4a','mp4'].includes(ext||'')&&head.slice(4,8)==='ftyp'&&(head.includes('mp4a')||tail.includes('mp4a')))return 'audio/mp4';
 throw new AccessError('صدای معتبر WebM/Opus، Ogg یا M4A انتخاب کنید.',400);
}

export function validateInboxMusic(filename:string,bytes:Uint8Array){
 if(filename.length>240||/[\x00-\x1f]/.test(filename)||!bytes.length)throw new AccessError('فایل صوتی معتبر انتخاب کنید.',400);
 if(/\.mp3$/i.test(filename)){
  // An ID3v2 tag may precede the first MPEG audio frame.
  let offset=0;
  if(bytes[0]===73&&bytes[1]===68&&bytes[2]===51){
   offset=10+Array.from(bytes.subarray(6,10)).reduce((size,n)=>size*128+(n&127),0);
   if(bytes[3]===4&&(bytes[5]&16))offset+=10;
  }
  const header=bytes[offset+1],rate=bytes[offset+2];
  if(offset+4<bytes.length&&bytes[offset]===255&&(header&224)===224&&(header&6)===2&&(header&24)!==8&&(rate&240)!==240&&(rate&12)!==12)return 'audio/mpeg';
 }else if(/\.wav$/i.test(filename)){
  const signature=new TextDecoder().decode(bytes.subarray(0,12));
  if(bytes.length>=44&&signature.startsWith('RIFF')&&signature.endsWith('WAVE'))return 'audio/wav';
 }else return containerMime(filename,bytes);
 throw new AccessError('محتوای فایل با قالب صوتی انتخاب‌شده سازگار نیست.',400);
}
