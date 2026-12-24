(() => {
  const panel = document.querySelector('.direct-label');
  if (!panel) return;
  const get = name => panel.querySelector('[data-' + name + ']');
  const status = get('status'), printer = get('printer');
  // Keep the version visible even when compact printer settings are collapsed.
  const strip=get('print-version');
  if(strip)panel.appendChild(strip);
  function showVersion(raw){
    if(!strip)return;
    const v=typeof raw==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(raw)?raw:'';
    const diff=v?v.split('.').map((x,i)=>Number(x)-[1,2,4][i]).find(n=>n)||0:null;
    const action=get('get-update');
    get('version-text').textContent='واسط چاپ · نسخهٔ نصب‌شده '+(v||'نامشخص')+' · آخرین نسخه 1.2.4'+(diff===0?' · به‌روز است':diff>0?' · نسخهٔ جدیدتر':'');
    action.hidden=diff>0;
    action.textContent=diff===0?'دانلود مجدد':v?'دانلود به‌روزرسانی':'دریافت نصب‌کننده';
  }
  let width,height,dots,devices=[];
  const profile=()=>devices.find(p=>p.name===printer.value);
  const form = document.querySelector('#label-options');
  const copies = typeof syncBatchLabelCopies === 'function' ? form?.elements.namedItem('copies') : null;
  const fields = () => {
    if(!form)return '';
    const values=new URLSearchParams(new FormData(form));
    // Batch pages can change their count locally. Other options affect the prepared layout.
    if(copies)values.delete('copies');
    return values.toString();
  };
  const initial = fields();
  const key = 'hamnafas.label.printer';
  const deltaAsset = () => profile()?.model==='2120t' && !!document.querySelector('.approved-asset');
  const offsetsKey = () => JSON.stringify([key, printer.value, width, height])+(deltaAsset()?'.asset4530':'');
  function loadOffsets() {
    const [x,y] = JSON.parse(localStorage.getItem(offsetsKey()) || '[0,0]');
    get('x').value = x; get('y').value = y;
  }
  const settings = get('printer-settings');
  function reflectPrinter(){
    if(!settings)return;

    const ready=!get('controls').hidden && !!printer.value;
    get('current-printer').textContent=ready?printer.value:'چاپگر متصل نیست';
    get('send').disabled=!ready;
    if(!ready)settings.open=true;
    if(ready && printer.options.length>1 && printer.value!==localStorage.getItem(key))settings.open=true;
  }
  function sizeForPrinter(){
    dots=profile()?.model==='gx430t'?12:8;
    width=Math.round(Number(panel.dataset.width)*dots);
    height=Math.round(Number(panel.dataset.height)*dots);
  }
  printer.onchange = () => {
    sizeForPrinter();
    get('controls').hidden=!profile();
    reflectPrinter();
    if(printer.value)localStorage.setItem(key,printer.value);
    loadOffsets();
  };
  let port=18743;
  async function call(path, body) {
    const result = await fetch('http://127.0.0.1:'+port+'/' + path, {
      method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit',
      body:JSON.stringify(body), signal:AbortSignal.timeout(60000)
    });
    if(result.status===412)throw Error('وضعیت چاپگر دلتا را بررسی کنید. چاپ انجام نشد. اتصال USB، صف چاپ و دسترسی تغییر پورت را بررسی کنید.');
    if(result.status===409)throw Error('وضعیت چاپگر را بررسی کنید. درِ چاپگر، رول و صف چاپ را کنترل کنید.');
    if (!result.ok) throw Error('رابط چاپ درخواست را نپذیرفت.');
    return result.json();
  }
  let connecting;
  async function discover() {
    get('connect').disabled = true;
    if(settings)get('send').disabled=true;
    printer.disabled = true;
    get('controls').hidden = true;
    printer.replaceChildren(new Option('در حال شناسایی…',''));
    try {
      port=18743;
      let directory;
      try{directory=await call('printers',{});}catch{port=18742;directory=await call('printers',{});}
      const {version}=directory;
      showVersion(version);
      if(!['1.0.0','1.1.0','1.2.2','1.2.3','1.2.4'].includes(version)){
        get('controls').hidden = true; get('install').open = true;
        printer.replaceChildren(new Option('رابط چاپ نیاز به به‌روزرسانی دارد',''));
        status.textContent='برای این صفحه، نسخهٔ ۱٫۲٫۴ رابط چاپ را نصب کنید.';
        return;
      }
      devices=['1.2.2','1.2.3','1.2.4'].includes(version)?directory.labels.filter(p=>p.name&&['g500','gx430t','2120t'].includes(p.model)):directory.printers.map(name=>({name,model:'g500'}));
      const printers=devices.map(p=>p.name);
      printer.replaceChildren(...devices.map(p=>new Option(p.model==='2120t'?'Delta 2120T · '+p.name:p.name,p.name)));
      if (printers.includes(localStorage.getItem(key))) printer.value = localStorage.getItem(key);
      else if(printers.length>1)printer.insertBefore(new Option('انتخاب چاپگر','',true,true),printer.firstChild);
      sizeForPrinter();
      get('controls').hidden = !profile();
      get('install').open = !printers.length;
      printer.disabled=!printers.length;
      if(!printers.length)printer.replaceChildren(new Option('چاپگر سازگار پیدا نشد',''));
      status.textContent = printers.length ? 'رابط چاپ متصل است' : 'لیبل‌پرینتر پیدا نشد. اتصال چاپگر و نسخهٔ رابط را بررسی کنید.';
      loadOffsets();
    } catch {
      showVersion();
      get('controls').hidden = true; get('install').open = true;
      printer.disabled=true;
      printer.replaceChildren(new Option('رابط چاپ در دسترس نیست',''));
      status.textContent = 'ارتباط برقرار نشد. رابط ویندوز را نصب کنید و اجازهٔ دسترسی مرورگر به دستگاه محلی را بدهید.';
    } finally { get('connect').disabled = false; reflectPrinter(); }
  };
  function connect(){
    if(!connecting)connecting=discover().finally(()=>{connecting=null;});
    return connecting;
  }
  get('connect').onclick=connect;
  panel.requestPrint=async test=>{
    panel.scrollIntoView({block:'nearest'});
    if(get('controls').hidden&&printer.disabled)await connect();
    if(get('controls').hidden||!printer.value)return;
    if(printer.options.length>1 && printer.value!==localStorage.getItem(key)){
      if(settings)settings.open=true;
      printer.focus();
      status.textContent='چاپگر را انتخاب کنید و دکمهٔ ارسال را بزنید.';
      return;
    }
    await send(test);
  };
  let renderer;
  function loadRenderer() {
    if (!renderer) renderer = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = '/label-printer/html2canvas.min.js';
      script.onload = resolve;
      script.onerror = () => { renderer = null; reject(Error('ابزار آماده‌سازی لیبل بارگذاری نشد.')); };
      document.head.append(script);
    });
    return renderer;
  }
  async function bitmap(label, dx, dy) {
    const scale = 25.4 * dots / 96;
    const approved = label.matches('.approved-asset');
    if (approved) await prepareApprovedAssets();
    const image = approved ? (dots===8?label.querySelector('canvas'):await drawApprovedAsset(label,dots)) : typeof buildBatchLabelPdf === 'function' ? await buildBatchLabelPdf(label,dots) : await window.html2canvas(label, {
      scale, backgroundColor:'#fff', logging:false, onclone(doc,copy) {
        copy.style.borderColor = 'transparent';
        const style = doc.createElement('style');
        style.textContent = '*{animation:none!important;transition:none!important}';
        doc.head.append(style);
      }
    });
    const row = label.closest('.roll-row');
    const box = label.getBoundingClientRect();
    const origin = row ? row.getBoundingClientRect() : box;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,width,height);
    const left = Math.round((box.left-origin.left)*scale+dx);
    const top = Math.round((box.top-origin.top)*scale+dy);
    if(left<0 || top<0 || left+image.width>width || top+image.height>height){
      const src=image.getContext('2d').getImageData(0,0,image.width,image.height).data;
      for(let sy=0;sy<image.height;sy++)for(let sx=0;sx<image.width;sx++){
        if(sx+left>=0 && sx+left<width && sy+top>=0 && sy+top<height)continue;
        const i=(sy*image.width+sx)*4;
        if(src[i+3]>127 && (src[i]*3+src[i+1]*6+src[i+2])/10<155)
          throw Error('بخشی از محتوای لیبل بیرون محدوده است. اندازه یا نقطهٔ شروع چاپ را اصلاح کنید.');
      }
    }
    ctx.drawImage(image,left,top);
    const pixels = ctx.getImageData(0,0,width,height).data;
    const stride = Math.ceil(width/8), packed = new Uint8Array(stride*height);
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
      const i = (y*width+x)*4;
      if ((pixels[i]*3+pixels[i+1]*6+pixels[i+2])/10 < 155) packed[y*stride+(x>>3)] |= 128 >> (x%8);
    }
    if (!packed.some(byte=>byte)) throw Error('تصویر لیبل خالی است.');
    return packed;
  }
  let busy = false;
  async function send(test) {
    if (busy||!profile()) return;
    if (fields() !== initial) { if(settings)settings.open=true;
      status.textContent=panel.querySelector('.settings')?'تنظیمات تغییر کرده است. ابتدا «اعمال اندازه و چیدمان» را بزنید.':'تنظیمات تغییر کرده است. ابتدا پیش‌نمایش را بزنید.'; return; }
    const x=get('x'), y=get('y');
    if ((copies&&!copies.reportValidity()) || !x.reportValidity() || !y.reportValidity()) return;
    if(copies)syncBatchLabelCopies(copies.valueAsNumber);
    const labels = Array.from(document.querySelectorAll(panel.dataset.selector));
    const groups=new Map();
    for(const label of labels){
      const key=label.closest('.roll-row')||label;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(label);
    }
    const allRows=[...groups.values()];
    const rows=test?allRows.slice(0,1):allRows;
    if (!rows.length || width<1 || width>({g500:864,gx430t:1248,'2120t':448}[profile().model]) || height<32 || height>4000 || rows.length>500 || rows.length*Math.ceil(width/8)*height*2>11500000) {
      status.textContent='اندازه یا تعداد از ظرفیت چاپ مستقیم بیشتر است. اندازه یا تعداد را کم کنید.'; return;
    }
    busy=true;
    panel.querySelectorAll('button,select,input').forEach(e => e.disabled=true);
    let submitted=false;
    try {
      localStorage.setItem(key, printer.value);
      localStorage.setItem(offsetsKey(),JSON.stringify([Number(x.value),Number(y.value)]));
      await document.fonts.ready;
      if (typeof buildBatchLabelPdf !== 'function' && !rows[0][0].matches('.approved-asset')) await loadRenderer();
      const pages=[];
      // Batch copies are identical. Keep a separate bitmap for the partial last row.
      const repeatedRows=new Map();
      for (const row of rows) {
        const cached=repeatedRows.get(row.length);
        if(cached){pages.push(cached);continue;}
        status.textContent='آماده‌سازی لیبل '+(pages.length+1)+' از '+rows.length;
        const merged=new Uint8Array(Math.ceil(width/8)*height);
        for(const label of row){
          const image=await bitmap(label,Number(x.value)*dots,Number(y.value)*dots);
          for(let i=0;i<merged.length;i++)merged[i]|=image[i];
        }
        const page=Array.from(merged,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
        pages.push(page);
        if(copies)repeatedRows.set(row.length,page);
      }
      submitted=true;
      const reply=await call('jobs',{id:crypto.randomUUID(),printer:printer.value,model:profile().model,width,height,pages});
      if (!reply.queued) throw Error();
      status.textContent=rows.reduce((sum,row)=>sum+row.length,0)+' لیبل به صف '+printer.value+' ارسال شد.';
    } catch(error) {
      status.textContent=submitted&&!error.message?.startsWith('وضعیت چاپگر')?'نتیجهٔ ارسال قطعی نیست. پیش از ارسال مجدد، صف چاپگر را بررسی کنید.':(error.message || 'آماده‌سازی چاپ انجام نشد.');
    } finally {
      busy=false; panel.querySelectorAll('button,select,input').forEach(e=>e.disabled=false);
    }
  }
  get('test').onclick=()=>settings?panel.requestPrint(true):send(true);
  get('send').onclick=()=>settings?panel.requestPrint(false):send(false);
  void connect();
})();
