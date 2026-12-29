using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Linq;
using System.ServiceProcess;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

#if !STATION_TEST
[assembly: System.Reflection.AssemblyFileVersion(HamNafas.AgentService.VersionTag + ".0")]
#endif

namespace HamNafas {
internal sealed class Pending {
 public Ticket ticket;
 public Order order;
 public string uid,code,run;
 // Old checkpoints default to unknown. Persist the boundary BEFORE Exchange.
 public bool beforeSerial,fetching;
}
internal sealed partial class Store {
 readonly string path;
 internal readonly string agent;
 readonly RSACng rsa=new RSACng(2048);
 static readonly byte[] salt=Encoding.ASCII.GetBytes("HamNafas station v1");
 static byte[] Read(string file){
  return ProtectedData.Unprotect(File.ReadAllBytes(file),salt,DataProtectionScope.CurrentUser);
 }
 static void Put(string file,byte[] bytes){
  var tmp=file+".tmp";
  var ciphertext=ProtectedData.Protect(bytes,salt,DataProtectionScope.CurrentUser);
  using(var f=new FileStream(tmp,FileMode.Create,FileAccess.Write,FileShare.None)){
   f.Write(ciphertext,0,ciphertext.Length);f.Flush(true);
  }
  if(File.Exists(file))File.Replace(tmp,file,null);
  else File.Move(tmp,file);
 }
 internal Store(string dir){
  path=Path.Combine(dir,"receipt.dat");
  var key=Path.Combine(dir,"key.dat");
  if(!File.Exists(key))Put(key,rsa.Key.Export(CngKeyBlobFormat.GenericPrivateBlob));
  else rsa=new RSACng(CngKey.Import(Read(key),CngKeyBlobFormat.GenericPrivateBlob));
  agent=Check.Hex(rsa.ExportParameters(false).Modulus);
 }
 internal string[] Open(string envelope,bool oxygen=false,bool managed=false,bool native213=false){
  var values=Encoding.ASCII.GetString(rsa.Decrypt(Convert.FromBase64String(envelope),RSAEncryptionPadding.OaepSHA256)).Split('|');
  Check.That(values.Length==3&&Regex.IsMatch(values[0],@"\A[a-f0-9]{64}\z")&&Regex.IsMatch(values[1],@"\A[a-f0-9]{24}\z")
    &&(native213?values[2]=="oxygen213":managed?values[2]=="oxygen83":oxygen?values[2]=="oxygen-r21":(values[2]=="keep"||values[2]=="erase"||Regex.IsMatch(values[2],@"\Aretry:[0-9]{6}\z"))),"مجوز ایستگاه معتبر نیست.");
  return values;
 }
 internal void Save(Pending p){Put(path,Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(p)));}
 internal Pending Load(){
  if(!File.Exists(path)&&!File.Exists(path+".tmp"))return null;
  var p=new JavaScriptSerializer().Deserialize<Pending>(Encoding.UTF8.GetString(Read(File.Exists(path)?path:path+".tmp")));
  Check.That(p!=null&&p.ticket!=null&&Check.Valid(p.order)&&p.ticket.body==p.order.body&&p.ticket.lab==p.order.lab&&
   AgentService.Trusted(p.ticket.origin),"صف ایستگاه معتبر نیست.");
  if(p.code!=null)Check.Match(p.order,p.uid,p.code);
  return p;
 }
 internal void Clear(){File.Delete(path+".tmp");File.Delete(path);}
}
internal class Command {
 public string action {get;set;}
 public string body {get;set;}
 public string protocol {get;set;}
 public string envelope {get;set;}
 public string run {get;set;}
 public bool lab {get;set;}
 public int index {get;set;}
 public int reference {get;set;}
 public int source {get;set;}
 public bool stable {get;set;}
 public bool confirm {get;set;}
 public uint? generation {get;set;}
 public uint? checksum {get;set;}
}
internal sealed partial class AgentService:ServiceBase {
 internal const string VersionTag="1.0.19";
 const string url="http://127.0.0.1:18746/hn/";
 internal static string PrivateWork;
 readonly HttpListener listener=new HttpListener();
 readonly object gate=new object();
 Store store;
 string phase="idle",message="",run="",chip;
 int step;
 bool busy,probe;
 Timer retry;
 Connection status=new Connection();
 Pending pending;
 // Sensor probes never populate the board order's cached chip or receipt.
 Connection sensor;
 string sensorRun,sensorOrigin,sensorPhase,sensorMessage;
 int sensorStep;
 OxygenSession calibration;
 Oxygen83 managed;
 void CloseManaged(){if(managed!=null){managed.Dispose();managed=null;}}
 bool sensorProbe;
 internal static bool Trusted(string origin){
  return origin=="https://newcrm.nafasyar.com"||origin=="https://nafasyar-trace.dr-aliebrahimi1368.chatgpt.site";
 }
 internal static void Main(){
  ServiceBase.Run(new AgentService{ServiceName="HamNafasBoard",CanStop=true,AutoLog=false});
 }
 protected override void OnStart(string[] args){
  var dir=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"private");
  PrivateWork=Path.Combine(dir,"work");
  Directory.CreateDirectory(PrivateWork);
  foreach(var file in Directory.GetFiles(PrivateWork))File.Delete(file);
  store=new Store(dir);
  File.WriteAllText(Path.Combine(dir,"fingerprint.txt"),Check.Hash(Encoding.ASCII.GetBytes(store.agent)).Substring(0,16));
  Resume();
  ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
  StartReceiptTimer213();
  listener.Prefixes.Add(url);
  listener.Start();listener.BeginGetContext(Accept,null);
  retry=new Timer(Replay,null,1000,15000);
 }
 void Resume(){
  pending=store.Load();
  if(pending!=null){
   run=pending.run;
   phase=pending.code==null?"uncertain":"pending";
   step=pending.code==null?2:5;
  }
 }
 protected override void OnStop(){
  listener.Close();if(retry!=null)retry.Dispose();
  if(timer213!=null)timer213.Dispose();
  for(int i=0;i<60;i++){
   lock(gate)if(!busy){CloseManaged();return;}
   RequestAdditionalTime(2000);Thread.Sleep(1000);
  }
 }
 void Accept(IAsyncResult a){
  HttpListenerContext ctx;
  try{ctx=listener.EndGetContext(a);listener.BeginGetContext(Accept,null);}catch{return;}
  using(var res=ctx.Response){
   try{
    var req=ctx.Request;var origin=req.Headers["Origin"];
    if(!Trusted(origin)||req.Headers["Host"]!="127.0.0.1:18746"||req.RawUrl!="/hn/"||!IPAddress.IsLoopback(req.RemoteEndPoint.Address)){
     res.StatusCode=403;return;
    }
    res.Headers["Access-Control-Allow-Origin"]=origin;
    res.Headers["Cache-Control"]="no-store";
    if(req.HttpMethod=="OPTIONS"){
     res.Headers["Access-Control-Allow-Methods"]="POST";
     res.Headers["Access-Control-Allow-Headers"]="content-type,x-hamnafas";
     res.Headers["Access-Control-Allow-Private-Network"]="true";
     res.StatusCode=204;return;
    }
    if(req.HttpMethod!="POST"||req.Headers["X-HamNafas"]!="1"||req.ContentLength64<1||req.ContentLength64>4096||
       req.ContentType!="application/json"){res.StatusCode=400;return;}
    var json=new JavaScriptSerializer();
    var cmd=json.Deserialize<Command>(new StreamReader(req.InputStream,Encoding.UTF8).ReadToEnd());
    var bytes=Encoding.UTF8.GetBytes(json.Serialize(Handle(cmd,origin)));
    res.ContentType="application/json";res.ContentLength64=bytes.Length;
    res.OutputStream.Write(bytes,0,bytes.Length);
   }catch{try{res.StatusCode=409;}catch{}}
  }
 }
 internal static bool UnfinishedLab(Pending previous,string origin,string uid){
  return previous!=null&&previous.code==null&&previous.order.lab&&previous.ticket.lab&&
   previous.ticket.origin==origin&&uid!=null&&previous.uid==uid;
 }
 internal static bool CanStart(Pending previous,Ticket ticket,string uid,bool erase){
  return previous==null||(erase&&ticket.lab&&ticket.protocol==Check.Six&&
   ticket.body!=previous.ticket.body&&UnfinishedLab(previous,ticket.origin,uid));
 }
 // Report only the reason for the lock. Other windows must not receive the
 // run id, serial, ticket, operator, or the original server response.
 internal static string BusyReason(bool active,string state,Pending record){
  if(active&&state=="running")return "programming";
  if(record==null)return active?"finishing":null;
  if(record.fetching)return "fetch-failed";
  if(record.code!=null)return state=="syncing"?"syncing":"receipt";
  return record.order.lab?"lab-unverified":"production-unverified";
 }
