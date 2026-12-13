'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Maximize2,X} from 'lucide-react';
import {MATERIAL_THUMBNAIL_BATCH} from '@/lib/material-photo-limits';
import {latinDigits} from '@/lib/persian-date';

export type MaterialPhotoScope='employee-purchases'|'service-office'|'';
type Scope=MaterialPhotoScope|'product';
const changedEvent='nafasyar-material-photos-changed';
type Lookup={materialId:string;scope:Scope;resolve:(id:string)=>void};
let waiting:Lookup[]=[];
let scheduled=false;

function lookupPhoto(materialId:string,scope:Scope){
 return new Promise<string>(resolve=>{
  waiting.push({materialId,scope,resolve});
  if(!scheduled){scheduled=true;setTimeout(flushLookups,0);}
 });
}

function flushLookups(){
 const pending=waiting;
 waiting=[];
 scheduled=false;
 for(const scope of new Set(pending.map(entry=>entry.scope))){
  const byId=new Map<string,Lookup[]>();
  for(const entry of pending)if(entry.scope===scope){
   const matches=byId.get(entry.materialId)||[];
   matches.push(entry);
   byId.set(entry.materialId,matches);
  }
  const ids=[...byId.keys()];
  for(let start=0;start<ids.length;start+=MATERIAL_THUMBNAIL_BATCH){
   const batch=ids.slice(start,start+MATERIAL_THUMBNAIL_BATCH),query=new URLSearchParams({view:'thumbnail-index'});
   const product=scope==='product';
   if(product)query.set('catalog','1');
   else if(scope)query.set('scope',scope);
   for(const id of batch)query.append(product?'productId':'materialId',id);
   void fetch((product?'/api/product-photos?':'/api/material-photos?')+query,{cache:'no-store'}).then(async response=>{
    if(!response.ok)return new Map<string,string>();
    const result=await response.json() as {photos:{productId:string;materialId:string;photoId:string}[]};
    return new Map(result.photos.map(photo=>[product?photo.productId:photo.materialId,photo.photoId]));
   }).catch(()=>new Map<string,string>()).then(photos=>{
    for(const id of batch)for(const request of byId.get(id)||[])request.resolve(photos.get(id)||'');
   });
  }
 }
}

export function materialPhotosChanged(materialId:string){
 window.dispatchEvent(new CustomEvent(changedEvent,{detail:materialId}));
}

function MaterialPhotoDialog({src,name,onClose}:{src:string;name:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const node=dialog.current;
  if(node&&!node.open)node.showModal();
 },[]);
 return <dialog ref={dialog} className="material-photo-dialog" aria-label={'عکس '+name} dir="rtl"
  onClose={onClose} onKeyDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();if(event.target===event.currentTarget)dialog.current?.close();}}>
  <header><strong>{name}</strong><button autoFocus type="button" className="btn" aria-label="بستن عکس" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
  {failed?<p role="alert">عکس در دسترس نیست.</p>:<img src={src} alt={name} onError={()=>setFailed(true)}/>}
 </dialog>;
}

export function MaterialPhotoButton({thumbnail,original,name,keepFocus=false,large=false}:{
 thumbnail:string;original:string;name:string;keepFocus?:boolean;large?:boolean;
}){
 const [open,setOpen]=useState(false),[failed,setFailed]=useState('');
 if(!thumbnail||!original||failed===thumbnail)return null;
 return <>
  <button className={'material-thumbnail'+(original.startsWith('/api/product-photos?')?' product-thumbnail':'')+(large?' material-thumbnail-large':'')} type="button"
   aria-label={'بزرگ‌نمایی عکس '+name} aria-haspopup="dialog"
   onPointerDown={event=>{if(keepFocus)event.preventDefault();}}
   onClick={event=>{event.stopPropagation();setOpen(true);}}>
   <img src={thumbnail} alt="" loading="lazy" decoding="async" onError={()=>setFailed(thumbnail)}/>
   <Maximize2 size={14} aria-hidden="true"/>
  </button>
  {open&&<MaterialPhotoDialog src={original} name={name} onClose={()=>setOpen(false)}/>}
 </>;
}

export function materialThumbnailId(id?:string){return id?.startsWith('material:')?id:'';}
export function materialIdForCode(code?:string){
 const normalized=latinDigits(String(code||'')).trim();
 return normalized?materialThumbnailId(normalized)||'material:'+normalized:'';
}

export function MaterialThumbnail({materialId,name,scope='',keepFocus=false}:{
 materialId?:string;name:string;scope?:Scope;keepFocus?:boolean;
}){
 const id=scope==='product'?(materialId||''):materialThumbnailId(materialId);
 const anchor=useRef<HTMLSpanElement>(null);
 const [photo,setPhoto]=useState<{materialId:string;scope:Scope;id:string}>();
 useEffect(()=>{
  if(!id)return;
  let active=true,generation=0;
  function load(){
   const current=++generation;
   void lookupPhoto(id,scope).then(photoId=>{
    if(active&&current===generation)setPhoto({materialId:id,scope,id:photoId});
   });
  }
  function changed(event:Event){if((event as CustomEvent<string>).detail===id)load();}
  const node=anchor.current;
  const observer=node&&typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){
    observer?.disconnect();
    load();
   }
  },{rootMargin:'160px'}):undefined;
  if(observer&&node)observer.observe(node);
  else load();
  window.addEventListener(changedEvent,changed);
  return ()=>{active=false;observer?.disconnect();window.removeEventListener(changedEvent,changed);};
 },[id,scope]);
 if(!id)return null;
 if(photo?.materialId!==id||photo.scope!==scope)return <span ref={anchor} className="material-thumbnail-anchor" aria-hidden="true"/>;
 if(!photo.id)return null;
 const query=new URLSearchParams({materialId:id,id:photo.id,...(scope?{scope}:{})});
 const original=scope==='product'?'/api/product-photos?'+new URLSearchParams({catalog:'1',productId:id,v:photo.id}):'/api/material-photos?'+query;
 return <MaterialPhotoButton key={original} thumbnail={original+'&thumb=1'} original={original} name={name} keepFocus={keepFocus}/>;
}

export function ProductThumbnail({productId,name,keepFocus}:{productId?:string;name:string;keepFocus?:boolean}){
 return <MaterialThumbnail materialId={productId} scope="product" name={name} keepFocus={keepFocus}/>;
}

export function MaterialName({productId,materialId,name,children}:{
 productId?:string;materialId?:string;name:string;children?:ReactNode;
}){
 return <span className="material-name-with-thumbnail">{productId?<ProductThumbnail productId={productId} name={name}/>:<MaterialThumbnail materialId={materialId} name={name}/>}<span>{children??name}</span></span>;
}
