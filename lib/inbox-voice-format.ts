export const inboxVoiceLimit=20*1024*1024;
export const inboxVoiceMaxMinutes=15;
export const inboxVoiceMaxDurationMs=inboxVoiceMaxMinutes*60*1000;
export const inboxVoiceBitrate=32000;

const recordingFormats=['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/mp4;codecs=mp4a.40.2','audio/mp4'];
export function createInboxVoiceRecorder(stream:MediaStream){
 for(const mimeType of recordingFormats){
  if(!MediaRecorder.isTypeSupported?.(mimeType))continue;
  try{return new MediaRecorder(stream,{mimeType,audioBitsPerSecond:inboxVoiceBitrate});}catch{/* Try the next supported container. */}
 }
 return new MediaRecorder(stream,{audioBitsPerSecond:inboxVoiceBitrate});
}
