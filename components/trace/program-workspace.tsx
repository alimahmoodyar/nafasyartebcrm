"use client";
import {Fragment,isValidElement,cloneElement,createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode,type ReactElement,type CSSProperties} from 'react';
import {ArrowRight,Boxes,ClipboardList,ClipboardPlus,History,FileText,Users,Settings2,ChartNoAxesCombined,Wallet,Truck,Wrench,Factory,CalendarDays,BookOpen,Mail,Inbox,ShieldCheck,type LucideIcon} from 'lucide-react';
import {PersonalHome} from './personal-home';
import {createPortal} from 'react-dom';
import {currentWorkspaceBack,type WorkspaceBackEntry} from '@/lib/workspace-back';

export const AdminReloadMenus=createContext<Record<string,string>|null>(null);
const AccountContext=createContext<string|null>(null);
const ActiveSectionContext=createContext('');
const TaskNavigationContext=createContext<(()=>void)|null>(null);
function publishWorkspaceBreadcrumb(accountId:string|null,section:string,segments:string[]){if(!accountId||!section)return;window.dispatchEvent(new CustomEvent('nafasyar-workspace-breadcrumb',{detail:{accountId,section,segments}}));}
const RootBackContext=createContext<(()=>void)|null>(null);
type BackRegistry={register:(entry:Omit<WorkspaceBackEntry,'order'>)=>()=>void;invalidate:()=>void;run:()=>void;entries:Map<number,WorkspaceBackEntry>;version:number};
const BackRegistryContext=createContext<BackRegistry|null>(null);
export function LayoutAccountProvider({accountId,children,onBack,onOpenTasks,activeSection='',preferRootBack=false}:{accountId:string;children:ReactNode;onBack?:()=>void;onOpenTasks?:()=>void;activeSection?:string;preferRootBack?:boolean}){
 const inheritedBack=useContext(RootBackContext),inheritedRegistry=useContext(BackRegistryContext),entries=useRef(new Map<number,WorkspaceBackEntry>()),sequence=useRef(0),[version,setVersion]=useState(0),back=useRef(onBack||inheritedBack);
 const rootFirst=useRef(preferRootBack);
 back.current=onBack||inheritedBack;
 rootFirst.current=preferRootBack;
 const invalidate=useCallback(()=>setVersion(n=>n+1),[]);
 const register=useCallback((entry:Omit<WorkspaceBackEntry,'order'>)=>{const id=++sequence.current;entries.current.set(id,{...entry,order:id});setVersion(n=>n+1);return()=>{entries.current.delete(id);setVersion(n=>n+1);};},[]);
 const run=useCallback(()=>{const current=currentWorkspaceBack([...entries.current.values()].filter(entry=>!rootFirst.current||entry.modal));if(current)current.handler();else back.current?.();},[]);
 const registry=useMemo(()=>({register,invalidate,run,entries:entries.current,version}),[register,invalidate,run,version]);
 return <RootBackContext.Provider value={onBack||inheritedBack}><BackRegistryContext.Provider value={inheritedRegistry||registry}><TaskNavigationContext.Provider value={onOpenTasks||null}><ActiveSectionContext.Provider value={activeSection}><AccountContext.Provider value={accountId}>{children}</AccountContext.Provider></ActiveSectionContext.Provider></TaskNavigationContext.Provider></BackRegistryContext.Provider></RootBackContext.Provider>;
}

function useBackEntry(handler:()=>void,enabled:boolean,priority:number,modal=false){
 const registry=useContext(BackRegistryContext),element=useRef<HTMLElement|null>(null),latest=useRef(handler);latest.current=handler;
 const ref=useCallback((node:HTMLElement|null)=>{if(element.current===node)return;element.current=node;registry?.invalidate();},[registry?.invalidate]);
 useLayoutEffect(()=>enabled&&registry?registry.register({element:()=>element.current,handler:()=>latest.current(),priority,modal}):undefined,[enabled,registry?.register,priority,modal]);
 return {ref,scoped:!!registry};
}
export function useWorkspaceBack(handler:()=>void,enabled=true,priority=100){return useBackEntry(handler,enabled,priority).ref;}
export function useWorkspaceModalBack(handler:()=>void,enabled=true){return useBackEntry(handler,enabled,1000,true);}