#if STATION_TEST
 internal static void TestCalibration(string image){
  var json=new JavaScriptSerializer();
  var bytes=Check.Image(File.ReadAllBytes(image),Link.OxygenHash,0x6000).Take(0x6000).ToArray();
  var a=new AgentService{sensorRun="fixture",sensorOrigin="https://test.local",sensorPhase="done",
   sensor=new Connection{uid=Console.ReadLine()}};
  a.calibration=new OxygenSession(a.sensor.uid,Check.Hash(bytes),()=>{
   Console.WriteLine("RESET");Check.That(Console.ReadLine()=="OK","reset");
  },()=>new OxygenPort(true));
  string line;
  while((line=Console.ReadLine())!=null){
   try{
    var cmd=json.Deserialize<Command>(line);
    Check.That(cmd.action=="oxygen-live"||cmd.action=="oxygen-capture"||cmd.action=="oxygen-commit","test commands");
    Console.WriteLine("RESULT "+json.Serialize(a.Handle(cmd,a.sensorOrigin)));
   }catch(InvalidDataException){Console.WriteLine("DENIED");}
  }
 }
#endif
 object Calibration(Command c,string origin){
  OxygenSession session;
  lock(gate){
   Check.That(c.protocol=="HN-O2-1"&&c.lab&&c.run!=null&&c.run==sensorRun&&origin==sensorOrigin&&
    sensorPhase=="done"&&calibration!=null&&sensor!=null&&!busy&&!probe&&!sensorProbe&&pending==null,"جلسهٔ کالیبراسیون فعال نیست.");
   session=calibration;busy=true;
  }
  try{
   var result=session.Execute(c);
   return new {protocol=c.protocol,run=c.run,chip=sensor.uid,action=c.action,result};
  }catch(Exception e){
   string error=e is InvalidDataException?e.Message:"ارتباط با سنسور قطع شد.";
   return new {protocol=c.protocol,run=c.run,chip=sensor.uid,action=c.action,error,uncertain=session.Uncertain};
  }finally{lock(gate){busy=false;}}
 }
 // Opaque correlation only. Never return the ticket, serial, or prior chip to another tab.
 internal static string InterruptedReference(Pending p,string origin){
  if(p==null||p.fetching||p.code!=null||p.ticket.lab||p.order.lab||p.ticket.origin!=origin||
    p.ticket.protocol!=Check.Six||p.order.protocol!=Check.Six||p.ticket.body!=p.order.body)return null;
  string hash=Check.Hash(Encoding.ASCII.GetBytes(p.ticket.secret));
  return Check.Hash(Encoding.ASCII.GetBytes("hn-interrupted-v1:"+hash));
 }
 object ConfirmReturn(Command c,string origin){
  Pending old;
  lock(gate){
   old=pending;
   Check.That(!busy&&!probe&&!sensorProbe&&old!=null&&!String.IsNullOrEmpty(c.run)&&
     c.run==InterruptedReference(old,origin),"سفارش ناتمام تغییر کرده است.");
   busy=true;
  }
  try{
   // Authenticate to the existing order's server using its private local ticket.
   // A lost response leaves the checkpoint intact and the operation repeatable.
   Check.That(new Server(old.ticket,old.order).WasReturned(old.uid),"بازگشت سفارش ثبت نشد.");
   lock(gate){
    Check.That(pending==old&&old.code==null,"وضعیت سفارش تغییر کرد.");
    store.Clear();pending=null;chip=null;run="";step=0;message="";phase="idle";
    return new {agent=store.agent,phase="idle",returned=true};
   }
  }finally{lock(gate){busy=false;}}
 }
 object Managed(Command c,string origin){
  lock(gate){
   Check.That(!busy&&!probe&&!sensorProbe&&pending==null&&sensor!=null&&sensor.uid!=null&&sensorRun==c.run&&
    sensorOrigin==origin&&c.protocol=="HN-O2-83"&&c.run!=null,"اتصال سنسور را دوباره بررسی کنید.");
   busy=true;
  }
  try{
   if(c.action=="o83-live"){
    Check.That(managed!=null,"جلسهٔ سنسور فعال نیست.");
    try{return managed.Live();}
    catch(OxygenFault e){return new {error=e.Message,fault=e.kind};}
   }
   var fields=store.Open(c.envelope,false,true);
   Check.That(fields[1]==sensor.uid,"سنسور عوض شده است.");
   var host=new Server(new Ticket{origin=origin,secret=fields[0],protocol="HN-O2-83"});
   var t=host.SensorPermit(sensor.uid,c.run);
   Check.That(t!=null&&t.uid==sensor.uid&&t.run==c.run,"مجوز سنسور تطابق ندارد.");
   if(t.op=="program"||t.op=="reflash"||t.op=="connect"){
    sensorPhase="managed";calibration=null;
    CloseManaged();managed=new Oxygen83(t,sensor.swdKHz);
   }
   Check.That(managed!=null,"ابتدا اتصال را بررسی کنید.");
   return managed.Execute(t,()=>new Link().ProgramOxygen(t.uid,()=>host.SensorImage(t.uid),i=>{},t),r=>host.SensorReport(t.uid,r));
  }catch(Exception e){return new {error=e is InvalidDataException?e.Message:"ارتباط ایستگاه قطع شد. نتیجه را پیش از تکرار بررسی کنید."};}
  finally{lock(gate){busy=false;}}
 }
 object Handle(Command c,string origin){
  if(c.protocol=="HN-O2-213")return NativePanel(c,origin);
  if(c.action=="o83-live"||c.action=="o83-execute")return Managed(c,origin);
  if(c.action=="confirm-return")return ConfirmReturn(c,origin);
  if(c.action=="oxygen-live"||c.action=="oxygen-capture"||c.action=="oxygen-commit")return Calibration(c,origin);
  lock(gate){
   if(c.action=="oxygen-start"||c.action=="oxygen-progress"){
    Check.That(c.run!=null&&sensorRun==c.run&&sensor!=null&&sensor.uid!=null&&sensorOrigin==origin,"سنسور را دوباره بررسی کنید.");
    if(c.action=="oxygen-start"&&sensorPhase=="ready"){
     Check.That(!busy&&!probe&&!sensorProbe&&pending==null&&c.lab&&c.protocol=="HN-O2-1","ایستگاه آزاد نیست.");
     var fields=store.Open(c.envelope,true);
     Check.That(fields[1]==sensor.uid,"شناسهٔ سنسور تغییر کرده است.");
     var host=new Server(new Ticket{origin=origin,secret=fields[0],protocol="HN-O2-1",lab=true});
     sensorPhase="running";sensorStep=0;sensorMessage="";busy=true;chip=null;
     ThreadPool.QueueUserWorkItem(_=>{
      try{
       var ready=new Link().ProgramOxygen(fields[1],()=>host.FetchOxygen(fields[1]),i=>{lock(gate)sensorStep=i;});
       lock(gate){calibration=ready;sensorPhase="done";busy=false;}
      }catch(Exception ex){
       lock(gate){
        sensorPhase="failed";busy=false;
        sensorMessage=ex is InvalidDataException?ex.Message:"ارتباط با سنسور کامل نشد.";
        if(sensorStep>=2)sensorMessage+=" پیش از تلاش دوباره، وضعیت سنسور را بررسی کنید.";
       }
      }
     });
    }
    Check.That(sensorPhase!="ready","آزمونی شروع نشده است.");
    return new {protocol="HN-O2-1",run=c.run,phase=sensorPhase,chip=sensor.uid,step=sensorStep,message=sensorMessage};
   }
   if(c.action=="oxygen-probe"||c.action=="oxygen-status"){
    Check.That(Regex.IsMatch(c.run??"",@"\A[a-f0-9-]{36}\z"),"شناسهٔ بررسی سنسور معتبر نیست.");
    if(c.action=="oxygen-probe"&&!busy&&!probe&&!sensorProbe&&pending==null){
     sensorProbe=true;sensorRun=c.run;sensorOrigin=origin;sensor=null;calibration=null;CloseManaged();sensorPhase="ready";
     ThreadPool.QueueUserWorkItem(_=>{
      Connection found;
      try{found=Link.InspectOxygen(c.protocol=="HN-O2-83");}catch{found=new Connection{advice="بررسی سنسور ناموفق بود."};}
      lock(gate){sensor=found;sensorProbe=false;}
     });
    }
    bool own=sensorRun==c.run&&origin==sensorOrigin&&!busy&&!probe&&pending==null;
    var result=own?sensor:null;
    return new {protocol="HN-O2-1",run=c.run,phase=!own?"busy":sensorProbe?"probing":"ready",
     agent=store.agent,stationVersion=VersionTag,managed83=true,reflash83=true,release="R2.1",calibration="R2-3PT",tool=result!=null&&result.toolReady,usb=result!=null&&result.probeReady,
     swdKHz=result==null?0:result.swdKHz,swdReported=result!=null&&result.swdReported,
     chip=result==null?null:result.uid,advice=result==null?null:result.advice};
   }
   if(sensorProbe&&c.action!="status"&&c.action!="probe")throw new InvalidDataException();
   if(sensorProbe)return new {agent=store.agent,stationVersion=VersionTag,tool=status.toolReady,usb=false,chip=(string)null,probe=false,phase="busy",busyReason="oxygen",step=0};
   if(c.action=="probe"&&!busy&&!probe){
    CloseManaged();sensorRun=null;sensor=null;
    probe=true;chip=null;
    ThreadPool.QueueUserWorkItem(_=>{
     Connection found;
     try{found=Link.Inspect(x=>{});}catch{found=new Connection{advice="اتصال را دوباره بررسی کنید."};}
     lock(gate){status=found;chip=found.uid;probe=false;}
    });
   }else if(c.action=="start"){
    Check.That(!busy,"ایستگاه مشغول است.");
    CloseManaged();sensorRun=null;sensor=null;
    Check.That(!busy&&!probe&&chip!=null&&c.body!=null&&c.body.Length<=100&&
      (c.protocol==Check.Protocol||c.protocol==Check.Six)&&Regex.IsMatch(c.run??"",@"\A[a-f0-9-]{36}\z"),"درخواست قابل اجرا نیست.");
    var parts=store.Open(c.envelope);
    Check.That(parts[1]==chip,"تراشه عوض شده است.");
    var ticket=new Ticket{body=c.body,origin=origin,lab=c.lab,protocol=c.protocol,secret=parts[0]};
    if(parts[2].StartsWith("retry:",StringComparison.Ordinal))Check.That(!ticket.lab&&ticket.protocol==Check.Six&&pending==null,"مجوز تکرار تولید معتبر نیست.");
    Check.That(CanStart(pending,ticket,chip,parts[2]=="erase"),"آزمون قبلی یا رسید ایستگاه هنوز باز است.");
    busy=true;run=c.run;step=0;message="";phase="running";
    ThreadPool.QueueUserWorkItem(_=>Program(ticket,parts[1],parts[2]=="erase"||parts[2].StartsWith("retry:",StringComparison.Ordinal)));
   }else if(c.action!="status"&&c.action!="probe")throw new InvalidDataException();
   bool mine=!String.IsNullOrEmpty(run)&&run==c.run;
   return new {retryCapable=true,autoQueue=true,beforeSerial=pending!=null&&pending.beforeSerial,interruptedRef=!busy&&!probe?InterruptedReference(pending,origin):null,
     labErase=true,managedModels=true,retryLab=!busy&&!probe&&UnfinishedLab(pending,origin,chip),
     busyReason=mine?null:BusyReason(busy,phase,pending),
     agent=store.agent,stationVersion=VersionTag,tool=status.toolReady,usb=status.probeReady,chip,probe,advice=status.advice,
     swdKHz=chip==null?0:status.swdKHz,swdReported=chip!=null&&status.swdReported,
     phase=mine?phase:(busy||pending!=null?"busy":"idle"),step=mine?step:0,message=mine?message:""};
  }
 }
 void Program(Ticket t,string expected,bool erase){
  Session session=null;
  var previous=pending;
  try{
   var server=new Server(t,null);
   var order=server.Inspect();
#if STATION_TEST
   session=new Session(order,server,testBoard){expectedUid=expected};
#else
   Check.That(Link.Allowed(order),"این نسخه در فهرست مجاز ایستگاه نصب‌شده نیست.");
   session=new Session(order,server,new Link(order)){expectedUid=expected};
#endif
   session.SelectMemoryMode(erase,expected);
   var record=new Pending{ticket=t,order=order,uid=expected,run=run};
   session.Run((i,text)=>{
    // Keep an unfinished lab checkpoint until the replacement has been
    // authorized, matched to this chip and its image fully checked.
    if(i==1&&order.durableFetch&&!t.lab&&t.protocol==Check.Six){
     lock(gate){record.fetching=true;store.Save(record);pending=record;}
    }
    if(i==2){lock(gate){record.fetching=false;record.beforeSerial=!t.lab&&t.protocol==Check.Six;store.Save(record);pending=record;}}
    if(i==3&&record.beforeSerial){lock(gate){record.beforeSerial=false;store.Save(record);}}
    lock(gate){step=i;message=text;}
   },()=>{
    lock(gate){
     record.code=session.code;pending=record;
     store.Save(record);phase="syncing";
    }
   });
   Finish(session.resetUnconfirmed);
  }catch(Exception e){
   lock(gate){
    if(pending!=null&&pending!=previous){
     phase=pending.code!=null?"pending":"uncertain";
     message=pending.code!=null?ReceiptMessage(e):t.lab?"تطبیق برد کامل نشد. به انتخاب دستگاه برگردید.":ProductionError(step,e);
    }else{
     phase="failed";message=e is InvalidDataException?e.Message:"پروگرام شروع نشد. اتصال را بررسی کنید.";
    }
   }
   if(session!=null&&pending==previous)try{session.ReportFailure();}catch{}
   if(pending!=null&&pending.fetching)ReportDownload(pending,ProductionError(step,e));
  }finally{lock(gate){busy=false;chip=null;}}
 }
 internal static string ProductionError(int step,Exception e){
  string stage=step==1?"دریافت و بررسی فایل":step==2?"پروگرام و تطبیق حافظه":step==3?"ثبت سریال":step==4?"بازخوانی کد برد":"بررسی سفارش";
  string reason=e is InvalidDataException?e.Message:e is UnauthorizedAccessException?"دسترسی به فایل ایستگاه برقرار نشد.":
   e is IOException?"خواندن یا نوشتن اطلاعات کامل نشد.":"این مرحله کامل نشد.";
  return stage+" · "+reason;
 }
 static string ReceiptMessage(Exception e){
  return "رسید منتظر تأیید هم‌نفس است."+(e is InvalidDataException?" "+e.Message:"");
 }
 void Finish(bool resetUnconfirmed=false){
  lock(gate){
   store.Clear();pending=null;step=6;
   phase=resetUnconfirmed?"uncertain":"done";
   message=resetUnconfirmed?"رسید در هم‌نفس ثبت شد. ریست نهایی تأیید نشد. بدون پروگرام مجدد، وضعیت برد را بررسی کنید.":"نتیجه در هم‌نفس ثبت شد.";
  }
 }
