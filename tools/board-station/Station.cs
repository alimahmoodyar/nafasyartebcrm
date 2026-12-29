using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Net;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Threading;
namespace HamNafas {
public class Ticket {public string secret,body,origin,protocol;public bool lab;}
public class Order {
 [ScriptIgnore] internal string stationApproval,eraseCheckedUid,labEraseCheckedUid;
 public string target;
 public bool durableFetch;public string body,model,board,serial,version,sha256,protocol;public bool lab;}
public class Receipt {public string code,body,activation; public bool recorded,lab;}
public static class Check {
 public const string Protocol="HN-SWD-1", Six="HN-SWD-2";
 public static bool Valid(Order o){
  return o!=null && (o.protocol==Six ? o.body==o.serial&&Regex.IsMatch(o.serial??"", @"\A[0-9]{6}\z")&&o.serial!="000000"
    : o.protocol==Protocol&&Regex.IsMatch(o.serial??"", @"\A[0-9]{5}\z")&&o.serial!="00000");
 }
 public static void That(bool b,string error){if(!b)throw new InvalidDataException(error);}
 public static string Hex(byte[] b){return BitConverter.ToString(b).Replace("-","").ToLowerInvariant();}
 public static string Hash(byte[] bytes){using(var h=SHA256.Create())return Hex(h.ComputeHash(bytes));}
 public static void Match(Order order,string uid,string code){
  const string msg="کد برگشتی با تراشه و شماره رزرو هماهنگ نیست.";
  That(Regex.IsMatch(uid,@"\A[a-f0-9]{24}\z")&&uid.Trim('0').Length>0&&uid.Trim('f').Length>0,msg);
  That(Regex.IsMatch(code??"", @"\A[0-9]{10}\z")&&Valid(order)&&code.StartsWith(order.serial,StringComparison.Ordinal),msg);
  bool six=order.protocol==Six;
  int tail=0,sum=0;
  for(int i=0;i<24;i+=2)tail=(tail*256+Convert.ToByte(uid.Substring(i,2),16))%(six?1000:10000);
  for(int i=0;i<10;i++)sum+=(code[i]-'0')*(i%2==0?3:1);
  That(code.Substring(order.serial.Length,9-order.serial.Length)==tail.ToString(six?"D3":"D4",System.Globalization.CultureInfo.InvariantCulture)&&sum%10==0,msg);
 }
 // Bound actual HEX records too, including explicit FF bytes in reserved pages.
 public static byte[] Image(byte[] data,string expected,int limit=0xf000){
  const string bad="ساختار یا محتوای فایل HEX معتبر نیست.";
  That(data.Length>0&&data.Length<=10485760&&Hash(data)==expected,bad);
  var image=Enumerable.Repeat((byte)255,0xf000).ToArray();
  var used=new bool[image.Length];long addr=0;bool end=false;
  using(var reader=new StringReader(Encoding.ASCII.GetString(data))){
   string line;
   while((line=reader.ReadLine())!=null){
    That(!end&&line.Length<=521&&Regex.IsMatch(line,@"\A:(?:[a-fA-F0-9]{2}){5,260}\z"),bad);
    var b=Enumerable.Range(0,line.Length/2).Select(i=>Convert.ToByte(line.Substring(i*2+1,2),16)).ToArray();
    int n=b[0],off=b[1]*256+b[2],kind=b[3];
    That(n==b.Length-5&&b.Sum(x=>(int)x)%256==0&&(kind==0||off==0),bad);
    if(kind==0){
     long pos=addr+off-0x08000000;
     That(n>0&&pos>=0&&pos+n<=limit&&pos+n<=image.Length&&off+n<=65536,"آدرس خارج از بخش برنامه یا روی تنظیمات برد است.");
     for(int i=0;i<n;i++){That(!used[pos+i],bad);used[pos+i]=true;image[pos+i]=b[i+4];}
    }else if(kind==1&&n==0)end=true;
    else if(kind==4&&n==2)addr=(b[4]*256L+b[5])*65536;
    else if(kind==5&&n==4){long entry=b[4]*16777216L+b[5]*65536+b[6]*256+b[7];That(entry>=0x8000000&&entry<0x8000000+limit,bad);}
    else throw new InvalidDataException(bad);
   }
  }
  long sp=BitConverter.ToUInt32(image,0),pc=BitConverter.ToUInt32(image,4);
  That(end&&used.Take(8).All(x=>x)&&sp>0x20000000&&sp<=0x20001fc0&&sp%8==0&&pc%2==1&&pc>=0x8000009&&pc<0x8000000+limit&&used[pc-0x8000001],bad);
  return image;
 }
}
public interface IHost {
 Order Inspect();
 byte[] Fetch(string uid);
 Receipt Record(string uid,string code);
}
public interface IBoard {
 string Identify();
 void ProgramOrVerify(byte[] file,byte[] image,string uid);
 string Exchange(string serial,string uid,bool readOnly);
}
public sealed class Server:IHost {
 readonly Ticket t; readonly JavaScriptSerializer json=new JavaScriptSerializer();
 Order order;
#if STATION_TEST
 internal static int TestPort;
 public Server(Ticket sample,int testPort){
  t=sample;t.origin="http://127.0.0.1:"+testPort;
 }
#endif
 readonly bool native213;
 internal Server(Ticket t,Order order=null,bool native213=false){this.t=t;this.order=order;this.native213=native213;}
 string RequestStage(string action){
  if(native213)return action=="authorize"||action=="prepare213"?"مجوز سنسور R2.13":action=="image"?"دریافت فایل R2.13":"ثبت نتیجهٔ سنسور";
  return Stage(action);
 }
 public Server(string path){
  Check.That(new FileInfo(path).Length<=4096,"اندازهٔ مجوز نامعتبر است.");
  t=json.Deserialize<Ticket>(File.ReadAllText(path));
  Check.That(t!=null&&(t.protocol==Check.Protocol||t.protocol==Check.Six)&&Regex.IsMatch(t.secret??"",@"\A[a-f0-9]{64}\z")&&
    !String.IsNullOrEmpty(t.body)&&t.body.Length<=100&&
    (t.origin=="https://newcrm.nafasyar.com"||t.origin=="https://nafasyar-trace.dr-aliebrahimi1368.chatgpt.site"),"مجوز متعلق به هم‌نفس نیست.");
 }
 // Keep the gateway session in memory only, scoped to this order.
 readonly CookieContainer cookies=new CookieContainer();
 static string Stage(string action){
  return action=="inspect"?"بررسی سفارش":action=="image"?"دریافت فایل برد":action=="complete"?"ثبت رسید":action=="returned"?"بررسی بازگشت سفارش":"گزارش خطا";
 }
 internal static string LabStop(string reason,string serial){
  string detail=serial!=null&&Regex.IsMatch(serial,@"\A(?:[0-9]{1,20}|[A-Za-z0-9._-]{1,60}-[0-9]{8}-[0-9]{4,8})\z")?" برای سریال "+serial:"";
  if(reason=="registered")return "این برد"+detail+" ثبت موفق تولید دارد. حافظه پاک نشد. پاک‌کردن این برد به تأیید مدیر سیستم نیاز دارد.";
  if(reason=="active")return "عملیات این برد"+detail+" هنوز باز است. حافظه پاک نشد. ابتدا نتیجهٔ عملیات قبلی را مشخص کنید.";
  return HttpError(409);
 }
 static string HttpError(int status){
  switch(status){
   case 401:case 403:return "مجوز سفارش یا دسترسی ایستگاه تأیید نشد.";
   case 404:return "مسیر ایستگاه روی سرور یافت نشد.";
   case 409:return "وضعیت سفارش یا برد تطابق ندارد. سوابق را بررسی کنید.";
   case 429:return "تعداد درخواست‌ها بیش از حد مجاز است.";
   default:return status>=500?"سرور نتوانست درخواست را انجام دهد.":"وضعیت پاسخ مورد انتظار نیست.";
  }
 }
 static string ConnectionError(WebExceptionStatus status){
  switch(status){
   case WebExceptionStatus.Timeout:return "زمان پاسخ هم‌نفس تمام شد.";
   case WebExceptionStatus.NameResolutionFailure:return "نشانی سرور هم‌نفس پیدا نشد.";
   case WebExceptionStatus.ConnectFailure:return "اتصال به سرور برقرار نشد.";
   case WebExceptionStatus.TrustFailure:case WebExceptionStatus.SecureChannelFailure:return "اتصال امن به سرور تأیید نشد.";
   default:return "خطای ارتباط با هم‌نفس ("+status+").";
  }
 }
 internal sealed class Batch213 {
  public string run,channel,hash,image,file,by;
  public int seconds;
 }
 internal Batch213 Prepare213(string run,string cached){
  return ReadJson<Batch213>("prepare213","",json.Serialize(new {run,cached}));
 }
 internal bool Active213(string run){
  try{
   var state=ReadJson<System.Collections.Generic.Dictionary<string,bool>>("status213","",run);
   return state!=null&&state.ContainsKey("active")&&state["active"];
  }catch(UnauthorizedAccessException){return false;}
 }
 internal OxygenTask SensorPermit(string uid,string run){return ReadJson<OxygenTask>("authorize",uid,run);}
 internal byte[] SensorImage(string uid){return Send("image",uid,null,1048576);}
 internal void SensorReport(string uid,object result){
  var ack=ReadJson<System.Collections.Generic.Dictionary<string,bool>>("receipt",uid,json.Serialize(result));
  Check.That(ack!=null&&ack.ContainsKey("ok")&&ack["ok"],"رسید هم‌نفس تأیید نشد.");
 }
 internal byte[] FetchOxygen(string uid){
  Check.That(t.lab&&t.protocol=="HN-O2-1","مجوز سنسور معتبر نیست.");
  return Send("image",uid,null,61317);
 }
 byte[] Send(string action,string uid,string code,int limit){
  var origin=t.origin;
#if STATION_TEST
  if(TestPort>0)origin="http://127.0.0.1:"+TestPort;
#endif
  var path=t.protocol=="HN-O2-83"?"/api/board-station/oxygen/managed":t.protocol=="HN-O2-1"?"/api/board-station/oxygen":"/api/board-station"+(t.lab?"?lab=1":"");
  var url=origin+path;
  var expected=action=="image"?"application/octet-stream":"application/json";
  var bytes=Encoding.UTF8.GetBytes(json.Serialize(new {action,body=t.body,uid,code,sha256=order==null?"":order.sha256}));
  string stage=RequestStage(action)+" · ";
  for(int attempt=0;;attempt++){
   var req=(HttpWebRequest)WebRequest.Create(url);
   req.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
   req.Method="POST";req.Timeout=15000;req.ReadWriteTimeout=15000;req.AllowAutoRedirect=false;
   req.CookieContainer=cookies;req.Accept=expected;req.UserAgent="HamNafasStation/"+AgentService.VersionTag;
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   req.ContentType="application/json";req.Headers["Authorization"]="Bearer "+t.secret;
   req.ContentLength=bytes.Length;
   try{
    using(var output=req.GetRequestStream())output.Write(bytes,0,bytes.Length);
    using(var resp=(HttpWebResponse)req.GetResponse()){
     int status=(int)resp.StatusCode;
     string context=stage+"HTTP "+status+" · ";
     if(status>=300&&status<400){
      string location=resp.Headers["Location"];
      // Never use Location as a destination. Only repeat inspection or an
      // idempotent acknowledgment at the original URL, including its query.
      Check.That(location==url||location==path,context+"درخواست به نشانی دیگری هدایت شد. مجوز به آن نشانی ارسال نشد.");
      // R2.13 may also reconnect to send a saved, idempotent result.
      // Keep the original URL and one-use ticket. Never replay a file or hardware operation.
      if(native213&&(action=="authorize"||action=="prepare213"||action=="status213"||action=="receipt")){
       Check.That(status==307&&attempt==0,context+"دروازهٔ هم‌نفس نشست را تأیید نکرد.");
       Check.That(resp.Cookies.Count>0&&cookies.GetCookies(req.RequestUri).Count>0,context+"کوکی نشست هم‌نفس دریافت نشد.");
       continue;
      }
      Check.That(status==307&&(action=="inspect"||action=="complete"||action=="returned"||action=="fetch-failed"),context+"تغییر مسیر مجاز نیست. درخواست تکرار نشد.");
      Check.That(attempt<2,context+"تغییر مسیر تکرار شد و نشست برقرار نشد.");
      continue;
     }
     Check.That(status==200,context+HttpError(status));
     string type=(resp.ContentType??"").Split(';')[0].Trim();
     Check.That(String.Equals(type,expected,StringComparison.OrdinalIgnoreCase),context+
       (String.Equals(type,"text/html",StringComparison.OrdinalIgnoreCase)?"صفحهٔ وب (HTML) دریافت شد.":
        type.Length==0?"نوع پاسخ اعلام نشد.":"نوع پاسخ با "+expected+" مطابقت ندارد."));
     string large=context+"اندازهٔ پاسخ از "+limit+" بایت بیشتر است.";
     Check.That(resp.ContentLength<=limit,large);
     using(var s=resp.GetResponseStream())using(var m=new MemoryStream()){
      byte[] part=new byte[8192];int count;
      while((count=s.Read(part,0,part.Length))>0){Check.That(m.Length+count<=limit,large);m.Write(part,0,count);}
      Check.That(m.Length>0,context+"پاسخ خالی است.");
      // Only trust the UID confirmed in the same authenticated download as this image.
      if(action=="image"&&order!=null&&!order.lab&&order.protocol==Check.Six&&AgentService.Trusted(t.origin))
       order.eraseCheckedUid=resp.Headers["X-HN-Unregistered-Uid"];
      if(action=="image"&&t.lab&&order!=null&&order.lab&&order.protocol==Check.Six&&AgentService.Trusted(t.origin))
       order.labEraseCheckedUid=resp.Headers["X-HN-Lab-Erase-Uid"];
      return m.ToArray();
     }
    }
   }catch(WebException e){
    using(var resp=e.Response as HttpWebResponse){
     if(resp!=null){
      int status=(int)resp.StatusCode;
      if(native213&&action=="status213"&&(status==401||status==403))throw new UnauthorizedAccessException();
      if(status==409&&action=="image"&&t.lab&&AgentService.Trusted(t.origin))
       throw new InvalidDataException(stage+LabStop(resp.Headers["X-HN-Lab-Stop"],resp.Headers["X-HN-Lab-Serial"]));
      throw new InvalidDataException(stage+"HTTP "+status+" · "+HttpError(status));
     }
    }
    throw new InvalidDataException(stage+ConnectionError(e.Status));
   }catch(IOException){throw new InvalidDataException(stage+"ارسال یا دریافت داده کامل نشد.");}
  }
 }
 T ReadJson<T>(string action,string uid,string code){
  var data=Send(action,uid,code,native213&&action=="prepare213"?160000:8192);
  try{
   return json.Deserialize<T>(new UTF8Encoding(false,true).GetString(data));
  }catch(ArgumentException){}catch(InvalidOperationException){}catch(FormatException){}
  throw new InvalidDataException(RequestStage(action)+" · پاسخ JSON معتبر نیست.");
 }
 internal sealed class Returned { public bool returned {get;set;} public string body {get;set;} }
 internal bool WasReturned(string uid){
  var result=ReadJson<Returned>("returned",uid,"");
  return result!=null&&result.returned&&result.body==t.body;
 }
 public Order Inspect(){
  order=ReadJson<Order>("inspect","","");
  Check.That(order!=null&&order.body==t.body&&order.protocol==t.protocol&&Check.Valid(order)&&Regex.IsMatch(order.sha256??"",@"\A[0-9a-f]{64}\z"),"مشخصات سفارش ناقص است.");
  Check.That(order.lab==t.lab&&(!t.lab||(order.protocol==Check.Six&&order.serial.StartsWith("99"))),"نوع مجوز آزمایش و تولید مطابقت ندارد.");
  // The target comes from a successful ticket inspection at the trusted site,
  // never from the browser, a file, or the user's model selection.
  if(AgentService.Trusted(t.origin))order.stationApproval=Link.ModelGrant(order);
  return order;
 }
 internal sealed class FailedDownload { public bool reported {get;set;} public string body {get;set;} }
 internal void FetchFailed(){
  var response=ReadJson<FailedDownload>("fetch-failed","","");
  Check.That(response!=null&&response.reported&&response.body==t.body,"نتیجهٔ دریافت فایل تأیید نشد.");
 }
 public void Failed(){Send("failed","","",8192);}
 public byte[] Fetch(string uid){return Send("image",uid,"",10485760);}
 public Receipt Record(string uid,string code){return ReadJson<Receipt>("complete",uid,code);}
}
public class Session {
 readonly IHost host;readonly IBoard board;
 public readonly Order order;public string uid,code,expectedUid,activation;public bool awaiting,done;
 public Session(IHost h,IBoard b):this(h.Inspect(),h,b){}
 public Session(Order o,IHost h,IBoard b){host=h;board=b;order=o;}
 internal bool resetUnconfirmed;
 string eraseUid;
 internal void SelectMemoryMode(bool erase,string confirmedUid){
  Check.That(!awaiting&&!done&&confirmedUid!=null&&expectedUid==confirmedUid,"برد تأیید نشده است.");
  eraseUid=erase?confirmedUid:null;
 }
 public void ReportFailure(){
  var srv=host as Server;
  if(srv!=null&&!awaiting&&!done)try{srv.Failed();}catch(WebException){}catch(InvalidDataException){}
 }
 public void Run(Action<int,string> progress,Action checkpoint=null){
  Check.That(!done,"این نوبت به پایان رسیده است.");
  bool liveRun=!awaiting;
  if(liveRun){
   string eraseOnce=eraseUid;eraseUid=null;
   progress(0,"شناسایی تراشه");var current=board.Identify();
   Check.That((expectedUid==null||expectedUid==current)&&(uid==null||uid==current),"برد تغییر کرده است. اتصال را دوباره بررسی کنید.");uid=current;
   progress(1,"دریافت و بررسی فایل HEX");byte[] data=host.Fetch(uid),image=Check.Image(data,order.sha256,order.protocol==Check.Six?0xe000:0xf000);
   try{
   progress(2,eraseOnce!=null?"پاک‌کردن کامل، پروگرام و تطبیق حافظه":"پروگرام و تطبیق با حفظ اطلاعات");
   if(eraseOnce!=null){
    Check.That(board is Link&&eraseOnce==uid,"برد تغییر کرده است. پاک‌کردن لغو شد.");
    ((Link)board).ProgramOrVerify(data,image,uid,eraseOnce);
   }else board.ProgramOrVerify(data,image,uid);
   }finally{if(!Object.ReferenceEquals(data,Simulation.Sample))Array.Clear(data,0,data.Length);Array.Clear(image,0,image.Length);}
   progress(3,"بررسی و ثبت سریال دستگاه روی برد");
   string first=board.Exchange(order.serial,uid,false);Check.Match(order,uid,first);
   progress(4,"کد ده‌رقمی دریافت شد. در حال بازخوانی پس از راه‌اندازی…");
   string second=board.Exchange(order.serial,uid,true);
   Check.That(first==second&&board.Identify()==uid,"نتیجه پس از راه‌اندازی تغییر کرد.");code=second;awaiting=true;
  }
  if(checkpoint!=null)checkpoint();
  progress(5,"ارسال کد ده‌رقمی به هم‌نفس و انتظار برای رسید");
  var r=host.Record(uid,code);Check.That(r!=null&&r.recorded&&r.body==order.body&&r.code==code,"رسید هم‌نفس با برد مطابقت ندارد.");
  Check.That(order.lab==r.lab&&(!r.lab||Regex.IsMatch(r.activation??"",@"\A[0-9]{5}\z")),"رسید آزمایش معتبر نیست.");
  if(order.lab)activation=r.activation;
  done=true;awaiting=false;
#if !BENCH_READBACK
  // Offline/retried receipts must never start a board connected later.
  var link=board as Link;
  if(liveRun && link!=null && order.protocol==Check.Six &&
     order.board=="SOSHYA STM32F030C8" &&
     ((order.stationApproval!=null&&Link.Allowed(order))||
      Regex.IsMatch(order.model??"",@"(?:^|\s)SA10\z",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant))){
   try{link.StartApplication(uid);}
   catch(Exception){resetUnconfirmed=true;} // The server already recorded this job.
  }
#endif
  progress(6,"ثبت نهایی");
 }
}
}
