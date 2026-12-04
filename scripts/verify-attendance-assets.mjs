import {readFileSync, statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../public/',import.meta.url));
const output=resolve(process.argv[2]||'dist/client');
const manifests=['face_landmark_68_tiny','face_recognition','tiny_face_detector'].map(name=>'models/'+name+'_model-weights_manifest.json');
const speech=JSON.parse(readFileSync(join(source,'attendance-station/speech/assets.json'),'utf8'));
const models=manifests.flatMap(name=>JSON.parse(readFileSync(join(source,'attendance-station',name),'utf8')).flatMap(group=>group.paths.map(file=>'models/'+file)));
const station=['liveness.js','mini-liveness.js','pad/ort.wasm.min.js','pad/ort-wasm-simd.wasm','pad/minifasnet-v2.onnx','pad/MINIFASNET-LICENSE.txt','pad/MINIFASNET-NOTICE.txt','index.html','manifest.webmanifest','sw.js','station.js','storage.js','device.js','version.json','camera.js','acknowledge.js','style.css','face-api.min.js','speech/assets.json',...manifests,...models,...speech];
const files=[...new Set(station.map(file=>'attendance-station/'+file)), 'downloads/hamnafas-station-window.zip','downloads/hamnafas-station-device.zip','brand/nafasyar-logo.png','fonts/Vazirmatn.woff2','brand/hamnafas-192.png','brand/hamnafas-512.png'];

const missing=files.filter(file=>{
 try{
  const built=statSync(join(output,file));
  return !built.isFile()||!built.size||!readFileSync(join(source,file)).equals(readFileSync(join(output,file)));
 }catch{return true;}
});
if(missing.length)throw Error('Attendance station files missing or incomplete in '+output+'\n'+missing.join('\n'));
console.log('Verified '+files.length+' attendance station assets in '+output);
