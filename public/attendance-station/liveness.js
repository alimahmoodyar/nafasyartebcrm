// Offline RGB presentation-attack detection. Preprocessing follows Open Model Zoo's
// original anti-spoof-mn3 ONNX input contract (RGB, NCHW, class zero is live).
const padSessions=new Map();
async function loadStationPad(model='anti-spoof-mn3'){
  if(!padSessions.has(model)){
    const loading=(async()=>{
      ort.env.wasm.numThreads=1;
      ort.env.wasm.simd=true;
      ort.env.wasm.wasmPaths=new URL('./pad/',location.href).href;
      return ort.InferenceSession.create(new URL('./pad/'+model+'.onnx',location.href).href,{executionProviders:['wasm']});
    })().catch(error=>{padSessions.delete(model);console.error('Station PAD initialization failed',error);throw Error('مدل تشخیص زنده‌بودن آماده نیست. وضعیت فایل‌های آفلاین ایستگاه را بررسی کنید.');});
    padSessions.set(model,loading);
  }
  return padSessions.get(model);
}
function stationFacePixels(canvas,box,size){
  const crop=document.createElement('canvas');
  crop.width=size;crop.height=size;
  const ctx=crop.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(canvas,box.x,box.y,box.width,box.height,0,0,size,size);
  return ctx.getImageData(0,0,size,size).data;
}
async function assessStationFace(canvas,box){
  const session=await loadStationPad();
  const rgba=stationFacePixels(canvas,box,128);
  const plane=128*128,input=new Float32Array(3*plane);
  const mean=[151.2405,119.5950,107.8395],scale=[63.0105,56.4570,55.0035];
  for(let i=0;i<plane;i++){
    for(let ch=0;ch<3;ch++)input[ch*plane+i]=(rgba[4*i+ch]-mean[ch])/scale[ch];
  }
  const output=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',input,[1,3,128,128])});
  const scores=output[session.outputNames[0]].data;
  if(scores.length!==2||!scores.every(value=>Number.isFinite(value)&&value>=0&&value<=1))throw Error('نتیجهٔ معتبر از مدل زنده‌بودن دریافت نشد.');
  return {liveScore:scores[0],pixels:rgba};
}
function changedFaceFrame(first,next){
  if(!first||!next||first.length!==next.length)return false;
  let changed=0;
  for(let i=0;i<first.length;i+=16){
    if(Math.abs(first[i]-next[i])>3)changed++;
  }
  return changed>first.length/16*0.02;
}
function supportsLiveFace(recent){
  const live=recent.filter(sample=>sample.liveScore>=0.60);
  if(live.length<3||live.reduce((sum,sample)=>sum+sample.liveScore,0)/live.length<0.86)return false;
  // Classifier agreement alone cannot verify a frozen image.
  return live.slice(1).some(sample=>changedFaceFrame(live[0].pixels,sample.pixels));
}
