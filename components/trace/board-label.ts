import {latinDigits,persianDigits} from '@/lib/persian-date';

// A single 8-dot/mm layout for the 45 × 30 mm thermal label and browser reprints.
const ns='http://www.w3.org/2000/svg';
function svgNode(tag:string,attrs:Record<string,string|number>){
 const node=document.createElementNS(ns,tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
 return node;
}
function identity(rawName:string,rawModel:string){
 let name=rawName.trim().replace(/\s+/g,' ');
 const model=rawModel.trim();
 // Older trial rows contain both values in one field.
 if(model&&name.toLowerCase().endsWith(' '+model.toLowerCase()))name=name.slice(0,-model.length).trim();
 if(name.toLowerCase()===model.toLowerCase())name='';
 const litres=name.match(/(?:^|\s)([0-9۰-۹٠-٩]+(?:[.٫][0-9۰-۹٠-٩]+)?)\s*لیتر[یي]?(?=\s|$)/);
 const capacity=litres?persianDigits(latinDigits(litres[1]))+' لیتری':'';
 if(litres)name=name.replace(litres[0],' ').replace(/\s+/g,' ').trim();
 if(/^سوش[یي]ا$/.test(name))name='اکسیژن‌ساز '+name;
 return {name:name||'دستگاه',model,capacity};
}
export function boardLabel(qr:string,body:string,rawName:string,rawModel:string,mode:'activation'|'legacy'|'trial'){
 const {name,model,capacity}=identity(rawName,rawModel);
 const svg=svgNode('svg',{viewBox:'0 0 360 240',width:360,height:240,fill:'black'});
 const measure=document.createElement('canvas').getContext('2d')!;
 const font='Tahoma, Arial, sans-serif';
 function line(value:string,x:number,y:number,size:number,width:number,dir='rtl',family=font){
  if(!value)return;
  measure.font='bold '+size+'px '+family;
  const full=measure.measureText(value).width;
  const el=svgNode('text',{x,y,direction:dir,'text-anchor':'middle','font-family':family,'font-weight':'bold','font-size':size});
  if(full>width){el.setAttribute('textLength',String(width));el.setAttribute('lengthAdjust','spacingAndGlyphs')}
  el.textContent=value;
  svg.appendChild(el);
 }
 svg.appendChild(svgNode('rect',{width:360,height:240,fill:'white'}));
 const code=new DOMParser().parseFromString(qr,'image/svg+xml').documentElement;
 // Keep the entire QR including its four-module quiet zone at integral dot positions.
 const size=Number(code.getAttribute('viewBox')?.split(' ')[2]);
 if(code.localName!=='svg'||!Number.isFinite(size)||size<50)throw Error('تصویر QR آماده نیست.');
 const side=Math.min(180,size);
 code.setAttribute('x',String((180-side)/2));code.setAttribute('y',String((180-side)/2));
 code.setAttribute('width',String(side));code.setAttribute('height',String(side));
 code.setAttribute('shape-rendering','crispEdges');
 svg.appendChild(code);
 svg.appendChild(svgNode('path',{d:'M183 23h34 M313 23h34 M183 105h164 M14 184h332',stroke:'black','stroke-width':2,fill:'none'}));
 line(mode==='trial'?'آزمایشی':'نفس‌یار طب',265,29,16,92);
 measure.font='bold 20px '+font;
 if(measure.measureText(name).width<=230)line(name,265,62,20,164);
 else{
  // Keep the model and serial independent of wrapping in a long product name.
  const spaces=Array.from(name.matchAll(/ /g),m=>m.index!);
  const mid=Math.floor(name.length/2);
  const cut=spaces.sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid))[0]||mid;
  line(name.slice(0,cut).trim(),265,51,16,164);
  line(name.slice(cut).trim(),265,71,16,164);
 }
 const modelDir=/^[^آ-ی]*$/.test(model)?'ltr':'rtl';
 if(capacity&&model){
  line(capacity,310,95,16,73);
  line('•',265,94,15,8);
  line(model,220,95,18,73,modelDir);
 }else line(model||capacity,265,95,18,164,model?modelDir:'rtl');
 line('شماره سریال',265,130,15,164);
 line(body,265,167,35,164,'ltr','Consolas, monospace');
 if(mode==='activation'){
  line('برای فعال‌سازی گارانتی، اسکن کنید',203,218,18,262);
  svg.appendChild(svgNode('path',{d:'M50 219H40Q34 219 34 212V203M28 209L34 203 40 209',stroke:'black','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':3,fill:'none'}));
 }else line(mode==='trial'?'لیبل آزمایشی · فاقد فعال‌سازی':'شناسهٔ دستگاه · هم‌نفس',180,218,18,320);
 return svg;
}
