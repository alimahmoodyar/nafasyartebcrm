'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,Check} from 'lucide-react';
import {ProductThumbnail,MaterialThumbnail,type MaterialPhotoScope} from './material-thumbnail';

type Choice={id:string;code:string;name:string;accountingCode?:string;productId?:string;materialId?:string;disabled?:boolean};
const normalize=(s:string)=>s.toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/\u200c/g,' ').trim();
export function searchMaterials(choices:Choice[],query:string){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 return choices.filter(c=>words.every(word=>normalize([c.code,c.accountingCode,c.name].join(' ')).includes(word)));
}

type ProductChoice={id:string;name:string;model?:string;disabled?:boolean;code?:string;accountingCode?:string};
export function ProductSelect({products,...props}:Omit<Parameters<typeof MaterialSelect>[0],'choices'|'photoScope'>&{products:ProductChoice[]}){
 return <MaterialSelect title="محصول" placeholder="جست‌وجوی نام، مدل یا کد محصول" listLabel="محصولات"
  emptyMessage="محصولی پیدا نشد." {...props} choices={products.map(p=>({
   id:p.id,productId:p.id,disabled:p.disabled,code:p.code||'',accountingCode:p.accountingCode,
   name:[...new Set([p.name,p.model].filter(Boolean))].join(' · ')
  }))}/>;
}

export function MaterialSelect({value,onChange,choices,title='کالا',placeholder='جست‌وجو با نام یا کد کالا',required=true,disabled=false,className='',emptyMessage='کالایی با این نام یا کد پیدا نشد.',listLabel='کالاها',photoScope=''}:{value:string;onChange:(id:string)=>void;choices:Choice[];title?:string;placeholder?:string;required?:boolean;disabled?:boolean;className?:string;emptyMessage?:string;listLabel?:string;photoScope?:MaterialPhotoScope}){
 const id=useId(),input=useRef<HTMLInputElement>(null),[open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0);
 const selected=choices.find(c=>c.id===value),matches=searchMaterials(choices,query),shown=matches.slice(0,100),index=Math.min(active,Math.max(0,shown.length-1));
 const label=(c:Choice)=>[c.code,c.name].filter(Boolean).join(' · ');
 useEffect(()=>{input.current?.setCustomValidity(!required||selected?'':'کالا را از فهرست انتخاب کنید.');},[selected?.id,required]);
 useEffect(()=>{if(open)document.getElementById(id+'-option-'+index)?.scrollIntoView({block:'nearest'});},[open,index,id]);
 function choose(c:Choice){if(c.disabled)return;onChange(c.id);setQuery('');setOpen(false);}
 function close(){setOpen(false);setQuery('');setActive(0);}
 return <div className={'field '+className} style={{position:'relative',minWidth:0}}
  onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))close();}}>
  <label id={id+'-label'} htmlFor={id+'-input'}>{title}</label>
  <div className="material-select-input-row">
   {selected&&!open&&(selected.productId?<ProductThumbnail productId={selected.productId} name={selected.name}/>:<MaterialThumbnail materialId={selected.materialId||selected.id} name={selected.name} scope={photoScope}/>)}
   <div className="material-select-input">
   <input ref={input} id={id+'-input'} role="combobox" aria-labelledby={id+'-label'} aria-autocomplete="list" aria-expanded={open} aria-controls={open?id+'-list':undefined} aria-activedescendant={open&&shown.length?id+'-option-'+index:undefined} type="search" autoComplete="off" required={required} disabled={disabled} placeholder={placeholder} value={open?query:selected?label(selected):''} onFocus={()=>{if(!open){setQuery('');setActive(0);setOpen(true);}}} onChange={e=>{setQuery(e.target.value);if(!required&&!e.target.value)onChange('');setActive(0);setOpen(true);}} onKeyDown={e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open){setOpen(true);setQuery('');setActive(0);}else setActive(n=>Math.max(0,Math.min(shown.length-1,n+(e.key==='ArrowDown'?1:-1))));}
    else if(e.key==='Enter'&&open){e.preventDefault();if(shown[index])choose(shown[index]);}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
   }} style={{paddingInlineEnd:36}}/>
   <ChevronDown size={18} aria-hidden style={{position:'absolute',insetInlineEnd:12,top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}/>
   </div>
  </div>
  {open&&<div id={id+'-list'} role="listbox" aria-label={listLabel} style={{position:'absolute',top:'100%',insetInline:0,zIndex:80,maxHeight:260,overflowY:'auto',background:'var(--background,#fff)',border:'1px solid #d6deec',borderRadius:10,boxShadow:'0 8px 24px #0002'}}>
   {!required&&value&&<button type="button" className="btn" onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange('');close()}}>پاک کردن انتخاب</button>}
   {!shown.length?<p role="status" style={{padding:12}}>{emptyMessage}</p>:shown.map((c,i)=><div key={c.id} role="presentation" className="material-select-row" data-active={i===index} onMouseEnter={()=>setActive(i)}>
    {c.productId?<ProductThumbnail productId={c.productId} name={c.name} keepFocus/>:<MaterialThumbnail materialId={c.materialId||c.id} name={c.name} scope={photoScope} keepFocus/>}
    <button data-pair-open="material-select:b0781bb64ea9" data-pair-item={JSON.stringify([c.id])} id={id+'-option-'+i} type="button" role="option" disabled={c.disabled} tabIndex={-1} aria-selected={value===c.id} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(c)} style={{display:'flex',alignItems:'center',gap:8,width:'100%',textAlign:'right',padding:'10px 12px',border:0,color:'inherit',background:'transparent'}}><span style={{flex:1}}><bdi dir="ltr">{c.code}</bdi>{c.code&&' · '}{c.name}</span>{value===c.id&&<Check size={16} aria-hidden/>}</button>
   </div>)}
   {matches.length>shown.length&&<p role="status" style={{padding:12}}>برای دیدن نتیجهٔ موردنظر نام یا کد را دقیق‌تر وارد کنید.</p>}
  </div>}
 </div>;
}
