'use client';
export function RepresentativePartyFields({value,onChange,disabled=false,optional=false}:{value:{nationalId?:string;partyType?:string;partyNumber?:string};onChange:(type:string,number:string)=>void;disabled?:boolean;optional?:boolean}){
 const type=value.partyType||'';
 return <><label className="field">نوع شخصیت نمایندگی<select required={!optional} disabled={disabled} value={type} onChange={e=>onChange(e.target.value,'')}><option value="">انتخاب کنید</option><option value="person">شخص حقیقی</option><option value="company">شرکت حقوقی</option></select></label>
 {type&&<label className="field">{type==='company'?'شناسه ملی شرکت':'کد ملی صاحب نمایندگی'}<input dir="ltr" inputMode="numeric" disabled={disabled} required={!optional} maxLength={type==='company'?11:10} value={value.partyNumber||''} onChange={e=>onChange(type,e.target.value)}/></label>}{type==='person'&&!disabled&&value.nationalId&&value.nationalId!==value.partyNumber&&<button className="btn" type="button" onClick={()=>onChange(type,value.nationalId||'')}>صاحب نمایندگی همان مسئول ورود است</button>}</>;
}