#if STATION_TEST
 static Simulation testBoard;
 internal static void Integration(int port){
  testBoard=new Simulation();
  var tmp=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"))).FullName;
  try{
   var a=new AgentService{store=new Store(tmp),chip=Simulation.Id};
   Console.WriteLine(a.store.agent);
   var cmd=new JavaScriptSerializer().Deserialize<Command>(Console.ReadLine());
   Server.TestPort=port;
   a.Handle(cmd,"https://newcrm.nafasyar.com");
   for(int i=0;i<200;i++){lock(a.gate)if(!a.busy)break;Thread.Sleep(100);}
   Check.That(testBoard.writes==1&&(a.phase=="done"||a.phase=="pending"),"service did not verify");
   if(a.phase=="pending"){
    var resumed=new AgentService{store=new Store(tmp)};resumed.Resume();
    resumed.Replay(null);Check.That(resumed.phase=="done"&&testBoard.writes==1,"receipt replay");
   }
   Check.That(a.store.Load()==null,"receipt retained");
   Console.WriteLine("PASS envelope, station handler, chip verification and acknowledgment");
  }finally{foreach(var f in Directory.GetFiles(tmp))File.Delete(f);Directory.Delete(tmp);}
 }
#endif
 void ReportDownload(Pending p,string detail=""){
  try{
   new Server(p.ticket,p.order).FetchFailed();
   lock(gate){
    store.Clear();pending=null;phase="failed";step=1;
    message=(detail==""?"دریافت فایل کامل نشد.":detail)+" سفارش قبلی بسته شد.";
   }
  }catch{lock(gate){phase="failed";message=detail+" گزارش دریافت ناموفق در صف ارسال است.";}}
 }
 void Replay(object _){
  lock(gate)if(!busy&&managed!=null)managed.ReleaseIdle();
  Pending p;
  lock(gate){
   if(busy||pending==null||(!pending.fetching&&pending.code==null))return;
   p=pending;busy=true;phase="syncing";
  }
  try{
   if(p.fetching){ReportDownload(p);return;}
   store.Save(p);
   var server=new Server(p.ticket,p.order);
   // No IBoard available on the replay path. Even a lost acknowledgment
   // cannot cause a second erase, download, serial write or reset.
   var job=new Session(p.order,server,null){uid=p.uid,code=p.code,awaiting=true};
   job.Run((i,text)=>{});
   Finish();
  }catch(Exception e){lock(gate){phase="pending";message=ReceiptMessage(e);}}
  finally{lock(gate){busy=false;}}
 }
}
}