export function WorkspaceBackButton({visible=true,label='بازگشت'}:{visible?:boolean;label?:string}){
 const registry=useContext(BackRegistryContext),back=useContext(RootBackContext),anchor=useRef<HTMLButtonElement|null>(null),[position,setPosition]=useState({left:16,top:16,width:100,height:48});
 const modal=registry?currentWorkspaceBack([...registry.entries.values()].filter(entry=>entry.modal))?.element():null;
 useLayoutEffect(()=>{if(!modal)return;const update=()=>{const rect=anchor.current?.getBoundingClientRect();if(!rect)return;const next={left:Math.max(8,Math.min(rect.left,window.innerWidth-rect.width-8)),top:Math.max(8,Math.min(rect.top,window.innerHeight-rect.height-8)),width:rect.width,height:rect.height};setPosition(old=>Object.keys(next).every(k=>old[k as keyof typeof old]===next[k as keyof typeof next])?old:next);};update();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);if(anchor.current)observer?.observe(anchor.current);window.addEventListener('resize',update);window.addEventListener('scroll',update,true);return()=>{observer?.disconnect();window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};},[modal]);

 const accountId=useContext(AccountContext);
 const localBack=registry&&currentWorkspaceBack([...registry.entries.values()]);
 const canGoBack=!!accountId&&!!(back||registry)&&!!(visible||modal||localBack);
 const browserBack=useRef({enabled:canGoBack,run:()=>registry?registry.run():back?.()});
 browserBack.current={enabled:canGoBack,run:()=>registry?registry.run():back?.()};
 useEffect(()=>{
  if(!accountId)return;
  const history=window.history;
  const key='nafasyarWorkspaceBack';
  function arm(){
   history.replaceState({...history.state,[key]:{accountId,step:'base'}},'');
   history.pushState({...history.state,[key]:{accountId,step:'inside'}},'');
  }
  if(canGoBack&&!(history.state?.[key]?.accountId===accountId&&history.state[key].step==='inside'))arm();
  function onPop(event:PopStateEvent){
   const marker=event.state?.[key];
   if(marker?.accountId!==accountId||marker.step!=='base')return;
   if(!browserBack.current.enabled){history.back();return;}
   arm();
   browserBack.current.run();
  }
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[accountId,canGoBack]);
 if(!back&&!registry||!visible&&!modal)return null;
 const run=()=>registry?registry.run():back?.();
 return <><button data-pair-open="program-workspace:000000000002" ref={anchor} data-workspace-header-back type="button" className="btn" onClick={run} aria-hidden={modal?true:undefined} disabled={!!modal} style={modal?{visibility:'hidden'}:undefined}><ArrowRight size={18}/>{localBack?'بازگشت':label}</button>{modal&&createPortal(<button data-pair-open="program-workspace:000000000002" data-workspace-header-back type="button" className="btn workspace-modal-back" style={{position:'fixed',...position,zIndex:60,pointerEvents:'auto'}} onClick={run}><ArrowRight size={18}/>بازگشت</button>,modal)}</>;
}
type Menu={items:[string,string][];value:string;onChange:(key:string)=>void|boolean};
const ProgramPathContext=createContext('');
type WorkspaceContext={register:(menu:Menu|null)=>void;showHome:boolean;open:()=>void;reveal:()=>void;select:(key:string)=>void;breadcrumb:(items?:[string,string][],key?:string)=>string[]};
const NavigationContext=createContext<WorkspaceContext|null>(null);
export function subprogramIcon(key:string,title:string):LucideIcon{
 const text=key+' '+title;
 if(/history|سوابق|تاریخچه|پیگیری/.test(text))return History;
 if(/request|درخواست/.test(text))return ClipboardPlus;
 if(/\bterms\b|template|الگو/.test(text))return FileText;
 if(/settings|polic|تنظیم|قواعد|استاندارد/.test(text))return Settings2;
 if(/report|analysis|overview|گزارش|تحلیل/.test(text))return ChartNoAxesCombined;
 if(/account|finance|pay|cost|price|expense|settlement|حقوق|فیش|مالی|هزینه|قیمت|تسویه|پرداخت|حساب/.test(text))return Wallet;
 if(/stock|lot|material|inventory|collect|انبار|موجودی|قطعه|کالا|قرنطینه/.test(text))return Boxes;
 if(/ship|dispatch|transport|deliver|vehicle|حمل|ارسال|تحویل|گیرنده/.test(text))return Truck;
 if(/inbox|پیام/.test(text))return Mail;
 if(/employee|profile|agent|member|پرسنل|نمایند|سمت|جانشین/.test(text))return Users;
 if(/route|build|production|مونتاژ|ساخت|تولید/.test(text))return Factory;
 if(/maintenance|repair|service|تعمیر|خدمات|کارکرد/.test(text))return Wrench;
 if(/shift|period|time|day|تردد|شیفت|زمان|برنامه/.test(text))return CalendarDays;
 if(/guide|help|manual|راهنما/.test(text))return BookOpen;
 if(/quality|test|close|followup|کنترل|کیفیت|آزمون/.test(text))return ShieldCheck;
 if(/file|document|form|سند|اسناد|فرم|احکام/.test(text))return FileText;
 return ClipboardList;
}
export function ProgramWorkspace({programId,title,direct=false,children,status}:{programId:string;title:string;direct?:boolean;children:ReactNode;status?:ReactNode}){
 const parentNavigation=useContext(NavigationContext),rootBack=useContext(RootBackContext),openTasks=useContext(TaskNavigationContext);
 const accountId=useContext(AccountContext),activeSection=useContext(ActiveSectionContext),[menu,setMenu]=useState<Menu|null>(null),[showHome,setShowHome]=useState(!direct);
 const parentPath=useContext(ProgramPathContext),path=parentPath?parentPath+'/'+programId:programId;
 const register=useCallback((next:Menu|null)=>setMenu(next),[]);
 const breadcrumb=useCallback((items?:[string,string][],key?:string)=>{const parent=parentNavigation?.breadcrumb()||[];const label=items?.find(([id])=>id===key)?.[1];return [...parent,title,...(label?[label]:[])].filter((part,index,list)=>!!part&&(index===0||part!==list[index-1]));},[parentNavigation,title]);
 const selectedFromMenu=useRef(false);
 const select=useCallback((key:string)=>{if(!menu?.items.some(([id])=>id===key))return;if(menu.onChange(key)!==false){selectedFromMenu.current=true;setShowHome(false);publishWorkspaceBreadcrumb(accountId,activeSection,breadcrumb(menu.items,key));}},[menu,accountId,activeSection,breadcrumb]);
 const restoredMenus=useContext(AdminReloadMenus);
 useEffect(()=>{
  const key=restoredMenus?.[path];
  if(typeof key!=='string'||!menu?.items.some(([id])=>id===key))return;
  delete restoredMenus![path];
  select(key);
 },[path,restoredMenus,menu,select]);
 const open=useCallback(()=>{if(menu?.items.length)setShowHome(true);else if(parentNavigation)parentNavigation.open();else rootBack?.();},[menu?.items.length,parentNavigation?.open,rootBack]);
 const reveal=useCallback(()=>setShowHome(false),[]);
 useEffect(()=>{if(direct)setShowHome(false)},[direct]);
 const navigation=useMemo(()=>accountId?({register,showHome,open,reveal,select,breadcrumb}):null,[accountId,register,showHome,open,reveal,select,breadcrumb]);
 const canLaunch=!!accountId&&!!menu?.items.length;
 const backRef=useWorkspaceBack(()=>{selectedFromMenu.current=false;setShowHome(true);publishWorkspaceBreadcrumb(accountId,activeSection,breadcrumb());},canLaunch&&!showHome&&selectedFromMenu.current);
 return <NavigationContext.Provider value={navigation}><div className="program-workspace" data-reload-menu={path} data-reload-choice={showHome?undefined:menu?.value} ref={backRef}>
 {status}
 {canLaunch&&showHome&&<PersonalHome key={accountId+path} accountId={accountId} name="" scope={path} title={title} greeting={false} shortTitles={false} apps={[...menu!.items.map(([key,label])=>({key,title:label,icon:subprogramIcon(key,label)})),...(openTasks?[{key:'__role_inbox',title:'کارتابل',icon:Inbox,control:<button type="button" onClick={openTasks}/> }]:[])]} onNavigate={select}/>}
 <ProgramPathContext.Provider value={path+(menu?.value?'/'+menu.value:'')}><div className="program-workspace-content" hidden={canLaunch&&showHome}>{children}</div></ProgramPathContext.Provider>
 </div></NavigationContext.Provider>;
}
export function SubprogramNavigation({items,value,onChange,showLabel=true,inline=false}:{items:[string,string][];value:string;onChange:(key:string)=>void|boolean;showLabel?:boolean;inline?:boolean}){
 const context=useContext(NavigationContext),change=useRef(onChange),previous=useRef(value);change.current=onChange;
 const accountId=useContext(AccountContext),activeSection=useContext(ActiveSectionContext),breadcrumbFor=context?.breadcrumb;const itemsRef=useRef(items);itemsRef.current=items;const select=useCallback((key:string)=>{const result=change.current(key);if(result!==false){window.dispatchEvent(new CustomEvent('nafasyar-program-navigation',{detail:{accountId}}));const currentItems=itemsRef.current;publishWorkspaceBreadcrumb(accountId,activeSection,breadcrumbFor?.(currentItems,key)||[currentItems.find(([id])=>id===key)?.[1]||'']);}return result;},[accountId,activeSection,breadcrumbFor]);
 const signature=JSON.stringify(items),register=inline?undefined:context?.register;
 useLayoutEffect(()=>{if(!register)return;register({items:JSON.parse(signature),value,onChange:select});return()=>register(null)},[register,signature,value,select]);
 useEffect(()=>{if(previous.current!==value){previous.current=value;context?.reveal()}},[value,context?.reveal]);
 if(inline||!context)return <nav className="tools" aria-label="زیر‌برنامه‌ها">{items.map(([key,title])=><button data-pair-open="program-workspace:000000000001" data-pair-item={JSON.stringify([items.map(([k])=>k).join("|"),key])} className={'btn '+(value===key?'primary':'')} key={key} aria-pressed={value===key} onClick={()=>select(key)}>{title}</button>)}</nav>;
 const title=items.find(([key])=>key===value)?.[1];return showLabel&&title?<p className="subtle" aria-label="مسیر زیر‌برنامه">{title}</p>:null;
}

