'use client';
import {createContext,useContext,useEffect,useRef,type RefObject} from 'react';

export type CartableSearchPosition={query:string;page:number};
export type HospitalCartableOrigin=
 | {view:'role';rowId:string}
 | {view:'cartable';rowId:string;search:CartableSearchPosition};

type HospitalCartableNavigation={
 open:(target:string,origin:HospitalCartableOrigin)=>boolean;
 restore?:HospitalCartableOrigin;
};

export const HospitalCartableNavigationContext=createContext<HospitalCartableNavigation|null>(null);
export const useHospitalCartableNavigation=()=>useContext(HospitalCartableNavigationContext);

export function useRestoreCartableRow(root:RefObject<HTMLElement|null>,origin:HospitalCartableOrigin|undefined,ready:boolean){
 const restored=useRef<HospitalCartableOrigin|undefined>(undefined);
 useEffect(()=>{
  if(!origin||!ready||restored.current===origin)return;
  const frame=requestAnimationFrame(()=>{
   const list=root.current;
   if(!list||list.closest('[hidden], [data-state="closed"]'))return;
   const button=Array.from(list.querySelectorAll<HTMLButtonElement>('[data-hospital-return-row]'))
    .find(action=>action.dataset.hospitalReturnRow===origin.rowId);
   const target=button||list.querySelector<HTMLElement>('[data-hospital-return-fallback]');
   if(target){
    restored.current=origin;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
   }
  });
  return ()=>cancelAnimationFrame(frame);
 },[root,origin,ready]);
}
