using System;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace HamNafas {
// The outbox holds protected receipts only, never a firmware file or an
// instruction to operate a probe. One immutable file per operation and step.
internal sealed partial class Store {
 internal sealed class Result213 {
  public string origin,secret,uid,job,status,detail;
  public bool continuation,calibrated;
  public string op,performedAt;
  public long elapsed;
  internal void Send(){
   Check.That(AgentService.Trusted(origin)&&Regex.IsMatch(secret,@"\A[a-f0-9]{64}\z"),"رسید نامعتبر است.");
   var host=new Server(new Ticket{origin=origin,secret=secret,protocol="HN-O2-83"},native213:true);
   var data=new System.Collections.Generic.Dictionary<string,object>();
   data["status"]=status;data["detail"]=detail;
   data["points"]=calibrated?new[]{2100,9600}:null;
   data["job"]=job;data["op"]=op;data["elapsed"]=elapsed;data["performedAt"]=performedAt;
   host.SensorReport(uid,data);
  }
 }
 string ReceiptFile213(string job,bool next){
  return Path.Combine(Path.GetDirectoryName(path),"o213-"+Guid.ParseExact(job,"D").ToString("D")+(next?"-1.dat":"-0.dat"));
 }
 string Cache213 { get{return Path.Combine(Path.GetDirectoryName(path),"r213.cache");} }
 internal byte[] Cached213(){
  try{return File.Exists(Cache213)?Read(Cache213):null;}catch{return null;}
 }
 internal void CacheImage213(byte[] bytes){Put(Cache213,bytes);}
 internal void Begin213(Result213 r){
  Put(ReceiptFile213(r.job,r.continuation)+".active",Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(r)));
 }
 internal void Save213(Result213 r){
  string final=ReceiptFile213(r.job,r.continuation);
  Put(final,Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(r)));
  if(File.Exists(final+".active"))File.Delete(final+".active");
 }
 internal void Recover213(){
  // Only on startup, never race a live write. A complete DPAPI payload can
  // survive a service stop between the flush and atomic rename.
  foreach(var tmp in Directory.GetFiles(Path.GetDirectoryName(path),"o213-*.dat.tmp")){
   try{
    var r=new JavaScriptSerializer().Deserialize<Result213>(Encoding.UTF8.GetString(Read(tmp)));
    string final=ReceiptFile213(r.job,r.continuation);
    if(tmp==final+".tmp"&&!File.Exists(final))File.Move(tmp,final);
   }catch{ /* Unreadable data cannot be acknowledged or sent. */ }
  }
 }
 internal void RecoverActive213(){
  foreach(var file in Directory.GetFiles(Path.GetDirectoryName(path),"o213-*.dat.active")){
   try{
    var r=new JavaScriptSerializer().Deserialize<Result213>(Encoding.UTF8.GetString(Read(file)));
    string final=ReceiptFile213(r.job,r.continuation);
    if(file!=final+".active")continue;
    if(File.Exists(final))File.Delete(file);
    else File.Move(file,final);
   }catch{ /* Keep unreadable journal records for inspection. */ }
  }
 }
 internal string[] Receipts213(){
  return Directory.GetFiles(Path.GetDirectoryName(path),"o213-*.dat");
 }
 internal Result213 Deliver213(string file){
  var r=new JavaScriptSerializer().Deserialize<Result213>(Encoding.UTF8.GetString(Read(file)));
  if(file!=ReceiptFile213(r.job,r.continuation))return null;
  if(r.continuation&&File.Exists(ReceiptFile213(r.job,false)))return null;
  r.Send();
  File.Delete(file);
  return r;
 }
}
internal sealed partial class AgentService {
 const string Hex213="17eb0fad31114648305044278ff6b60f73c2bc1cd23cfe6422e5043151e5ea4b";
 const string Image213="c1ae11de1dd42be653f7101f89e4d510de91c3c91b3a5bf076c140bdcaf87a15";
 sealed class Desktop {
  internal string origin,run,job,uid,op,envelope,phase="opening",notice="";
  internal int results;
  internal bool lastContinuation;
  internal Shift213 shift;
 }
 Desktop desktop;
 // The service owns the hardware lease, never the interactive window.
 // No executable, arguments, HEX or gas settings come from a URL.
 object NativePanel(Command c,string origin){
  Guid id;
  Check.That(Guid.TryParseExact(c.run,"D",out id)&&id.ToString()==c.run,"شناسه ایستگاه معتبر نیست.");
  lock(gate){
   if(c.action=="o213-open"){
    if(busy||probe||sensorProbe||pending!=null)return new {error="ایستگاه مشغول است. عملیات قبلی را بررسی کنید."};
#if !STATION_TEST
    if(!File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,@"O213\bridge.pyw")))
     return new {error="بستهٔ ویندوز پنل ۲.۱۳ روی این ایستگاه نصب نشده است."};
#endif
    var d=new Desktop{origin=origin,run=c.run};
    var pipe=NewPipe(c.run);
    CloseManaged();sensorRun=null;sensor=null;calibration=null;
    desktop=d;busy=true;
    ThreadPool.QueueUserWorkItem(_=>ServeDesktop(d,pipe));
    return new {phase="opening",run=c.run};
   }
   var s=desktop;
   Check.That(s!=null&&s.run==c.run&&s.origin==origin,"جلسهٔ پنل تغییر کرده است.");
   if(c.action=="o213-grant"){
    Check.That(s.phase=="request"&&s.job==c.body,"درخواست پنل تغییر کرده است.");
    s.envelope=c.envelope;s.phase="authorizing";Monitor.PulseAll(gate);
   }else Check.That(c.action=="o213-state","فرمان نامعتبر است.");
   return new {multi213=true,minutes=s.shift==null?0:s.shift.Minutes,operatorName=s.shift==null?"":s.shift.by,run=s.run,phase=s.phase,job=s.job,uid=s.uid,op=s.op,agent=store.agent,notice=s.notice,results=s.results};
  }
 }
 static NamedPipeServerStream NewPipe(string run){
  var acl=new PipeSecurity();
  acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
  acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
  acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.InteractiveSid,null),PipeAccessRights.ReadWrite|PipeAccessRights.Synchronize,AccessControlType.Allow));
  return new NamedPipeServerStream("HamNafas213-"+run,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl);
 }
 static string Line(StreamReader r){
  var text=new StringBuilder();
  for(int n=0;n<512;n++){
   int c=r.Read();
   if(c<0)throw new EndOfStreamException();
   if(c==10)return text.ToString();
   text.Append((char)c);
  }
  throw new InvalidDataException();
 }
 void ServeDesktop(Desktop d,NamedPipeServerStream pipe){
  try{
   using(pipe){
    var wait=pipe.BeginWaitForConnection(null,null);
    using(var handle=wait.AsyncWaitHandle){
     if(!handle.WaitOne(45000))throw new TimeoutException();
     pipe.EndWaitForConnection(wait);
    }
    using(var input=new StreamReader(pipe,Encoding.ASCII))
    using(var output=new StreamWriter(pipe,new UTF8Encoding(false)){AutoFlush=true,NewLine="\n"}){
     Check.That(Line(input)=="HELLO213","panel");
     lock(gate)d.phase="open";
     output.WriteLine("OK");
     string error=null;
     try{Prepare213(d);}catch(Exception e){
      error=Problem213(e);
      lock(gate){d.phase="open";d.notice=error;}
     }
     for(;;){
      var line=Line(input);
      if(line=="CLOSE")break;
      var match=Regex.Match(line,@"\A(auto213|redo213|erase213|install213) ([0-9a-f]{24})\z");
      Check.That(match.Success,"panel");
      if(error!=null){Deny213(output,error);error=null;continue;}
      Operate213(d,match.Groups[1].Value,match.Groups[2].Value,input,output);
     }
    }
   }
  }catch{
   lock(gate)d.notice=d.phase=="opening"?"پنجره باز نشد. نصب بسته و اجازهٔ باز کردن برنامه را بررسی کنید.":"ارتباط پنل قطع شد. نتیجه را از سوابق بررسی کنید.";
  }finally{lock(gate){d.phase="closed";d.shift=null;d.envelope=null;busy=false;}}
 }
 Timer timer213;
 int sending213;
 void StartReceiptTimer213(){
  try{store.Recover213();store.RecoverActive213();}catch{ /* Keep the main station independent of this folder. */ }
  timer213=new Timer(_=>{ThreadPool.QueueUserWorkItem(CheckShift213);Flush213(null);},null,1000,30000);
 }
 void Flush213(object unused){
  if(Interlocked.Exchange(ref sending213,1)!=0)return;
  try{
   // A continuation always waits for its parent, even on coarse clock resolutions.
   var files=store.Receipts213().OrderBy(File.GetLastWriteTimeUtc).ThenBy(x=>x,StringComparer.Ordinal);
   foreach(var file in files){
    try{
     var r=store.Deliver213(file);
     if(r==null)continue;
     lock(gate){
      var d=desktop;
      if(d!=null&&d.origin==r.origin&&d.job==r.job){
       d.results++;
       if(d.phase=="open"&&r.continuation==d.lastContinuation)d.notice=r.detail+" • در هم‌نفس ثبت شد.";
      }
     }
    }catch{ /* Keep the same protected receipt for the next timer tick. */ }
   }
  }catch{ /* No receipt is removed on a directory error. */ }
  finally{Interlocked.Exchange(ref sending213,0);}
 }
 sealed class Shift213 {
  internal string run,secret,by;
  internal byte[] image;
  internal int seconds;
  internal System.Diagnostics.Stopwatch clock;
  internal long Elapsed {get{return clock.ElapsedMilliseconds;}}
  internal int Minutes {get{return (int)Math.Max(0,(seconds*1000L-Elapsed+59999)/60000);}}
 }
 int checking213;
 void CheckShift213(object unused){
  if(Interlocked.Exchange(ref checking213,1)!=0)return;
  try{
   Desktop d;Shift213 shift;
   lock(gate){
    d=desktop;if(d==null||d.phase=="closed"||d.shift==null)return;
    shift=d.shift;
   }
   var host=new Server(new Ticket{origin=d.origin,secret=shift.secret,protocol="HN-O2-83"},native213:true);
   if(shift.Minutes>0&&host.Active213(shift.run))return;
   lock(gate){
    if(d.shift!=shift)return;
    d.shift=null;
    d.notice="اعتبار شیفت پایان یافت. برای شروع بعدی به هم‌نفس وصل شوید.";
   }
  }catch{ /* Network loss never extends the monotonic deadline. */ }
  finally{Interlocked.Exchange(ref checking213,0);}
 }
 void Prepare213(Desktop d){
  string envelope;
  lock(gate){
   d.phase="request";d.notice="";d.uid="";d.op="shift213";d.job=Guid.NewGuid().ToString();d.envelope=null;
   var wait=System.Diagnostics.Stopwatch.StartNew();
   while(d.phase=="request"&&wait.ElapsedMilliseconds<60000)Monitor.Wait(gate,500);
   envelope=d.envelope;d.envelope=null;d.phase="authorizing";
  }
  Check.That(envelope!=null,"صفحهٔ سنسور هم‌نفس تا ۶۰ ثانیه پاسخ نداد. صفحه را باز نگه دارید.");
  Check.That(envelope.Length!=0,"مجوز شیفت از صفحهٔ هم‌نفس نرسید. پیام همان صفحه را بررسی کنید.");
  var fields=store.Open(envelope,false,false,true);
  Check.That(fields[1]==d.job.Replace("-","").Substring(0,24),"درخواست شیفت تغییر کرده است.");
  var host=new Server(new Ticket{origin=d.origin,secret=fields[0],protocol="HN-O2-83"},native213:true);
  var bytes=store.Cached213();
  bool cached=bytes!=null&&Check.Hash(bytes)==Hex213;
  var clock=System.Diagnostics.Stopwatch.StartNew();
  var t=host.Prepare213(d.job,cached?Hex213:"");
  Check.That(t!=null&&t.run==d.job&&t.channel=="production"&&t.seconds>0&&t.seconds<=28800&&
    t.hash==Hex213&&t.image==Image213,"نسخه یا مجوز اشتباه است.");
  if(!cached)bytes=Convert.FromBase64String(t.file);
  Check.That(Check.Hash(bytes)==Hex213,"فایل محلی با برنامهٔ مجاز R2.13 مطابقت ندارد.");
  if(!cached)store.CacheImage213(bytes);
  lock(gate){
   d.shift=new Shift213{secret=fields[0],run=d.job,image=bytes,seconds=t.seconds,clock=clock,by=t.by};
   d.phase="open";d.notice="ایستگاه برای کار آفلاین آماده است.";
  }
 }
 static string Problem213(Exception e){
  return e is InvalidDataException?e.Message:"بررسی مجوز شیفت یا ذخیرهٔ محلی سنسور ناموفق بود.";
 }
 static void Deny213(StreamWriter output,string problem){
  output.WriteLine("DENIED "+Convert.ToBase64String(Encoding.UTF8.GetBytes(problem)));
 }
 static string Now213(){return DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",System.Globalization.CultureInfo.InvariantCulture);}
 Store.Result213 Begin213(Desktop d,string uid,string op,bool continuation){
  lock(gate){
   var shift=d.shift;
   Check.That(shift!=null&&shift.Minutes>0,"مجوز شیفت معتبر نیست. به هم‌نفس متصل شوید.");
   var r=new Store.Result213{origin=d.origin,secret=shift.secret,job=Guid.NewGuid().ToString(),uid=uid,status="unknown",
    detail="ارتباط قبل از تأیید نتیجه قطع شد.",op=op,performedAt=Now213(),elapsed=shift.Elapsed,continuation=continuation};
   store.Begin213(r);
   d.job=r.job;d.phase="working";d.notice="";d.op=op;d.uid=uid;d.lastContinuation=continuation;
   return r;
  }
 }
 bool Finish213(Desktop d,Store.Result213 r,string result){
  bool ok=result=="DONE",cal=r.op=="auto213"||r.op=="redo213";
  r.status=ok?"ok":result=="FAILED"?"failed":"unknown";r.calibrated=ok&&cal;
  r.detail=!ok?(result=="FAILED"?"تطبیق برنامه ناموفق بود.":"عملیات متوقف شد. نتیجه را روی سنسور بررسی کنید."):
    cal?"ثبت و بازخوانی دو نقطه تأیید شد.":"نصب تأیید شد. کالیبراسیون باقی مانده است.";
  r.performedAt=Now213();
  lock(gate){
   d.lastContinuation=r.continuation;
   try{store.Save213(r);d.notice=r.detail+" • در صف ارسال به هم‌نفس";}
   catch{d.notice=r.detail+" • ذخیرهٔ رسید روی رایانه ناموفق بود. عملیات برد را تکرار نکنید.";return false;}
  }
  ThreadPool.QueueUserWorkItem(Flush213);
  return true;
 }
 void Operate213(Desktop d,string op,string uid,StreamReader input,StreamWriter output){
  Store.Result213 r=null;
  try{
   Check.That(uid!=new string('0',24)&&uid!=new string('f',24),"شناسهٔ سنسور معتبر نیست.");
   if(d.shift==null||d.shift.Minutes==0)Prepare213(d);
   var shift=d.shift;
   r=Begin213(d,uid,op,false);
   output.WriteLine(Convert.ToBase64String(shift.image));
   string result=Line(input);
   if(result=="INSTALLED"&&op=="install213"){
    // The original panel verified a blank device, then proceeded to calibration.
    var first=r;r=null;
    bool saved=Finish213(d,first,"DONE");
    r=new Store.Result213{origin=first.origin,secret=first.secret,uid=uid,job=first.job,op="auto213",continuation=true,
     elapsed=first.elapsed,performedAt=Now213(),status="unknown",detail="کالیبراسیون پس از نصب تأیید نشد."};
    store.Begin213(r);
    Check.That(saved,"رسید نصب ذخیره نشد.");
    output.WriteLine("OK");
    result=Line(input);
   }
   Check.That(result=="DONE"||result=="UNKNOWN"||result=="FAILED","نتیجه نامعتبر است.");
   var finished=r;r=null;
   bool queued=Finish213(d,finished,result);
   lock(gate)d.phase="open";
   output.WriteLine(queued?"QUEUED":"UNCONFIRMED");
  }catch(Exception e){
   if(r!=null)Finish213(d,r,"UNKNOWN");
   if(e is EndOfStreamException)throw;
   string problem=Problem213(e);
   lock(gate){d.phase="open";d.notice=problem;}
   Deny213(output,problem);
  }
 }
#if STATION_TEST
 internal static void TestDesktop(string dir,int port){
  Server.TestPort=port;
  var a=new AgentService{store=new Store(dir)};
  a.store.Recover213();a.store.RecoverActive213();
  var json=new JavaScriptSerializer();string line;
  while((line=Console.ReadLine())!=null){
   try{
    var cmd=json.Deserialize<Command>(line);
    if(cmd.action=="fixture-expire"){a.desktop.shift.seconds=0;Console.WriteLine("{}");continue;}
    if(cmd.action=="fixture-check"){a.CheckShift213(null);Console.WriteLine("{}");continue;}
    if(cmd.action=="fixture-flush"){a.Flush213(null);Console.WriteLine(json.Serialize(new {pending=a.store.Receipts213().Length}));continue;}
    Check.That(cmd.protocol=="HN-O2-213"||cmd.action=="status","fixture");
    Console.WriteLine(json.Serialize(a.Handle(cmd,"https://newcrm.nafasyar.com")));
   }catch{Console.WriteLine("{}");}
  }
 }
#endif
}
}
