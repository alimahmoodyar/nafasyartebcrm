export const smsPanelTimeoutMs=20_000;

export function smsPanelNetworkFailure(error:unknown,signal:AbortSignal){
 const failure=error instanceof Error?error:null;
 const nested=failure?.cause as {code?:unknown;message?:unknown}|undefined;
 const cause=[failure?.message,nested?.code,nested?.message].filter(value=>typeof value==='string').join(' ');
 if(signal.aborted||/ETIMEDOUT|UND_ERR_\w+_TIMEOUT/i.test(cause)){
  return {reason:'network_timeout',message:'مهلت پاسخ پنل پیامک پایان یافت.'} as const;
 }
 if(/certificate|TLS|SSL|CERT_/i.test(cause)){
  return {reason:'network_tls',message:'اتصال امن به پنل پیامک برقرار نشد.'} as const;
 }
 if(/DNS|ENOTFOUND|EAI_AGAIN/i.test(cause)){
  return {reason:'network_dns',message:'سرور نتوانست نشانی پنل پیامک را پیدا کند.'} as const;
 }
 return {reason:'network_error',message:'سرور پاسخی از پنل پیامک دریافت نکرد.'} as const;
}
