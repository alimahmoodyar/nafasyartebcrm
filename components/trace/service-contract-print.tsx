'use client';
import {createPortal} from 'react-dom';
import {useEffect,useRef} from 'react';
import {formatDate} from '@/lib/persian-date';
import './service-contract-print.css';

type Copy={number:string;agentName:string;startsOn:string;endsOn:string;terms:string};
export function ServiceContractPrint({contract,onClose}:{contract:Copy;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=dialog.current;node?.showModal();return ()=>node?.close()},[]);
 return createPortal(<dialog className="service-contract-print" ref={dialog} onCancel={onClose} dir="rtl" aria-label="نسخه چاپی قرارداد نمایندگی">
  <nav className="tools"><button className="btn primary" onClick={()=>window.print()}>چاپ قرارداد</button><button className="btn" onClick={onClose}>بازگشت</button></nav>
  <header><h2>قرارداد نمایندگی خدمات پس از فروش خانگی</h2><p>شماره قرارداد <bdi>{contract.number}</bdi></p></header>
  <p>شرکت نفس‌یار طب · نمایندگی {contract.agentName}</p>
  <p>مدت قرارداد از {formatDate(contract.startsOn)} تا {formatDate(contract.endsOn)}</p>
  <div className="service-contract-terms">{contract.terms}</div>
  <footer><span>تاریخ، مهر و امضای نماینده</span><span>تاریخ، مهر و امضای شرکت</span></footer>
 </dialog>,document.body);
}