export function IconSections({scope,title='برنامه‌های این بخش',items,inline=false}:{scope:string;title?:string;inline?:boolean;items:{key:string;title:string;content:ReactNode}[]}){
 const [selected,setSelected]=useState(items[0]?.key||'');
 const active=items.some(item=>item.key===selected)?selected:items[0]?.key||'';
 if(!items.length)return null;
 if(inline)return <div>{items.map(item=><section data-pair-row={JSON.stringify(item.key)} key={item.key}><h3>{item.title}</h3>{item.content}</section>)}</div>;
 return <ProgramWorkspace programId={scope} title={title}><SubprogramNavigation items={items.map(item=>[item.key,item.title])} value={active} onChange={setSelected}/>{items.map(item=><div data-pair-row={JSON.stringify(item.key)} className="program-workspace-content" key={item.key} hidden={active!==item.key}>{item.content}</div>)}</ProgramWorkspace>;
}

function menuText(value:ReactNode):string{if(typeof value==='string'||typeof value==='number')return String(value);if(Array.isArray(value))return value.map(menuText).join('');if(isValidElement<{children?:ReactNode}>(value))return menuText(value.props.children);return '';}
function menuChildren(value:ReactNode):ReactNode[]{return (Array.isArray(value)?value:[value]).flatMap(child=>Array.isArray(child)?menuChildren(child):isValidElement<{children?:ReactNode}>(child)&&child.type===Fragment?menuChildren(child.props.children):[child]);}
export function IconActions({scope,children,className='tools',inline=false}:{scope:string;children:ReactNode;className?:string;inline?:boolean}){
 const accountId=useContext(AccountContext),path=useContext(ProgramPathContext),nodes=menuChildren(children);
 if(inline){
  const visible=nodes.filter(node=>node!==null&&node!==undefined&&node!==false);
  if(!visible.length)return null;
  return <div className={className+' inline-icon-actions'}>{visible.map((node,index)=>{
   if(!isValidElement<any>(node)||node.type!=='button')return node;
   const control=node as ReactElement<any>,Icon=subprogramIcon(String(control.key||''),menuText(control.props.children));
   return cloneElement(control,{key:control.key??index,type:control.props.type||'button',title:control.props.title||menuText(control.props.children)},<><Icon size={18} aria-hidden="true"/><span>{control.props.children}</span></>);
  })}</div>;
 }
 const actions=nodes.filter((n):n is ReactElement<any>=>isValidElement(n)&&n.type==='button');
 if(!accountId||!actions.length)return <div className={className}>{children}</div>;
 const extra=nodes.filter(n=>n!==null&&n!==undefined&&n!==false&&(!isValidElement(n)||n.type!=='button'));
 const counts=new Map<string,number>();const apps=actions.map(control=>{const title=menuText(control.props.children).trim()||control.props['aria-label']||'باز کردن',base=String(control.key||title),index=counts.get(base)||0;counts.set(base,index+1);return {key:base+':'+index,title,icon:subprogramIcon(base,title),control}});
 return <div className="icon-actions">{extra.length>0&&<div className={className}>{extra}</div>}<PersonalHome key={accountId+path+scope} accountId={accountId} name="" scope={path+'/'+scope} title="ابزارهای این بخش" greeting={false} shortTitles={false} compact apps={apps} onNavigate={()=>{}}/></div>;
}
export function IconDisclosure({scope,title,children,className,style,inline=false}:{scope:string;title:ReactNode;children:ReactNode;className?:string;style?:CSSProperties;inline?:boolean}){if(inline)return <details className={'inline-icon-disclosure '+(className||'')} style={style}><summary>{title}</summary>{children}</details>;return <div className={className} style={style}><IconSections scope={scope} title={menuText(title).trim()} items={[{key:'content',title:menuText(title).trim(),content:<>{children}</>}]}/></div>;}
