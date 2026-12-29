using System;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace HamNafas {
internal sealed partial class AgentService {
 const string Hex213="17eb0fad31114648305044278ff6b60f73c2bc1cd23cfe6422e5043151e5ea4b";
 const string Image213="c1ae11de1dd42be653f7101f89e4d510de91c3c91b3a5bf076c140bdcaf87a15";
 sealed class Desktop {
  internal string origin,run,job,uid,op,envelope,phase="opening",notice="";
  internal int results;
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
   return new {run=s.run,phase=s.phase,job=s.job,uid=s.uid,op=s.op,agent=store.agent,notice=s.notice,results=s.results};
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
     for(;;){
      var line=Line(input);
      if(line=="CLOSE")break;
      var match=Regex.Match(line,@"\A(auto213|redo213|erase213) ([0-9a-f]{24})\z");
      Check.That(match.Success,"panel");
      AuthorizeAndReport(d,match.Groups[1].Value,match.Groups[2].Value,input,output);
     }
    }
   }
  }catch{
   lock(gate)d.notice=d.phase=="opening"?"پنجره باز نشد. نصب بسته و اجازهٔ باز کردن برنامه را بررسی کنید.":"ارتباط پنل قطع شد. نتیجه را از سوابق بررسی کنید.";
  }finally{lock(gate){d.phase="closed";d.envelope=null;busy=false;}}
 }
 void AuthorizeAndReport(Desktop d,string op,string uid,StreamReader input,StreamWriter output){
  Server host=null;bool authorized=false;
  string stage="انتظار برای صفحهٔ هم‌نفس";
  try{
   string envelope;
   lock(gate){
    d.phase="request";d.notice="";d.uid=uid;d.op=op;d.job=Guid.NewGuid().ToString();d.envelope=null;
    var limit=DateTime.UtcNow.AddSeconds(60);
    while(d.phase=="request"&&DateTime.UtcNow<limit)Monitor.Wait(gate,500);
    envelope=d.envelope;d.envelope=null;d.phase="authorizing";
   }
   Check.That(envelope!=null,"صفحهٔ سنسور هم‌نفس تا ۶۰ ثانیه پاسخ نداد. صفحه را باز نگه دارید.");
   Check.That(envelope.Length!=0,"مجوز از صفحهٔ هم‌نفس نرسید. پیام همان صفحه را بررسی کنید.");
   stage="خواندن مجوز این رایانه";
   var fields=store.Open(envelope,false,false,true);
   Check.That(fields[1]==uid,"شناسهٔ سنسور تغییر کرد.");
   host=new Server(new Ticket{origin=d.origin,secret=fields[0],protocol="HN-O2-83"},native213:true);
   stage="دریافت مجوز سنسور از سرور";
   var t=host.SensorPermit(uid,d.job);
   Check.That(t!=null&&t.uid==uid&&t.run==d.job&&t.channel=="production"&&t.op==op&&
    (op!="erase213"||t.eraseUid==uid)&&t.hash==Hex213&&t.image==Image213,"نسخه یا مجوز اشتباه است.");
   authorized=true;
   stage="دریافت فایل R2.13";
   var bytes=host.SensorImage(uid);
   Check.That(Check.Hash(bytes)==Hex213,"فایل دریافتی با نسخهٔ تأییدشدهٔ R2.13 مطابقت ندارد.");
   lock(gate){d.phase="working";d.notice="";}
   output.WriteLine(Convert.ToBase64String(bytes));
  }catch(Exception e){
   // Only locally composed diagnostics, never the ticket, cookie or raw response.
   string problem=e is InvalidDataException?e.Message:stage+" ناموفق بود.";
   if(authorized)try{host.SensorReport(uid,new {status="failed",detail="دریافت فایل تأیید نشد. عملیات آغاز نشد."});}catch{}
   lock(gate){d.phase="open";d.notice=problem+" عملیات آغاز نشد.";}
   output.WriteLine("DENIED "+Convert.ToBase64String(Encoding.UTF8.GetBytes(problem)));return;
  }
  var result=Line(input);
  Check.That(result=="DONE"||result=="UNKNOWN","نتیجه نامعتبر است.");
  bool ok=result=="DONE",cal=ok&&op!="erase213";
  var detail=cal?"ثبت و بازخوانی دو نقطه تأیید شد.":ok?"پاک‌سازی و نصب تأیید شد. کالیبراسیون باقی مانده است.":"عملیات متوقف شد. نتیجه را روی سنسور بررسی کنید.";
  var receipt=new {status=ok?"ok":"unknown",detail,points=cal?new[]{2100,9600}:null};
  bool recorded=false;
  // Only retry the same idempotent receipt, never the physical operation.
  for(int i=0;i<2&&!recorded;i++){
   try{host.SensorReport(uid,receipt);recorded=true;}catch{}
  }
  lock(gate){
   d.phase="open";if(recorded)d.results++;
   d.notice=recorded?detail:"ثبت در هم‌نفس تأیید نشد. نتیجه را بررسی کنید و عملیات را تکرار نکنید.";
  }
  output.WriteLine(recorded?"RECORDED":"UNCONFIRMED");
 }
#if STATION_TEST
 internal static void TestDesktop(string dir,int port){
  Server.TestPort=port;
  var a=new AgentService{store=new Store(dir)};
  var json=new JavaScriptSerializer();string line;
  while((line=Console.ReadLine())!=null){
   try{
    var cmd=json.Deserialize<Command>(line);
    Check.That(cmd.protocol=="HN-O2-213"||cmd.action=="status","fixture");
    Console.WriteLine(json.Serialize(a.Handle(cmd,"https://newcrm.nafasyar.com")));
   }catch{Console.WriteLine("{}");}
  }
 }
#endif
}
}
