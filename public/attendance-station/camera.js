  function stopCamera(){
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
  async function describe(canvas){
    const faces=await faceapi.detectAllFaces(canvas,new faceapi.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:.42})).withFaceLandmarks(true).withFaceDescriptors();
    if(!faces.length)throw new FaceFrameError('چهره پیدا نشد. روبه نور بایستید و صورت را داخل کادر بیاورید.');
    if(faces.length!==1)throw new FaceFrameError('چند چهره در تصویر است. فقط یک نفر مقابل دوربین بایستد.');
    const f=faces[0];if(f.detection.box.width<canvas.width*.14)throw new FaceFrameError('کمی به دوربین نزدیک‌تر شوید.');
    if(f.descriptor.length!==128||!f.descriptor.every(Number.isFinite))throw new FaceFrameError('کیفیت تصویر کافی نیست. روبه نور بایستید.');
    return Array.from(f.descriptor);
  }
  const distance=(a,b)=>Math.sqrt(a.reduce((sum,x,i)=>sum+(x-b[i])**2,0));
  // Require agreement with at least two enrollment samples and separation from the runner-up.
  const score=(vector,p)=>p.vectors.map(v=>distance(vector,v)).sort((a,b)=>a-b)[1];
  function identify(vector,people){
    const ranked=people.map(p=>({id:p.id,d:score(vector,p)})).sort((a,b)=>a.d-b.d);
    if(!ranked.length||ranked[0].d>.48||(ranked[1]&&ranked[1].d-ranked[0].d<.07))throw new FaceFrameError('چهره با نمونه‌های این ایستگاه تطبیق مطمئن ندارد. مستقیم به دوربین نگاه کنید.');
    return ranked[0].id;
  }
  async function recognizePunch(ticket,registered){
    const searchUntil=performance.now()+15000;
    let confirmUntil=searchUntil;
    let candidate=null,lastFrame,guide='تصویر تازه‌ای از دوربین دریافت نشد.';
    say('صورت را داخل کادر نگه دارید. جست‌وجوی چهره تا ۱۵ ثانیه ادامه دارد.');
    await pause(850);
    while(performance.now()<confirmUntil){
      assertCurrent(ticket);
      const currentFrame=video.getVideoPlaybackQuality?.().totalVideoFrames||video.currentTime;
      if(video.readyState>=2&&currentFrame!==lastFrame){
        lastFrame=currentFrame;
        const confirming=performance.now()>=searchUntil;
        try{
          const id=identify(await describe(frame()),registered);
          assertCurrent(ticket);
          if(id===candidate)return id;
          if(confirming)break;
          candidate=id;
          // A slow first inference still gets a fresh frame to confirm the match.
          confirmUntil=Math.max(searchUntil,performance.now()+1500);
          guide='چهره پیدا شد. یک لحظه روبه دوربین بمانید.';
        }catch(error){
          assertCurrent(ticket);
          if(!(error instanceof FaceFrameError))throw error;
          candidate=null;confirmUntil=searchUntil;guide=error.message;
        }
        say(guide);
      }
      await pause(240);
    }
    assertCurrent(ticket);
    fail('مهلت تشخیص تمام شد و ترددی ثبت نشد. '+(candidate?'تطبیق در تصویر دوم تأیید نشد.':guide));
  }
