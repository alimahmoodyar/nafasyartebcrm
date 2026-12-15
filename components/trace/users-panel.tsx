"use client";
import {SalesProfilePreview} from './sales-profile-preview';
import {RoleAssignmentWorkspace} from './role-assignment-workspace';
import {RefreshButton} from './refresh-button';
import {NumberInput} from '@/components/trace/number-input';
import {WarehouseResponsibilityPicker} from './warehouse-responsibility-picker';
import {JobRolePicker} from "./job-role-picker";
import {ManualPermissionsPicker} from "./manual-permissions-picker";
import {IconActions} from "./program-workspace";
import {useEffect, useState} from "react";
import {Eye, EyeOff, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, RotateCcw, Link2} from "lucide-react";
import {AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction} from "@/components/ui/alert-dialog";
import {notifyAccountChange} from "@/lib/account-change";
import {Dialog, DialogContent, DialogTitle, DialogDescription} from "@/components/ui/dialog";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {jobRoles, validatePermissions, toManualPermissions, type Member, type Permissions, type Session} from "@/lib/permissions";

type DeletedMember={id:string;name:string;unit:string;revision:number;deletedAt:string;status:'deleted';testCleaned?:boolean;localAccount:boolean;username:string;email:string;permissions:Permissions};

export function UsersPanel({owner}: {owner: Session}) {
  const [personnelCandidates,setPersonnelCandidates]=useState<any[]>([]),[personnelId,setPersonnelId]=useState('');
  const [members, setMembers] = useState<Member[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [open, setOpen] = useState(false), [editing, setEditing] = useState<Member | null>(null), [busy, setBusy] = useState(false), [formError, setFormError] = useState("");
  const [email, setEmail] = useState(""), [name, setName] = useState(""), [status, setStatus] = useState("active");
  const [mobile,setMobile]=useState(""),[contactEmail,setContactEmail]=useState(""),[formConflict,setFormConflict]=useState(false);
  const [permissions, setPermissions] = useState<Permissions>({read:[],write:[],eventStages:[],roleAssignment:{roles:[]}});
  const [username,setUsername]=useState(""),[password,setPassword]=useState("");
  const [roleMode,setRoleMode]=useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [resetTarget,setResetTarget]=useState<Member|null>(null),[resetError,setResetError]=useState(''),[resetting,setResetting]=useState(false);
  async function resetPassword(e:React.FormEvent){
    e.preventDefault();
    if(!resetTarget||resetting)return;
    setResetting(true);setResetError('');
    try{
      const response=await fetch('/api/users',{method:'PATCH',headers:{'Content-Type':'application/json','x-assistant-account':owner.userId},body:JSON.stringify({mode:'reset_password',id:resetTarget.id,revision:resetTarget.revision,contactRevision:resetTarget.contactRevision??0,confirmed:true})});
      const data=await response.json() as {error?:string};
      if(!response.ok)throw Error(data.error||'بازنشانی رمز انجام نشد.');
      setMessage('اطلاعات ورود اولیهٔ '+resetTarget.name+' بازیابی شد. در ورود بعدی باید رمز تازه انتخاب کند.');
      setResetTarget(null);await load();
    }catch(e){setResetError((e as Error).message)}finally{setResetting(false)}
  }
  const [deleteTarget,setDeleteTarget]=useState<Member|DeletedMember|null>(null),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState("");
  const [cleanupTest,setCleanupTest]=useState(false);
  const [historyBlock,setHistoryBlock]=useState(false);
  const [deletedMembers,setDeletedMembers]=useState<DeletedMember[]>([]),[showDeleted,setShowDeleted]=useState(false);
  const [restoreTarget,setRestoreTarget]=useState<DeletedMember|null>(null),[restoreLogin,setRestoreLogin]=useState(''),[restorePassword,setRestorePassword]=useState(''),[restoreEmail,setRestoreEmail]=useState(''),[restoring,setRestoring]=useState(false),[restoreError,setRestoreError]=useState(''),[restoreConflict,setRestoreConflict]=useState(false);
  const [linkTarget,setLinkTarget]=useState<Member|null>(null),[linkProfile,setLinkProfile]=useState(''),[linkReason,setLinkReason]=useState(''),[linkConfirmed,setLinkConfirmed]=useState(false),[linkRequestId,setLinkRequestId]=useState(''),[linking,setLinking]=useState(false),[linkError,setLinkError]=useState(''),[linkConflict,setLinkConflict]=useState(false);
  const [message, setMessage] = useState("");
  const [memberSearch,setMemberSearch]=useState("");
  const [physicalWarehouses,setPhysicalWarehouses]=useState<{id:string;name:string;active:boolean}[]>([]);
  const [salesAgents,setSalesAgents]=useState<any[]>([]);
  const [serviceAgents,setServiceAgents]=useState<any[]>([]);
  const searchText=memberSearch.trim().toLocaleLowerCase();
  const filteredMembers=members.filter(member=>{
    if(!searchText)return true;
    const p=member.permissions,assigned=p.roleAssignment?.roles||[];
    const assignedRoles=jobRoles.filter(role=>assigned.includes(role.id));
    const inferredRoles=p.roleAssignment?[]:jobRoles.filter(role=>{
      const grants=Object.entries(role.grants).filter(([key,value])=>key!=='read'&&key!=='write'&&key!=='eventStages'&&Array.isArray(value)&&(value as unknown[]).length>0);
      return grants.length>0&&grants.every(([key,value])=>(value as unknown[]).every(item=>Array.isArray((p as any)[key])&&(p as any)[key].includes(item)));
    });
    const roleTerms=[...assignedRoles,...inferredRoles].flatMap(role=>[role.label,role.id,role.group]);
    const permissionTerms=Object.entries(p).flatMap(([key,value])=>Array.isArray(value)?[key,...value.map(String)]:[]);
    return [member.name,member.username,member.email,member.contactEmail,member.unit,...roleTerms,...permissionTerms]
      .filter(Boolean).join(' ').toLocaleLowerCase().includes(searchText);
  });
  async function load() {
    setLoading(true); setError("");
    try {const response = await fetch("/api/users"); const result = await response.json() as {deletedMembers?:DeletedMember[];personnelCandidates?:any[];members: Member[]; error?: string;accountId?:string;warehouses?:{id:string;name:string;active:boolean}[]}; if(result.accountId&&result.accountId!==owner.userId)throw new Error("حساب ورود تغییر کرده است؛ صفحه را تازه کنید."); if (!response.ok) throw new Error(result.error); setDeletedMembers(result.deletedMembers||[]);setPersonnelCandidates(result.personnelCandidates||[]);setMembers(result.members);setPhysicalWarehouses(result.warehouses||[]);}
    catch (err) {setError(err instanceof Error ? err.message : "دریافت کاربران انجام نشد.");} finally {setLoading(false);}
  }
  useEffect(() => {void load();void fetch('/api/sales').then(r=>r.json()).then((d:any)=>setSalesAgents(d.agents||[])).catch(()=>{});void Promise.all(['home','hospital'].map(async domain=>{const r=await fetch('/api/after-sales?domain='+domain);if(!r.ok)return [];return ((await r.json()) as any).agents||[]})).then(r=>setServiceAgents(r.flat())).catch(()=>{});}, []);
  function start(member?: Member) {setPersonnelId('');setEditing(member || null);setUsername(member?.username||"");setPassword("");setShowPassword(false); setEmail(member?.email || ""); setName(member?.name || ""); setStatus(member?.status || "active");setMobile(member?.mobile||"");setContactEmail(member?.contactEmail||"");setFormConflict(false); setPermissions(member?.permissions || {read:[],write:[],eventStages:[],roleAssignment:{roles:[]}}); setRoleMode(!member||!!member.permissions.roleAssignment); setFormError(""); setOpen(true);}
  async function reloadEditing(){if(!editing||busy)return;setBusy(true);setFormError("");try{const response=await fetch('/api/users',{cache:'no-store',headers:{'x-assistant-account':owner.userId}}),result=await response.json() as {deletedMembers?:DeletedMember[];personnelCandidates?:any[];members:Member[];error?:string;accountId?:string;warehouses?:{id:string;name:string;active:boolean}[]};if(result.accountId&&result.accountId!==owner.userId)throw Error('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.');if(!response.ok)throw Error(result.error||'دریافت آخرین اطلاعات حساب انجام نشد.');const member=result.members.find(m=>m.id===editing.id);if(!member)throw Error('این حساب دیگر در فهرست حساب‌ها موجود نیست.');setDeletedMembers(result.deletedMembers||[]);setPersonnelCandidates(result.personnelCandidates||[]);setMembers(result.members);setPhysicalWarehouses(result.warehouses||[]);start(member);}catch(err){setFormError(err instanceof Error?err.message:'دریافت آخرین اطلاعات حساب انجام نشد.');}finally{setBusy(false);}}
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy||formConflict) return; setBusy(true); setFormError("");
    try {
      const effectivePermissions=editing?undefined:validatePermissions(permissions);
      const response = await fetch("/api/users", {method: editing ? "PATCH" : "POST", headers: {"Content-Type": "application/json","x-assistant-account":owner.userId}, body: JSON.stringify({personnelId:editing?undefined:personnelId||undefined,id: editing?.id, revision: editing?.revision,contactRevision:editing?editing.contactRevision??0:undefined,mobile,contactEmail, email, name, unit: editing?.unit || "کارکنان", status, permissions:effectivePermissions,username,password})});
      const result = await response.json() as {member: Member; error?: string;reauthenticate?:boolean};
      if (!response.ok) {if(response.status===409)setFormConflict(true);throw new Error(result.error);}
      setMembers(previous => [result.member, ...previous.filter(m => m.id !== result.member.id)]); setOpen(false);setPassword("");setShowPassword(false); setMessage("اطلاعات حساب ذخیره شد.");if(result.reauthenticate){notifyAccountChange();window.location.reload();}
    } catch (err) {setFormError(err instanceof Error ? err.message : "ذخیره حساب انجام نشد.");} finally {setBusy(false);}
  }
  const salesRepCleanup=!!deleteTarget?.permissions.salesAgentId&&!deleteTarget.permissions.serviceAgentId;
  async function deleteAccount(keepHistory=false) {
    if(!deleteTarget||deleting)return;
    setDeleting(true);setDeleteError("");setHistoryBlock(false);
    try {
      const response=await fetch('/api/users',{method:'DELETE',headers:{'Content-Type':'application/json','x-assistant-account':owner.userId},body:JSON.stringify({id:deleteTarget.id,revision:deleteTarget.revision,accountName:deleteTarget.name,confirmed:true,...(cleanupTest?{mode:salesRepCleanup?'cleanup_test_sales_rep':keepHistory?'archive_test_staff':'cleanup_test_staff'}:{})})});
      const result=await response.json() as {error?:string;code?:string};
      if(!response.ok){setHistoryBlock(result.code==='TEST_STAFF_HISTORY');if(result.code==='STALE_ACCOUNT'&&editing?.id===deleteTarget.id)setFormConflict(true);throw new Error(result.error||'حذف حساب انجام نشد.');}
      setMembers(previous=>previous.filter(m=>m.id!==deleteTarget.id));if(editing?.id===deleteTarget.id){setOpen(false);setEditing(null);setPassword('');setShowPassword(false);setFormError('');setFormConflict(false);}setDeleteTarget(null);void load();setMessage(cleanupTest&&salesRepCleanup?'حساب و پروندهٔ آزمایشی فروش بایگانی شدند.':cleanupTest?'حساب آزمایشی بایگانی و پروندهٔ وابسته از فهرست اداری برداشته شد.':'حساب حذف و دسترسی ورود آن قطع شد؛ سوابق فعالیت حفظ شدند.');
    }catch(err){setDeleteError(err instanceof Error?err.message:'حذف حساب انجام نشد.');}finally{setDeleting(false);}
  }
  function startRestore(member:DeletedMember){setRestoreTarget(member);setRestoreLogin(member.username);setRestoreEmail(member.email);setRestorePassword('');setRestoreError('');setRestoreConflict(false);}
  async function restoreAccount(event:React.FormEvent){
    event.preventDefault();if(!restoreTarget||restoring||restoreConflict)return;setRestoring(true);setRestoreError('');
    try{
      const response=await fetch('/api/users',{method:'PATCH',headers:{'Content-Type':'application/json','x-assistant-account':owner.userId},body:JSON.stringify({mode:'restore',id:restoreTarget.id,revision:restoreTarget.revision,accountName:restoreTarget.name,confirmed:true,...(restoreTarget.localAccount?{username:restoreLogin,password:restorePassword}:{email:restoreEmail})})});
      const result=await response.json() as {member:Member;error?:string;code?:string};
      if(!response.ok){if(result.code==='STALE_ACCOUNT')setRestoreConflict(true);throw Error(result.error||'بازیابی حساب انجام نشد.');}
      setMembers(previous=>[result.member,...previous.filter(m=>m.id!==result.member.id)]);setDeletedMembers(previous=>previous.filter(m=>m.id!==result.member.id));setRestoreTarget(null);setRestorePassword('');setShowDeleted(false);setMessage('حساب بازیابی و فعال شد؛ پرونده و سوابق قبلی به همان حساب متصل‌اند.');
    }catch(err){setRestoreError(err instanceof Error?err.message:'بازیابی حساب انجام نشد.');}finally{setRestoring(false);}
  }
  function startPersonnelLink(member:Member){setLinkTarget(member);setLinkProfile('');setLinkReason('');setLinkConfirmed(false);setLinkRequestId(crypto.randomUUID());setLinkError('');setLinkConflict(false);}
  async function linkPersonnel(event:React.FormEvent){
    event.preventDefault();if(!linkTarget||linking||linkConflict||!linkConfirmed)return;const person=personnelCandidates.find(p=>p.id===linkProfile&&p.ready);if(!person){setLinkError('پرونده تأییدشده و بدون حساب را انتخاب کنید.');return;}setLinking(true);setLinkError('');
    try{
      const response=await fetch('/api/users',{method:'PATCH',headers:{'Content-Type':'application/json','x-assistant-account':owner.userId},body:JSON.stringify({mode:'link_personnel',requestId:linkRequestId,id:linkTarget.id,revision:linkTarget.revision,accountName:linkTarget.name,personnelId:person.id,personnelRevision:person.revision,personnelName:person.name,contactRevision:linkTarget.contactRevision??0,reason:linkReason,confirmed:true})});
      const result=await response.json() as {error?:string};if(!response.ok){if(response.status===409)setLinkConflict(true);throw Error(result.error||'اتصال پرونده انجام نشد.');}
      setLinkTarget(null);setOpen(false);setEditing(null);setPassword('');setShowPassword(false);await load();setMessage('پرونده پرسنلی به همان حساب قبلی متصل شد؛ نام کاربری، دسترسی‌ها و سوابق حفظ شدند.');
    }catch(err){setLinkError(err instanceof Error?err.message:'اتصال پرونده انجام نشد.');}finally{setLinking(false);}
  }
  let requiresPerson=!editing;try{const p=validatePermissions(permissions);requiresPerson=!editing&&!p.salesAgentId&&!p.serviceAgentId&&!p.hospitalCenterId}catch{}
  return <section><RoleAssignmentWorkspace owner={owner} onSaved={()=>void load()}/><SalesProfilePreview key={owner.userId} ownerId={owner.userId}/><details className="role-login-management"><summary>مدیریت ورود و حساب‌ها</summary>
    <div className="notice"><div><strong>مدیریت حساب‌ها · نام کاربری و رمز عبور</strong><p>این بخش برای مدیریت نام کاربری، رمز و وضعیت ورود است. تخصیص مسئولیت‌ها در فرم مستقل «افراد و نقش‌ها» انجام می‌شود. تغییر نام کاربری یا رمز، ورود دوباره می‌خواهد. حذف حساب، دسترسی را قطع می‌کند و سوابق فعالیت را نگه می‌دارد.</p></div></div>
    <div className="panel" style={{marginTop: 18}}><div className="panelhead"><div><h2>حساب‌ها و ورود</h2><p className="subtle">حساب قبلی را مدیریت یا به پرونده پرسنلی متصل کنید.</p></div><IconActions scope="users-panel-actions-d78178440c"><RefreshButton retry={!!error} className="btn" onRefresh={load} disabled={loading} /><button data-pair-open="users-panel:22e7f587948b" className="btn primary" onClick={() => start()}><Plus size={17}/>تعریف حساب</button></IconActions></div>
      <div className="owner-account"><ShieldCheck size={22}/><div><strong>{owner.name} · مدیر اصلی</strong><p className="subtle" dir="ltr">{owner.email}</p></div><span className="badge good">دسترسی کامل · محافظت‌شده</span></div>
      {error && <p className="notice error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
      <div className="search" style={{margin:"18px 0"}}><Search size={18} aria-hidden="true"/><input type="search" aria-label="جست‌وجوی اشخاص بر اساس نام یا نقش" placeholder="جست‌وجو بر اساس نام، نام کاربری یا نقش" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/></div>
      <div className="tools" aria-label="فهرست حساب‌ها" style={{marginBottom:16}}><button type="button" className={'btn '+(!showDeleted?'primary':'')} aria-pressed={!showDeleted} onClick={()=>setShowDeleted(false)}>حساب‌های جاری</button><button type="button" className={'btn '+(showDeleted?'primary':'')} aria-pressed={showDeleted} onClick={()=>setShowDeleted(true)}><RotateCcw size={17}/>حساب‌های حذف‌شده ({deletedMembers.length.toLocaleString('fa-IR')})</button></div>
      {showDeleted&&!loading&&<><p className="subtle">حساب قبلی را بازیابی کنید تا پرونده و سوابقش حفظ شوند. برای حساب دارای نام کاربری، رمز جدید لازم است.</p>{deletedMembers.filter(m=>!searchText||[m.name,m.username,m.email,m.unit].join(' ').toLocaleLowerCase().includes(searchText)).length?<Table><TableHeader><TableRow>{['نام و شناسه ورود قبلی','واحد','وضعیت',''].map((h,i)=><TableHead className="tablehead" key={i}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{deletedMembers.filter(m=>!searchText||[m.name,m.username,m.email,m.unit].join(' ').toLocaleLowerCase().includes(searchText)).map(m=><TableRow key={m.id}><TableCell className="tablecell"><strong>{m.name}</strong><p className="subtle" dir="auto">{m.username||m.email||'شناسه ورود قبلی در دسترس نیست'}</p></TableCell><TableCell className="tablecell">{m.unit}</TableCell><TableCell className="tablecell"><span className="badge bad">حذف‌شده</span></TableCell><TableCell className="tablecell">{m.testCleaned?<span>آزمایشی بایگانی شد</span>:<div className="tools"><button type="button" className="btn" onClick={()=>startRestore(m)} aria-label={'بازیابی حساب '+m.name}><RotateCcw size={17}/>بازیابی حساب</button><button type="button" className="btn" onClick={()=>{setDeleteError('');setCleanupTest(true);setDeleteTarget(m);}}>پاک‌سازی حساب آزمایشی</button></div>}</TableCell></TableRow>)}</TableBody></Table>:<div className="empty">حساب حذف‌شده‌ای با این مشخصات پیدا نشد.</div>}</>}
      {!showDeleted&&(loading ? <div className="empty">در حال دریافت کاربران…</div> : members.length ? filteredMembers.length ? <><p className="subtle" aria-live="polite">نمایش {filteredMembers.length.toLocaleString('fa-IR')} از {members.length.toLocaleString('fa-IR')} حساب</p><Table><TableHeader><TableRow>{["نام و شناسه ورود", "واحد", "دسترسی", "وضعیت", ""].map((h, i) => <TableHead className="tablehead" key={i}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{filteredMembers.map(member => <TableRow key={member.id}><TableCell className="tablecell"><strong>{member.name}</strong><p className="subtle" dir="ltr">{member.username||member.email}</p></TableCell><TableCell className="tablecell">{member.unit}</TableCell><TableCell className="tablecell">{member.permissions.roleAssignment?<><strong>{member.permissions.roleAssignment.roles.map(id=>jobRoles.find(r=>r.id===id)?.label||id).join("، ")}</strong><p className="subtle">دسترسی خودکار بر اساس مسئولیت‌ها</p>{member.permissions.warehouseResponsibilities?.map(r=><p className="subtle" key={r.warehouseId+r.role}>{r.role==='qc'?'کنترل کیفیت':'مسئول انبار'} · {physicalWarehouses.find(w=>w.id===r.warehouseId)?.name||'انبار حذف‌شده'}</p>)}</>:<><span>دسترسی اختصاصی / قبلی</span><p className="subtle">بررسی در فرم تخصیص نقش</p></>}</TableCell><TableCell className="tablecell"><span className={"badge " + (member.status === "active" ? "good" : "bad")}>{member.status === "active" ? "فعال" : "غیرفعال"}</span><p className="subtle">{member.username?"ورود با نام کاربری":member.userId ? "هویت ورود متصل است" : "در انتظار اولین ورود"}</p></TableCell><TableCell className="tablecell"><IconActions scope="users-panel-actions-7facb254a5"><button data-pair-open="users-panel:b1d7ebbe3679" type="button" className="btn" onClick={() => start(member)} aria-label={"ویرایش حساب " + member.name}><Pencil size={16}/>مدیریت ورود</button>{member.status==='active'&&member.username&&member.canDelete!==false&&<button type="button" className="btn" onClick={()=>{setResetError('');setResetTarget(member)}}>بازنشانی رمز</button>}<button data-pair-open="users-panel:b2103cd5a107"  type="button" className="btn account-delete-btn" disabled={member.canDelete===false} title={member.canDelete===false?"حساب مدیر اصلی یا حساب جاری قابل حذف نیست":"حذف حساب"} onClick={() => {setDeleteError("");setCleanupTest(false);setDeleteTarget(member);}} aria-label={"حذف حساب " + member.name}><Trash2 size={16}/>حذف</button></IconActions></TableCell></TableRow>)}</TableBody></Table></>:<div className="empty">شخصی با این نام یا نقش پیدا نشد.</div> : <div className="empty">هنوز حسابی برای کارکنان تعریف نشده است.</div>)}
    </div>
    </details><Dialog open={open&&!deleteTarget&&!linkTarget} onOpenChange={v => {if (!busy) {setOpen(v);if (!v) {setPassword("");setShowPassword(false);}}}}><DialogContent className="modal sm:max-w-2xl"><DialogTitle style={{paddingRight: 24}}>{editing ? "ویرایش حساب" : "تعریف حساب کارکنان"}</DialogTitle><DialogDescription>اطلاعات ورود و تماس را مدیریت کنید. برای تغییر نقش‌ها از فرم مستقل تخصیص نقش استفاده کنید.</DialogDescription><form onSubmit={save}><div className="formgrid">
      {requiresPerson&&<label className="field wide">پرونده پرسنلی تکمیل‌شده *<select required value={personnelId} onChange={e=>{const p=personnelCandidates.find(p=>p.id===e.target.value);setPersonnelId(p?.id||'');setName(p?.name||'');setMobile(p?.mobile||'')}}><option value="">انتخاب شخص از پرونده‌های اداری</option>{personnelCandidates.filter(p=>p.ready).map(p=><option key={p.id} value={p.id}>{p.name} · {p.code} · {p.unit}</option>)}</select><small>اول مسئول اداری شخص و مدارک را ثبت می‌کند؛ سپس اینجا حساب و دسترسی تعیین می‌شود.</small></label>}<label className="field">نام و نام خانوادگی<NumberInput readOnly={requiresPerson} fieldKey={"name"} required maxLength={100} value={name} onChange={e => setName(e.target.value)}/></label>
      {(!editing||editing.username)?<><label className="field">نام کاربری دلخواه<NumberInput fieldKey={"username"} autoComplete="off" required dir="auto" maxLength={100} value={username} onChange={e=>setUsername(e.target.value)}/></label>
        <div className="field">
          <label htmlFor="user-account-password">{editing?"رمز جدید (خالی بماند = بدون تغییر)":"رمز عبور"}</label>
          <div className="account-password-input">
            <NumberInput fieldKey={"password"} id="user-account-password" type={showPassword ? "text" : "password"} dir="ltr" autoComplete="new-password" spellCheck={false} autoCapitalize="none" required={!editing} minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/>
            <button data-pair-open="users-panel:3e67e0d4bd60" type="button" className="account-password-toggle" disabled={busy} onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"} title={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"} aria-controls="user-account-password" aria-pressed={showPassword}>
              {showPassword ? <EyeOff size={20} aria-hidden="true"/> : <Eye size={20} aria-hidden="true"/>}
            </button>
          </div>
        </div>
      </>:<label className="field">ایمیل ورود قبلی<NumberInput fieldKey={"email"} disabled value={email} dir="ltr"/></label>}
      <label className="field">وضعیت حساب<Select dir="rtl" value={status} onValueChange={setStatus}><SelectTrigger className="full"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="active">فعال</SelectItem><SelectItem value="disabled" disabled={editing?.canDelete===false}>غیرفعال</SelectItem></SelectContent></Select></label>
      <label className="field">شماره موبایل (اختیاری)<input readOnly={requiresPerson} type="tel" dir="ltr" autoComplete="tel" maxLength={24} value={mobile} onChange={e=>setMobile(e.target.value)}/></label>
      <label className="field">ایمیل تماس (اختیاری)<input type="email" dir="ltr" autoComplete="email" maxLength={254} value={contactEmail} onChange={e=>setContactEmail(e.target.value)}/></label>
    </div>
    {editing?.personnelLink&&<div className="notice" style={{marginTop:16}}><div><strong>پرونده پرسنلی</strong><p>{editing.personnelLink.profile?editing.personnelLink.profile.name+' · '+(editing.personnelLink.profile.code||'پرونده پایه تکمیل‌نشده'):'هنوز پرونده پرسنلی به این حساب متصل نیست.'}</p>{editing.personnelLink.canLink?<><p className="subtle">اگر برای همین شخص قبلاً در اداری پرونده ساخته‌اید، آن را به این حساب وصل کنید.</p><button type="button" className="btn" disabled={busy||formConflict} onClick={()=>startPersonnelLink(editing)}><Link2 size={17}/>اتصال به پرونده پرسنلی</button></>:<p className="subtle">{editing.personnelLink.reason}</p>}</div></div>}
    <p className="subtle">موبایل و ایمیل تماس اختیاری‌اند. برای کارکنان شرکت، این اطلاعات با پرونده پرسنلی مشترک است؛ تغییر ایمیل تماس، اطلاعات ورود را تغییر نمی‌دهد.</p>
    {!editing&&<details><summary>تنظیم دسترسی اولیه حساب جدید (پیشرفته)</summary><div className="tools" aria-label="روش انتخاب دسترسی" style={{marginTop:16,marginBottom:16}}>
      <button data-pair-open="users-panel:86166cf640f4" type="button" className={'btn '+(roleMode?'primary':'')} aria-pressed={roleMode} onClick={()=>{if(!roleMode){setPermissions({read:[],write:[],eventStages:[],roleAssignment:{roles:[],warehouseResponsibilities:permissions.warehouseResponsibilities||[]}});setRoleMode(true);setFormError("");}}}>انتخاب مسئولیت‌ها</button>
      <button type="button" className={'btn '+(!roleMode?'primary':'')} aria-pressed={!roleMode} onClick={()=>{if(roleMode){try{setPermissions(toManualPermissions(permissions));setRoleMode(false);setFormError("");}catch(err){setFormError(err instanceof Error?err.message:'ابتدا محدوده مسئولیت‌های انتخاب‌شده را کامل کنید.');}}}}>انتخاب دستی آیکون‌ها و دسترسی‌ها</button>
    </div>
    {roleMode?<JobRolePicker permissions={permissions} onChange={setPermissions} salesAgents={salesAgents} serviceAgents={serviceAgents}/>:<ManualPermissionsPicker permissions={permissions} onChange={setPermissions} salesAgents={salesAgents} serviceAgents={serviceAgents}/>}
    <WarehouseResponsibilityPicker permissions={permissions} onChange={setPermissions} warehouses={physicalWarehouses}/></details>}
    {formError && <p className="notice error" role="alert" style={{marginTop: 12}}>{formError}</p>}{formConflict&&editing&&<p role="alert">اطلاعات این حساب هم‌زمان تغییر کرده است. با دریافت آخرین اطلاعات، مقادیر واردشده در این فرم جایگزین می‌شوند.</p>}<div className="tools" style={{marginTop: 18}}><button className="btn primary" disabled={busy||formConflict}>{busy ? "در حال ذخیره…" : "ذخیره اطلاعات حساب"}</button>{formConflict&&editing&&<button data-pair-open="users-panel:ec5e40f0a9ba" type="button" className="btn" disabled={busy} onClick={()=>void reloadEditing()}>دریافت آخرین اطلاعات حساب</button>}{editing&&<button type="button" className="btn account-delete-btn" disabled={busy||deleting||formConflict||editing.canDelete===false} title={editing.canDelete===false?"حساب مدیر اصلی یا حساب جاری قابل حذف نیست":"حذف دسترسی ورود؛ سوابق کاری حفظ می‌شوند"} onClick={()=>{setDeleteError("");setCleanupTest(false);setDeleteTarget(editing);}}><Trash2 size={16}/>حذف حساب کاربری</button>}<button data-pair-open="users-panel:6d770b76a9d9" type="button" className="btn" disabled={busy} onClick={() => setOpen(false)}>انصراف</button></div></form></DialogContent></Dialog>
  <Dialog open={!!restoreTarget} onOpenChange={v=>{if(!v&&!restoring){setRestoreTarget(null);setRestorePassword('');}}}><DialogContent className="modal sm:max-w-xl" dir="rtl"><DialogTitle>بازیابی حساب «{restoreTarget?.name}»</DialogTitle><DialogDescription>همان حساب با دسترسی‌های قبلی فعال می‌شود؛ پرونده پرسنلی، اموال و سوابق کاری حفظ می‌شوند. پس از بازیابی، نقش‌ها را از فرم تخصیص نقش بررسی کنید.</DialogDescription><form onSubmit={restoreAccount}><div className="formgrid">
    {restoreTarget?.localAccount?<><label className="field wide">نام کاربری *<input autoComplete="off" required maxLength={100} dir="auto" value={restoreLogin} onChange={e=>setRestoreLogin(e.target.value)}/><small>اگر نام قبلی به حساب دیگری داده شده، نام آزاد دیگری انتخاب کنید.</small></label><label className="field wide">رمز عبور جدید *<input type="password" dir="ltr" autoComplete="new-password" required minLength={10} maxLength={128} value={restorePassword} onChange={e=>setRestorePassword(e.target.value)}/><small>رمز قبلی و کلیدهای ورود قبلی فعال نمی‌شوند؛ رمز جدید بین ۱۰ تا ۱۲۸ نویسه باشد.</small></label></>:<label className="field wide">ایمیل ورود *<input type="email" dir="ltr" required readOnly={!!restoreTarget?.email} maxLength={254} value={restoreEmail} onChange={e=>setRestoreEmail(e.target.value)}/></label>}
    <div className="field wide"><span>دسترسی‌های قبلی</span><p className="subtle">{restoreTarget?.permissions.roleAssignment?.roles.map(id=>jobRoles.find(r=>r.id===id)?.label||id).join('، ')||'دسترسی اختصاصی / قبلی؛ بررسی در فرم تخصیص نقش'}</p></div>
    </div>{restoreError&&<p className="notice error" role="alert">{restoreError}</p>}<div className="tools" style={{marginTop:18}}><button className="btn primary" disabled={restoring||restoreConflict}>{restoring?'در حال بازیابی…':'بازیابی و فعال‌کردن حساب'}</button>{restoreConflict&&<button type="button" className="btn" disabled={restoring} onClick={()=>{setRestoreTarget(null);setRestorePassword('');void load();}}>بستن و تازه‌سازی فهرست</button>}<button type="button" className="btn" disabled={restoring} onClick={()=>{setRestoreTarget(null);setRestorePassword('');}}>انصراف</button></div></form></DialogContent></Dialog>
  <Dialog open={!!linkTarget} onOpenChange={v=>{if(!v&&!linking)setLinkTarget(null);}}><DialogContent className="modal sm:max-w-xl" dir="rtl"><DialogTitle>اتصال حساب قبلی به پرونده پرسنلی</DialogTitle><DialogDescription>نام کاربری، رمز، مسئولیت‌ها و سوابق حساب حفظ می‌شوند. نام نمایشی و موبایل از پرونده تأییدشده می‌آیند؛ مدارک و قراردادها به همان پرونده متصل می‌مانند.</DialogDescription><form onSubmit={linkPersonnel}><div className="formgrid"><div className="field wide"><strong>حساب انتخاب‌شده: {linkTarget?.name}</strong><p className="subtle" dir="auto">{linkTarget?.username||linkTarget?.email}</p></div><label className="field wide">پرونده پرسنلی تأییدشده *<select required value={linkProfile} onChange={e=>{setLinkProfile(e.target.value);setLinkConfirmed(false);}}><option value="">انتخاب پرونده همین شخص</option>{personnelCandidates.filter(p=>p.ready).map(p=><option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select><small>فقط پرونده‌های تأییدشده‌ای که به حساب دیگری متصل نیستند نمایش داده می‌شوند.</small></label>{!personnelCandidates.some(p=>p.ready)&&<p className="notice">پرونده تأییدشده بدون حساب وجود ندارد؛ ابتدا در اداری پرونده را تکمیل کنید.</p>}{linkProfile&&<div className="notice wide"><p>پس از اتصال: {personnelCandidates.find(p=>p.id===linkProfile)?.name} · موبایل {personnelCandidates.find(p=>p.id===linkProfile)?.mobile||'ثبت نشده'}</p>{linkTarget?.personnelLink?.profile&&<p>پرونده پایه خالی قبلی در سابقه اتصال بایگانی می‌شود؛ پرونده انتخاب‌شده حفظ می‌شود.</p>}</div>}<label className="field wide">دلیل و مبنای تطبیق هویت *<textarea required maxLength={4000} value={linkReason} onChange={e=>setLinkReason(e.target.value)} placeholder="مثلاً تطبیق مشخصات هویتی شخص با حساب قبلی"/></label><label className="field wide"><span><input type="checkbox" required checked={linkConfirmed} onChange={e=>setLinkConfirmed(e.target.checked)}/> تأیید می‌کنم حساب و پرونده انتخاب‌شده متعلق به یک نفر هستند.</span></label></div>{linkError&&<p className="notice error" role="alert">{linkError}</p>}<div className="tools" style={{marginTop:18}}><button className="btn primary" disabled={linking||linkConflict||!linkConfirmed||!linkProfile}>{linking?'در حال اتصال…':'تأیید اتصال به همین حساب'}</button>{linkConflict&&<button type="button" className="btn" disabled={linking} onClick={()=>{setLinkTarget(null);setOpen(false);void load();}}>بستن و تازه‌سازی فهرست</button>}<button type="button" className="btn" disabled={linking} onClick={()=>setLinkTarget(null)}>انصراف</button></div></form></DialogContent></Dialog>
  <Dialog open={!!resetTarget} onOpenChange={open=>{if(!open&&!resetting)setResetTarget(null)}}>
   <DialogContent dir="rtl">
    <DialogTitle>بازنشانی رمز {resetTarget?.name}</DialogTitle>
    <DialogDescription>نام کاربری به کد ملی و رمز موقت به شمارهٔ موبایل پروندهٔ پرسنلی برمی‌گردد. {resetTarget?.mobile&&<>چهار رقم آخر شماره را بررسی کنید: <bdi>{resetTarget.mobile.slice(-4)}</bdi>. </>}نشست‌های قبلی بسته می‌شوند و کاربر در ورود بعدی باید رمز تازه انتخاب کند.</DialogDescription>
    <form onSubmit={resetPassword}>
     {resetError&&<p role="alert" className="notice error">{resetError}</p>}
     <div className="tools"><button className="btn primary" disabled={resetting}>{resetting?'در حال بازنشانی…':'تأیید بازنشانی'}</button>
      <button type="button" className="btn" disabled={resetting} onClick={()=>setResetTarget(null)}>انصراف</button></div>
    </form>
   </DialogContent>
  </Dialog>
  <AlertDialog open={!!deleteTarget} onOpenChange={v=>{if(!v&&!deleting)setDeleteTarget(null);}}>
      <AlertDialogContent dir="rtl"><AlertDialogTitle>حذف حساب «{deleteTarget?.name}»؟</AlertDialogTitle>
        <AlertDialogDescription>{cleanupTest&&salesRepCleanup?'حساب، پروندهٔ نماینده و سوابق فروش وابسته بایگانی می‌شوند و کارهای باز مربوط به آن‌ها لغو می‌شوند.':cleanupTest?'حساب آزمایشی و پروندهٔ متصل بایگانی می‌شوند و پرونده از فهرست اداری برداشته می‌شود.':'ورود این کاربر قطع و حساب از فهرست حذف می‌شود. پرونده پرسنلی و سوابق کاری حفظ می‌شوند.'}</AlertDialogDescription>
        <p dir="ltr" className="subtle">{deleteTarget?.username||deleteTarget?.email}</p>
        {deleteTarget?.status!=='deleted'&&<label className="tools"><input type="checkbox" checked={cleanupTest} disabled={deleting} onChange={e=>{setCleanupTest(e.target.checked);setDeleteError('');}}/>{salesRepCleanup?'تأیید می‌کنم این نماینده و سوابق فروش وابسته به آن آزمایشی هستند. همه را بایگانی کن.':'این حساب آزمایشی است. پروندهٔ متصل را هم از فهرست اداری بردار.'}</label>}
        {cleanupTest&&salesRepCleanup&&<p className="notice">پس از پاک‌سازی، کارشناس فروش می‌تواند نماینده را دوباره ثبت کند.</p>}
        {cleanupTest&&!salesRepCleanup&&!(deleteError&&historyBlock)&&<p className="notice">برای حساب آزمایشی کارکنان، ابتدا سوابق متصل بررسی می‌شوند. اگر سابقه‌ای پیدا شود، می‌توانید بایگانی با حفظ سوابق را تأیید کنید.</p>}
        {deleteError&&<p className="notice error" role="alert">{deleteError}</p>}
        {deleteError&&historyBlock&&cleanupTest&&<p>با تأیید بایگانی، ورود این کاربر قطع می‌شود و نامش از فهرست جاری اداری کنار می‌رود. پرونده و سوابق متصل به آن برای پیگیری باقی می‌مانند.</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={deleting}>انصراف</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={deleting} onClick={e=>{e.preventDefault();void deleteAccount(!!deleteError&&historyBlock&&cleanupTest);}}>{deleting?'در حال ثبت…':deleteError&&historyBlock&&cleanupTest?'تأیید بایگانی با حفظ سوابق':cleanupTest?'تأیید پاک‌سازی آزمایشی':'تأیید حذف حساب'}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog></section>;
}
