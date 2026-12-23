export const workbookHash='b25c4a32fe2dfac2b4593b8870639d164525d232f9df61158b02c5bffe1a68bb';
export const manifest='c48894f92523eb944fe5487d60977d1da9b5d1c771848670bcad7c1e9500beb7';
export type Material={id:string;code:string;name:string;unit:string;account:string;revision:number;archived:number};
export type Evidence={account:string;title:string;vendor:string;supplier:string;date:string;refs:string;negative:boolean};
export type Decision={key:string;token:string;action:'approve'|'reject'|'undo';kind:'code'|'description'|'supplier';material:Material;source:Evidence;at:string;by:string;revision:number;changed:boolean};
export type Proof={i:number;row:string[];blocks:string[]};
export type Proposal={key:string;material:Material;group:number;choices:string[];supplier?:Evidence};
export const normalize=(s:string)=>s.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16)).replace(/[\s‌‍ـ]+/g,'').toLowerCase();
export const digest=async(value:ArrayBuffer|string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):value)),n=>n.toString(16).padStart(2,'0')).join('');
export const evidenceHash=(e:Evidence)=>digest(JSON.stringify([e.account,e.title,e.vendor,e.supplier,e.date,e.refs,e.negative]));
export const evidenceId=(e:Evidence)=>e.account+(e.vendor?'/'+e.vendor:'');
export const decisionKey=(id:string,e?:Evidence)=>encodeURIComponent(id)+(e?.vendor?'/'+evidenceId(e):'');
const width=64;
export async function verifySource(e:Evidence,p:Proof){
 if(!p||!Number.isInteger(p.i)||p.i<0||p.i>=4096||![p.row,p.blocks].every(a=>Array.isArray(a)&&a.length<=width&&a.every(s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s))))return false;
 return p.row[p.i%width]===await evidenceHash(e)&&p.blocks[Math.floor(p.i/width)]===await digest(p.row.join(''))&&await digest(p.blocks.join(''))===manifest;
}
// Commit to the reviewed workbook without bundling the file, its prices or a customer catalog.
// A single decision discloses only its own source and two short lists of SHA-256 digests.
export async function evidenceIndex(sources:Evidence[]){
 const ids=new Map(sources.map((e,i)=>[evidenceId(e),i]));
 const hashes=await Promise.all(sources.map(evidenceHash));
 const block=(i:number)=>hashes.slice(i*width,(i+1)*width);
 const blocks=await Promise.all(Array.from({length:Math.ceil(hashes.length/width)},(_,i)=>digest(block(i).join(''))));
 return {root:await digest(blocks.join('')),proof(e:Evidence):Proof{
  const i=ids.get(evidenceId(e));if(i===undefined)throw Error('ردیف خرید پیدا نشد.');
  return {i,row:block(Math.floor(i/width)),blocks};
 }};
}
