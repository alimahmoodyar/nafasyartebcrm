// MiniFASNetV2 with the upstream 2.7 crop and BGR byte inputs.
async function assessMiniFasNet(canvas,box){
  const session=await loadStationPad('minifasnet-v2');
  const scale=Math.min(2.7,(canvas.width-1)/box.width,(canvas.height-1)/box.height);
  const width=box.width*scale,height=box.height*scale;
  const x=Math.min(canvas.width-1-width,Math.max(0,box.x+(box.width-width)/2));
  const y=Math.min(canvas.height-1-height,Math.max(0,box.y+(box.height-height)/2));
  const left=Math.floor(x),top=Math.floor(y);
  const patch=stationFacePixels(canvas,{x:left,y:top,width:Math.floor(x+width)-left+1,height:Math.floor(y+height)-top+1},80);
  const plane=80*80,channels=new Float32Array(3*plane);
  for(let i=0;i<plane;i++){
    channels[i]=patch[4*i+2];
    channels[plane+i]=patch[4*i+1];
    channels[2*plane+i]=patch[4*i];
  }
  const output=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',channels,[1,3,80,80])});
  const scores=output[session.outputNames[0]].data;
  if(scores.length!==3||!scores.every(value=>Number.isFinite(value)&&value>=0&&value<=1))throw Error('پاسخ مدل آزمایشی تشخیص زنده‌بودن معتبر نیست.');
  return {liveScore:scores[1],spoofScore:Math.max(scores[0],scores[2]),pixels:stationFacePixels(canvas,box,128)};
}

function supportsMiniFasNet(recent){
  return recent.length===5&&recent.filter(sample=>sample.spoofScore>=.60).length<3&&supportsLiveFace(recent);
}
