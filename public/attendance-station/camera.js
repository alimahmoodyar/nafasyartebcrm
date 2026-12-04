  let frameCallback=null,presentedFrames=0;
  function trackFrames(){
    if(!video.requestVideoFrameCallback)return;
    frameCallback=video.requestVideoFrameCallback((_time,metadata)=>{
      presentedFrames=metadata.presentedFrames;
      trackFrames();
    });
  }
  function stopCamera(){
    if(frameCallback!==null)video.cancelVideoFrameCallback(frameCallback);
    frameCallback=null;presentedFrames=0;
    if(stream)for(const t of stream.getTracks())t.stop();
    stream=null;video.srcObject=null;video.hidden=true;el('guide').hidden=true;el('off').hidden=false;
  }
  function cancel(){job++;busy=false;stopCamera();draw()}
  function discard(){samples=[];el('previews').replaceChildren()}
  function assertCurrent(ticket){if(ticket!==job)throw new DOMException('cancelled','AbortError')}
  async function camera(ticket){
    if(!stream){
      if(!navigator.mediaDevices?.getUserMedia)fail('این صفحه را مستقیماً در Chrome روی همین سیستم باز کنید.');
      const granted=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:{ideal:'user'}}});
      if(ticket!==job){granted.getTracks().forEach(t=>t.stop());assertCurrent(ticket)}
      stream=granted;video.srcObject=stream;video.hidden=false;el('off').hidden=true;el('guide').hidden=false;
      trackFrames();
      granted.getVideoTracks()[0].onended=()=>{if(stream===granted){cancel();say('اتصال وب‌کم قطع شد. دوباره تلاش کنید.',true)}};
    }
    let playbackError;
    void video.play().catch(error=>{playbackError=error});
    const deadline=performance.now()+10000;
    while(video.paused||video.readyState<2||!video.videoWidth||!video.videoHeight){
      assertCurrent(ticket);
      if(playbackError)throw playbackError;
      if(performance.now()>=deadline)fail('از وب‌کم تصویر آماده دریافت نشد. اتصال دوربین را بررسی کنید.');
      await pause(100);
    }
    assertCurrent(ticket);
  }
  function frame(){
    const image=document.createElement('canvas');image.width=Math.min(640,video.videoWidth);image.height=Math.round(image.width*video.videoHeight/video.videoWidth);
    image.getContext('2d').drawImage(video,0,0,image.width,image.height);return image;
  }
  class FaceFrameError extends Error{}
  // Measure contrast inside the on-screen face guide so a bright window in the
  // background doesn't set the exposure. Apply the same curve to the entire frame.
  function detectorFallback(canvas){
    const {width,height}=canvas;
    const pixels=canvas.getContext('2d').getImageData(0,0,width,height);
    const histogram=new Uint32Array(256);
    let count=0;
    for(let y=Math.floor(height*.20);y<height*.80;y+=4){
      for(let x=Math.floor(width*.30);x<width*.70;x+=4){
        const i=4*(y*width+x),rgb=pixels.data;
        histogram[(rgb[i]*77+rgb[i+1]*150+rgb[i+2]*29)>>8]++;
        count++;
      }
    }
    function percentile(fraction){
      let sum=0;
      for(let i=0;i<255;i++){
        sum+=histogram[i];
        if(sum>=count*fraction)return i;
      }
      return 255;
    }
    const low=percentile(.04),high=percentile(.96),span=high-low;
    const guide=high<55?'تصویر داخل کادر تاریک است. نور را از روبه‌رو بیشتر کنید.':
      low>205?'داخل کادر بیش از حد روشن است. زاویهٔ دوربین یا نور را تغییر دهید.':
      span<35?'جزئیات صورت در کادر کم است. صورت را وسط کادر بیاورید و نور یا فوکوس دوربین را بررسی کنید.':
      'مستقیم به دوربین نگاه کنید و صورت را داخل کادر نزدیک‌تر بیاورید.';
    if(span<6){
      // A uniform full frame can occur during webcam warm-up. Skip inference only
      // when there is no useful contrast elsewhere in the image either.
      let min=255,max=0;
      const rgb=pixels.data;
      for(let i=0;i<rgb.length&&max-min<6;i+=4){
        const value=(rgb[i]*77+rgb[i+1]*150+rgb[i+2]*29)>>8;
        min=Math.min(min,value);max=Math.max(max,value);
      }
      return {image:canvas,guide,blank:max-min<6};
    }
    if(span>=155)return {image:canvas,guide};
    const lut=new Uint8ClampedArray(256);
    for(let i=0;i<256;i++)lut[i]=16+(i-low)*220/span;
    const rgb=pixels.data;
    for(let i=0;i<rgb.length;i+=4){
      rgb[i]=lut[rgb[i]];rgb[i+1]=lut[rgb[i+1]];rgb[i+2]=lut[rgb[i+2]];
    }
    const image=document.createElement('canvas');
    image.width=width;image.height=height;
    image.getContext('2d').putImageData(pixels,0,0);
    return {image,guide};
  }
  function detectFaces(image,inputSize){
    const options=new faceapi.TinyFaceDetectorOptions({inputSize,scoreThreshold:.42});
    return faceapi.detectAllFaces(image,options).withFaceLandmarks(true).withFaceDescriptors();
  }
  async function faceObservation(canvas,preferEnhanced=false){
    const {image,guide,blank}=detectorFallback(canvas);
    if(blank)throw new FaceFrameError('چهره پیدا نشد. '+guide);
    let enhanced=preferEnhanced&&image!==canvas;
    let faces=await detectFaces(enhanced?image:canvas,enhanced?512:416);
    if(!faces.length){
      enhanced=!enhanced;
      faces=await detectFaces(enhanced?image:canvas,enhanced?512:416);
      if(!faces.length)throw new FaceFrameError('چهره پیدا نشد. '+guide);
    }
    if(faces.length!==1)throw new FaceFrameError('چند چهره در تصویر است. فقط یک نفر مقابل دوربین بایستد.');
    const f=faces[0];if(f.detection.box.width<canvas.width*.14)throw new FaceFrameError('کمی به دوربین نزدیک‌تر شوید.');
    if(f.descriptor.length!==128||!f.descriptor.every(Number.isFinite))throw new FaceFrameError('کیفیت تصویر کافی نیست. روبه نور بایستید.');
    return {descriptor:f.descriptor,landmarks:f.landmarks,detection:f.detection,enhanced};
  }
  async function describe(canvas){
    return Array.from((await faceObservation(canvas)).descriptor);
  }
  const distance=(a,b)=>Math.sqrt(a.reduce((sum,x,i)=>sum+(x-b[i])**2,0));
  // Require agreement with at least two enrollment samples and separation from the runner-up.
  const score=(vector,p)=>p.vectors.map(v=>distance(vector,v)).sort((a,b)=>a-b)[1];
  function identify(vector,people){
    const ranked=people.map(p=>({id:p.id,d:score(vector,p)})).sort((a,b)=>a.d-b.d);
    if(!ranked.length||ranked[0].d>.48||(ranked[1]&&ranked[1].d-ranked[0].d<.07))throw new FaceFrameError('چهره با نمونه‌های این ایستگاه تطبیق مطمئن ندارد. مستقیم به دوربین نگاه کنید.');
    return ranked[0].id;
  }
  async function recognizePunch(ticket,registered,session){
    let deadline=session?.until??performance.now()+15000,candidate=null,lastFrame,checking=false,preferEnhanced=false;
    const recent=[];
    let guide='به دوربین نگاه کنید.';
    say(guide);
    await pause(850);
    while(performance.now()<deadline){
      assertCurrent(ticket);
      const currentFrame=frameCallback!==null?presentedFrames:video.getVideoPlaybackQuality?.().totalVideoFrames||video.currentTime;
      if(video.readyState>=2&&currentFrame!==lastFrame){
        lastFrame=currentFrame;
        try{
          const image=frame(),face=await faceObservation(image,preferEnhanced);
          preferEnhanced=face.enhanced;
          const id=identify(face.descriptor,registered);
          if(session&&await session.stillRecent(id)){
            throw new FaceFrameError('تردد این فرد در پنج دقیقهٔ اخیر ثبت شده است. نفر بعدی مقابل دوربین بایستد.');
          }
          assertCurrent(ticket);
          say('در حال بررسی زنده‌بودن چهره؛ به دوربین نگاه کنید.');
          const result=await assessMiniFasNet(image,face.detection.box);
          assertCurrent(ticket);
          if(!checking){checking=true;if(!session)deadline=performance.now()+25000;}
          if(id!==candidate)recent.length=0;
          candidate=id;
          recent.push(result);
          if(recent.length>5)recent.shift();
          if(supportsMiniFasNet(recent))return id;
          guide='در حال بررسی زنده‌بودن چهره؛ کمی روبه‌روی دوربین بمانید.';
        }catch(error){
          assertCurrent(ticket);
          if(!(error instanceof FaceFrameError))throw error;
          candidate=null;recent.length=0;guide=error.message;
        }
        say(guide);
      }
      await pause(160);
    }
    assertCurrent(ticket);
    if(session)return null;
    fail('ترددی ثبت نشد. '+(candidate?'چهره شناسایی شد اما زنده‌بودن آن تأیید نشد. روبه‌روی نور بایستید و دوباره تلاش کنید.':guide));
  }
