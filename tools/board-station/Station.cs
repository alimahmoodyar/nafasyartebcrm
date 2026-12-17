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
public class Ticket {public string secret,body,origin,protocol;}
public class Order {public string body,model,board,serial,version,sha256,protocol;}
public class Receipt {public string code,body; public bool recorded;}
public static class Check {
 public const string Protocol="HN-SWD-1";
 public static void That(bool b,string error){if(!b)throw new InvalidDataException(error);}
 public static string Hex(byte[] b){return BitConverter.ToString(b).Replace("-","").ToLowerInvariant();}
 public static string Hash(byte[] bytes){using(var h=SHA256.Create())return Hex(h.ComputeHash(bytes));}
 public static void Match(Order order,string uid,string code){
  const string msg="کد برگشتی با تراشه و شماره رزرو هماهنگ نیست.";
  That(Regex.IsMatch(uid,@"\A[a-f0-9]{24}\z")&&uid.Trim('0').Length>0&&uid.Trim('f').Length>0,msg);
  That(Regex.IsMatch(code??"", @"\A[0-9]{10}\z")&&code.Substring(0,5)==order.serial,msg);
  int tail=0,sum=0;
  for(int i=0;i<24;i+=2)tail=(tail*256+Convert.ToByte(uid.Substring(i,2),16))%10000;
  for(int i=0;i<10;i++)sum+=(code[i]-'0')*(i%2==0?3:1);
  That(code.Substring(5,4)==tail.ToString("D4")&&sum%10==0,msg);
 }
 // Map the Intel HEX without ever modifying any record. The final four pages are persistent settings.
 public static byte[] Image(byte[] data,string expected){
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
     That(n>0&&pos>=0&&pos+n<=image.Length&&off+n<=65536,"آدرس خارج از بخش برنامه یا روی تنظیمات برد است.");
     for(int i=0;i<n;i++){That(!used[pos+i],bad);used[pos+i]=true;image[pos+i]=b[i+4];}
    }else if(kind==1&&n==0)end=true;
    else if(kind==4&&n==2)addr=(b[4]*256L+b[5])*65536;
    else if(kind==5&&n==4){long entry=b[4]*16777216L+b[5]*65536+b[6]*256+b[7];That(entry>=0x8000000&&entry<0x800f000,bad);}
    else throw new InvalidDataException(bad);
   }
  }
  long sp=BitConverter.ToUInt32(image,0),pc=BitConverter.ToUInt32(image,4);
  That(end&&used.Take(8).All(x=>x)&&sp>0x20000000&&sp<=0x20001fc0&&sp%8==0&&pc%2==1&&pc>=0x8000009&&pc<0x800f000&&used[pc-0x8000001],bad);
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
 public Server(Ticket sample,int testPort){
  t=sample;t.origin="http://127.0.0.1:"+testPort;
 }
