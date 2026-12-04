import './vosk.js';

const modelURL = new URL('./fa-0.42.tar.gz', import.meta.url).href;
const wakeVariants = ['منو ببین', 'من رو ببین', 'من را ببین'];
const minimumWordConfidence = 0.85;

function normalize(text) {
  return String(text).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]+/g, ' ').trim();
}

export function isWakePhrase(result) {
  const phrase = normalize(result?.text || '');
  if (!wakeVariants.includes(phrase) || !Array.isArray(result?.result)) return false;
  const words = result.result;
  return normalize(words.map(token => token.word).join(' ')) === phrase &&
    words.every(token => Number.isFinite(token.conf) && token.conf >= minimumWordConfidence);
}

export async function startWake(onWake, onInterrupted, signal) {
  if (typeof onWake !== 'function') throw new TypeError('تابع فراخوان دوربین لازم است.');
  if (!navigator.serviceWorker?.controller) throw new Error('ابتدا نصب آفلاین ایستگاه را کامل کنید و ایستگاه را باز کنید.');
  const context = new AudioContext({sampleRate: 16000});
  let model, recognizer, stream, source, processor, watchdog;
  let stopped = false, processing = false;
  let lastWake = -Infinity;
  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(watchdog);
    signal.removeEventListener('abort', abort);
    stream?.getTracks().forEach(track => track.stop());
    if (processor) processor.onaudioprocess = null;
    source?.disconnect();
    processor?.disconnect();
    recognizer?.remove();
    model?.terminate();
    if (context.state !== 'closed') await context.close();
  }
  const abort = () => { void stop().catch(() => {}); };
  signal.addEventListener('abort', abort, {once:true});
  const interrupt = () => {
    if (stopped) return;
    abort();
    onInterrupted();
  };
  try {
    signal.throwIfAborted();
    await context.resume();
    signal.throwIfAborted();
    const granted = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, noiseSuppression: true, echoCancellation: true}, video: false});
    if (signal.aborted) {
      granted.getTracks().forEach(track => track.stop());
      signal.throwIfAborted();
    }
    stream = granted;
    model = new globalThis.Vosk.Model(modelURL, -1);
    await new Promise((resolve, reject) => {
      const finish = error => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve();
      };
      const onAbort = () => finish(signal.reason);
      const timeout = setTimeout(() => finish(new Error('آماده‌سازی تشخیص گفتار بیش از حد طول کشید.')), 120000);
      signal.addEventListener('abort', onAbort, {once:true});
      model.on('load', message => finish(message.result ? null : new Error('مدل گفتار فارسی روی ایستگاه آماده نیست.')));
      model.on('error', () => finish(new Error('مدل گفتار فارسی بارگذاری نشد.')));
    });
    signal.throwIfAborted();
    recognizer = new model.KaldiRecognizer(context.sampleRate);
    recognizer.setWords(true);
    const audioTimeout = 8000;
    let lastFrame = Date.now(), lastResult = lastFrame;
    recognizer.on('partialresult', () => { lastResult = Date.now(); });
    recognizer.on('result', async ({result}) => {
      if (Date.now() - lastFrame >= audioTimeout) { interrupt(); return; }
      lastResult = Date.now();
      if (stopped || processing || performance.now() - lastWake < 2500) return;
      if (!isWakePhrase(result)) return;
      processing = true;
      lastWake = performance.now();
      try {await onWake();} catch (error) { console.error('Station wake action failed', error); }
      finally {processing = false;}
    });
    source = context.createMediaStreamSource(stream);
    processor = context.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = event => {
      if (stopped) return;
      const now = Date.now();
      if (now - lastFrame >= audioTimeout || now - lastResult >= audioTimeout) { interrupt(); return; }
      lastFrame = now;
      // Keep advancing the decoder while the camera is open. Results from that
      // interval are ignored above rather than leaving an unfinished utterance.
      try {recognizer.acceptWaveform(event.inputBuffer);}
      catch { interrupt(); }
    };
    source.connect(processor);
    processor.connect(context.destination);
    const track = stream.getAudioTracks()[0];
    track.addEventListener('ended', interrupt, {once:true});
    watchdog = setInterval(() => {
      if (Date.now() - lastResult >= audioTimeout || track.readyState === 'ended') interrupt();
    }, 2000);
    return stop;
  } catch (error) {await stop();throw error;}
}