#endif
 public Server(string path){
  Check.That(new FileInfo(path).Length<=4096,"اندازهٔ مجوز نامعتبر است.");
  t=json.Deserialize<Ticket>(File.ReadAllText(path));
  Check.That(t!=null&&t.protocol==Check.Protocol&&Regex.IsMatch(t.secret??"",@"\A[a-f0-9]{64}\z")&&
    !String.IsNullOrEmpty(t.body)&&t.body.Length<=100&&
    (t.origin=="https://newcrm.nafasyar.com"||t.origin=="https://nafasyar-trace.dr-aliebrahimi1368.chatgpt.site"),"مجوز متعلق به هم‌نفس نیست.");
 }
 byte[] Send(string action,string uid,string code,int limit){
  var req=(HttpWebRequest)WebRequest.Create(t.origin+"/api/board-station");
  req.Method="POST";req.Timeout=15000;req.ReadWriteTimeout=15000;req.AllowAutoRedirect=false;
  req.ContentType="application/json";req.Headers["Authorization"]="Bearer "+t.secret;
  var bytes=Encoding.UTF8.GetBytes(json.Serialize(new {action,body=t.body,uid,code,sha256=order==null?"":order.sha256}));
  try{
   using(var output=req.GetRequestStream())output.Write(bytes,0,bytes.Length);
   using(var resp=(HttpWebResponse)req.GetResponse()){
    Check.That(resp.StatusCode==HttpStatusCode.OK&&resp.ContentLength<=limit&&
     resp.ContentType.StartsWith(action=="image"?"application/octet-stream":"application/json"),"پاسخ ایستگاه معتبر نیست.");
    using(var s=resp.GetResponseStream())using(var m=new MemoryStream()){
     byte[] part=new byte[8192];int count;
     while((count=s.Read(part,0,part.Length))>0){Check.That(m.Length+count<=limit,"فایل بزرگ است.");m.Write(part,0,count);}
     return m.ToArray();
    }
   }
  }catch(WebException e){
   using(var resp=e.Response as HttpWebResponse){
    if(resp!=null&&(int)resp.StatusCode==403)throw new InvalidDataException("مجوز یا دسترسی سایت را بررسی کنید.");
    if(resp!=null&&(int)resp.StatusCode==409)throw new InvalidDataException("سفارش با برد هم‌خوان نیست یا قبلاً ثبت شده است. نتیجه را بررسی کنید.");
   }
   throw new InvalidDataException("ارتباط با هم‌نفس برقرار نشد. ثبت نتیجه را بررسی کنید.");
  }
 }
 public Order Inspect(){
  order=json.Deserialize<Order>(Encoding.UTF8.GetString(Send("inspect","","",8192)));
  Check.That(order!=null&&order.body==t.body&&order.protocol==Check.Protocol&&Regex.IsMatch(order.serial??"",@"\A[0-9]{5}\z")&&Regex.IsMatch(order.sha256??"",@"\A[0-9a-f]{64}\z"),"مشخصات سفارش ناقص است.");
  return order;
 }
 public void Failed(){Send("failed","","",8192);}
 public byte[] Fetch(string uid){return Send("image",uid,"",10485760);}
 public Receipt Record(string uid,string code){return json.Deserialize<Receipt>(Encoding.UTF8.GetString(Send("complete",uid,code,8192)));}
}
public class Session {
 readonly IHost host;readonly IBoard board;
 public readonly Order order;public string uid,code,expectedUid;public bool awaiting,done;
 public Session(IHost h,IBoard b):this(h.Inspect(),h,b){}
 public Session(Order o,IHost h,IBoard b){host=h;board=b;order=o;}
 public void ReportFailure(){
  var srv=host as Server;
  if(srv!=null&&!awaiting&&!done)try{srv.Failed();}catch(WebException){}catch(InvalidDataException){}
 }
 public void Run(Action<int,string> progress){
  Check.That(!done,"این نوبت به پایان رسیده است.");
  if(!awaiting){
   progress(0,"شناسایی تراشه");var current=board.Identify();
   Check.That((expectedUid==null||expectedUid==current)&&(uid==null||uid==current),"برد تغییر کرده است. اتصال را دوباره بررسی کنید.");uid=current;
   progress(1,"دریافت و بررسی فایل HEX");byte[] data=host.Fetch(uid),image=Check.Image(data,order.sha256);
   progress(2,"پروگرام و تطبیق حافظه");board.ProgramOrVerify(data,image,uid);
   progress(3,"بررسی و ثبت سریال پنج‌رقمی روی برد");
   string first=board.Exchange(order.serial,uid,false);Check.Match(order,uid,first);
   progress(4,"کد ده‌رقمی دریافت شد. در حال بازخوانی پس از راه‌اندازی…");
   string second=board.Exchange(order.serial,uid,true);
   Check.That(first==second&&board.Identify()==uid,"نتیجه پس از راه‌اندازی تغییر کرد.");code=second;awaiting=true;
  }
  progress(5,"ارسال کد ده‌رقمی به هم‌نفس و انتظار برای رسید");
  var r=host.Record(uid,code);Check.That(r!=null&&r.recorded&&r.body==order.body&&r.code==code,"رسید هم‌نفس با برد مطابقت ندارد.");
  done=true;awaiting=false;progress(6,"ثبت نهایی");
 }
}
}
