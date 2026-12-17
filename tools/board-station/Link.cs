using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Text;
using System.Threading;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Management;
namespace HamNafas {
public sealed class Connection {
 public string tool="در حال بررسی",probe="در انتظار بررسی",board="در انتظار پروگرامر",uid,advice;
 public bool toolReady,probeReady;
}
#if BENCH_READBACK && !STATION_TEST
#error BENCH_READBACK requires an isolated test client
#endif
public sealed class Link:IBoard {
 static readonly string bundle=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ST-2.24");
 static readonly string local=Path.Combine(bundle,"bin","STM32_Programmer_CLI.exe");
 public static readonly string Driver=Path.Combine(bundle,"driver","stlink_dbg_winusb.inf");
 public static readonly string Cli=File.Exists(local)?local:Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"STMicroelectronics","STM32Cube","STM32CubeProgrammer","bin","STM32_Programmer_CLI.exe");
 // Only tested HN-SWD-1 releases may be enabled in a production build.
 static readonly string[] approvedHashes=ReadApprovals();
 static string[] ReadApprovals(){
  using(var r=new StreamReader(typeof(Link).Assembly.GetManifestResourceStream("reviewed.txt")))
   return r.ReadToEnd().Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries);
 }
 public static bool Approved(string hash){return approvedHashes.Contains(hash);}
 public static bool HasReleases{get{return approvedHashes.Length>0;}}
 bool checking;
 // A USB match can explain a missing driver, but only the ST CLI may confirm a probe.
 static string UsbHint(){
  try{
   using(var q=new ManagementObjectSearcher("SELECT DeviceID,ConfigManagerErrorCode FROM Win32_PnPEntity WHERE DeviceID LIKE 'USB%VID_0483&PID_3748%'")){
    q.Options.Timeout=TimeSpan.FromSeconds(3);
    using(var devices=q.Get())foreach(ManagementObject d in devices){
     using(d)return Convert.ToInt32(d["ConfigManagerErrorCode"])==0?"در USB دیده شد":"درایور USB را بررسی کنید";
    }
   }
  }catch(Exception){}
  return "اتصال تأیید نشد";
 }
 public static Connection Inspect(Action<Connection> update){
  return Inspect(File.Exists(Cli),UsbHint,update);
 }
 internal static Connection Inspect(bool installed,Func<string> usb,Action<Connection> update){
  var status=new Connection{toolReady=installed,tool=installed?"نصب است":"پیدا نشد"};
  var link=new Link{checking=true};
  if(!installed){
   status.probe=usb();status.advice="ابتدا STM32CubeProgrammer و درایور ST-LINK را نصب کنید. سپس بررسی دوباره را بزنید.";
   return status;
  }
  try{
   status.probe="جست‌وجو در USB…";update(status);
   link.Discover();
   status.probeReady=true;status.probe="شناسایی شد";status.board="خواندن تراشه…";update(status);
   status.uid=link.ReadChip();
   status.board="تراشه شناسایی شد · "+status.uid.Substring(18);
  }catch(InvalidDataException e){status.advice=e.Message;}
   catch(Exception){
    status.advice=status.probeReady?"پروگرامر شناسایی شد ولی برد پاسخ نداد. تغذیه، اتصال SWD و باز نبودن برنامهٔ دیگر را بررسی کنید.":
     "ارتباط با ST-LINK برقرار نشد. کابل USB، درایور و باز نبودن برنامهٔ دیگر را بررسی کنید.";
   }
  if(!status.probeReady)status.probe=usb();
  if(status.probeReady&&status.uid==null)status.board="شناسایی نشد";
  return status;
 }
 readonly Order order;
 string probe,chip;
 bool existing,verified;
 const uint Box=0x20001fc0,Record=0x0800ffe0;
 const string Trigger="-w32 0x20001FC0 0x31514E48";
 public Link(){} // connection test only
 public Link(Order job){
  Check.That(job!=null && job.protocol==Check.Protocol && Regex.IsMatch(job.serial??"", @"\A[0-9]{5}\z")
    && job.serial!="00000" && !String.IsNullOrWhiteSpace(job.model) && !String.IsNullOrWhiteSpace(job.board),
    "مشخصات سفارش یا سریال برد معتبر نیست.");
  order=job;
 }
 public static void ConfirmRelease(string digest){Check.That(Approved(digest),"فایل این سفارش برای پروگرام تأیید نشده است.");}
 sealed class Missing:IOException{}
 sealed class Uncertain:IOException{}
#if STATION_TEST
 internal static Func<string,string> Emulator;
 internal static string TestImage;
#if BENCH_READBACK
 internal static string PinnedFixture;
#endif
#endif
 string Run(string args){
  string output;int status;
#if STATION_TEST
  if(Emulator!=null){
   output=Emulator(args);
   status=output.StartsWith("RC1 ")?1:0;
   if(status!=0)output=output.Substring(4).Replace("|","\n");
  }else
#endif
  {
   Check.That(File.Exists(Cli),"ابزار STM32CubeProgrammer روی این رایانه پیدا نشد.");
   Thread.Sleep(120);
   var start=new ProcessStartInfo(Cli,args){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true,WorkingDirectory=Path.GetDirectoryName(Cli)};
   using(var p=Process.Start(start)){
    var a=p.StandardOutput.ReadToEndAsync();var b=p.StandardError.ReadToEndAsync();
    if(!p.WaitForExit(checking?8000:45000)){p.Kill();throw new InvalidDataException("زمان پاسخ تمام شد. وضعیت اتصال را بررسی کنید.");}
    output=a.Result+"\n"+b.Result;status=p.ExitCode;
   }
  }
  if(status==0&&!Regex.IsMatch(output,@"(?im)\berror\s*[:(]|failed|no (debug probe|st-link) detected"))return output;
  if(args=="-l st-link" || (Regex.IsMatch(output,@"(?i)no (debug probe|st-link) detected|DEV_NO_STLINK|DEV_CONNECT_ERR")
    && !Regex.IsMatch(output,@"(?i)device\s+ID|download|memory programming|reset is performed|verifying|writing|erase")))
   throw new Missing();
  Check.That(!Regex.IsMatch(output,@"(?i)invalid device|wrong device|unsupported|invalid address|protection|unknown command")
    && (!Regex.IsMatch(output,@"(?i)device\s+ID\s*:")||CorrectModel(output)),"نوع برد یا سطح دسترسی حافظه را بررسی کنید.");
  if(args.Contains(" -u "))throw new IOException();
  // A fast MCU can consume a RAM command before the CLI compares it.
  // Never infer success from a CLI diagnostic. Require independent readback.
  if(args.Contains(" -w32 ")||args.EndsWith(" -rst"))throw new Uncertain();
  throw new InvalidDataException("نوشتن یا تأیید فایل ناموفق بود. سفارش را بررسی کنید.");
 }
 static bool CorrectModel(string s){return Regex.IsMatch(s,@"(?i)device\s+ID\s*:\s*0x0*440\b");}
 void Discover(){
  var listing=Run("-l st-link");
  var ids=Regex.Matches(listing,@"(?im)^\s*ST-LINK\s+SN\s*:\s*([0-9a-f]{8,48})\s*$");
  if(ids.Count==0)throw new Missing();
  Check.That(ids.Count==1&&Regex.Matches(listing,@"(?i)ST-Link Probe \d+").Count<=1,"فقط یک پروگرامر متصل کنید.");
  string sn=ids[0].Groups[1].Value;
  Check.That(probe==null||probe==sn,"پروگرامر تغییر کرده است.");probe=sn;
 }
 string Command(string cmd){
  bool flash=cmd.StartsWith("-w "),read=cmd.StartsWith("-u ");
  var watch=Stopwatch.StartNew();
  for(int n=0;;n++){
   try{
    if(cmd==""||n>=2){
     Discover();
     if(cmd=="")return "";
     if(!read)Same();
    }
    Check.That(probe!=null,"پروگرامر شناسایی نشده است.");
    var s=Run("-c port=SWD sn="+probe+" mode="+(flash?"NORMAL ":"HOTPLUG ")+cmd);
    Check.That(CorrectModel(s),"شناسهٔ تراشه پشتیبانی نمی‌شود.");return s;
   }catch(Missing){
    if(checking)throw;
    if(flash||n>=11||(n>=3&&watch.ElapsedMilliseconds>45000))
     throw new InvalidDataException("اتصال پروگرامر برقرار نشد. کابل را بررسی و همین سفارش را دوباره باز کنید.");
    Thread.Sleep(Math.Min(2400,(n+1)*500));
   }
  }
 }
 byte[] Read(uint addr,int size){
  for(int n=0;;n++){
   string path=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N")+".bin");
   try{
    Command(String.Format("-u 0x{0:X8} 0x{1:X} \"{2}\"",addr,size,path));
    var data=File.ReadAllBytes(path);
    if(data.Length==size)return data;
   }catch(IOException){if(checking)throw;}
   finally{if(File.Exists(path))File.Delete(path);}
   if(n==4)throw new InvalidDataException("بازخوانی برد ناقص بود. اتصال را بررسی کنید.");
   Thread.Sleep((n+1)*350);
  }
 }
 string Identity(){
  var value=Check.Hex(Read(0x1ffff7ac,12));
  Check.That(value.Trim('0').Length>0&&value.Trim('f').Length>0&&(chip==null||value==chip),"برد تغییر کرده یا شناسهٔ آن معتبر نیست.");
#if STATION_TEST && BENCH_READBACK
  Check.That(PinnedFixture!=null&&Check.Hash(Enumerable.Range(0,12).Select(i=>Convert.ToByte(value.Substring(i*2,2),16)).ToArray())==PinnedFixture,"Wrong test fixture");
#endif
  return value;
 }
 void Same(){Check.That(chip!=null&&Identity()==chip,"برد تغییر کرده است.");}
 public string Identify(){
  Command("");
  return ReadChip();
 }
 string ReadChip(){
  Check.That(BitConverter.ToUInt16(Read(0x1ffff7cc,2),0)==64,"ظرفیت تراشه با مدل برد یکسان نیست.");
  return chip=Identity();
 }
 static uint Word(byte[] b,int offset){return BitConverter.ToUInt32(b,offset);}
 byte[] lastReply;
 void Restart(){
  for(int i=0;i<3;i++){
   Same();
   bool ack=true;
   try{Command("-rst");}catch(Uncertain){ack=false;}
   Thread.Sleep(600);
   Same();
   var box=Read(Box,64);
   bool cleared=Word(box,16)==0x31444e48&&box.Take(16).Concat(box.Skip(20)).All(x=>x==0);
   if(cleared&&(ack||lastReply!=null))return;
   if(ack||(lastReply!=null&&!lastReply.SequenceEqual(box)))break;
   Thread.Sleep(750);
  }
  throw new InvalidDataException("راه‌اندازی مجدد و آمادگی برد تأیید نشد.");
 }
 string ValidateRecord(byte[] b){
  Check.That(b[0]=='H'&&b[1]=='N'&&b[2]==1&&b[3]==0&&b[14]=='O'&&b[15]=='K',"سابقهٔ سریال روی برد ناقص است.");
  string code=Encoding.ASCII.GetString(b,4,10);
  Check.Match(order,chip,code);return code;
 }
 public void ProgramOrVerify(byte[] file,byte[] image,string uid){
  verified=false;lastReply=null;
  Check.That(order!=null&&chip==uid,"سفارش و برد را بررسی کنید.");
#if BENCH_READBACK
  Check.That(PinnedFixture!=null&&TestImage==order.sha256,"Wrong bench order");
#elif STATION_TEST
  Check.That(TestImage==order.sha256&&Emulator!=null,"Not a test image");
#else
  ConfirmRelease(order.sha256);
#endif
  Check.That(Check.Hash(file)==order.sha256&&image.Length==0xf000,"فایل سفارش تغییر کرده است.");
  Same();var before=Read(0x08000000,65536);
  byte[] record=before.Skip(65504).Take(16).ToArray();
  existing=record.Any(x=>x!=255);
#if STATION_TEST && BENCH_READBACK
  Check.That(existing,"Hardware test requires an existing record");
#endif
  if(existing)ValidateRecord(record);
#if !BENCH_READBACK
  if(before.All(x=>x==255)){
   string fn=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N")+".hex");
   try{
    using(var handle=new FileStream(fn,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.Read)){
     handle.Write(file,0,file.Length);handle.Flush(true);Same();
     Command("-w \""+fn+"\" -v");
    }
   }finally{if(File.Exists(fn))File.Delete(fn);}
   Same();before=Read(0x08000000,65536);
  }
#endif
  Check.That(before.Take(image.Length).SequenceEqual(image)&&before.Skip(image.Length).Take(4064).All(x=>x==255)
   &&before.Skip(65504).Take(16).SequenceEqual(record)&&before.Skip(65520).All(x=>x==255),
   "محتوای برد با سفارش تطبیق ندارد. حافظه پاک نشد.");
  Restart();verified=true;
 }
 bool VolatileCommand(string cmd,bool isRead){
  try{Command(cmd);return true;}
  catch(Uncertain){
   Check.That(isRead||cmd==Trigger,"ثبت سریال تأیید نشد. همین سفارش را دوباره بررسی کنید.");
   return false;
  }
 }
 public string Exchange(string serial,string uid,bool readOnly){
  Check.That(verified&&uid==chip&&serial==order.serial,"سریال، برد یا فایل تأیید نشده است.");
  Same();if(readOnly)Restart();
  bool read=existing||readOnly;
#if BENCH_READBACK
  Check.That(read,"Readback only");
#endif
  for(int attempt=0;attempt<(read?4:1);attempt++){
   if(attempt>0){
    Thread.Sleep(500*attempt);Same();
    var idle=Read(Box,64);
    Check.That(Word(idle,0)==0&&Word(idle,16)==0x31444e48&&idle.Skip(32).All(b=>b==0),"نتیجهٔ درخواست قبلی نامشخص است.");
   }
   byte[] token=new byte[4];
   using(var random=RandomNumberGenerator.Create())do{random.GetBytes(token);}while(Word(token,0)==0);
   uint nonce=Word(token,0),operation=read?2u:1u;
   var payload=String.Format("-w32 0x20001FC4 0x{0:X8} 0x{1:X8} 0x{2:X8}",nonce,UInt32.Parse(serial),operation);
   bool sent=VolatileCommand(payload,read);
   var request=Read(Box,20);
   if(!sent&&Word(request,4)!=nonce)continue;
   Check.That(Word(request,0)==0&&Word(request,4)==nonce&&Word(request,8)==UInt32.Parse(serial)&&
    Word(request,12)==operation&&Word(request,16)==0x31444e48,"درخواست در حافظهٔ موقت تأیید نشد.");
   Same();
   bool ack=VolatileCommand(Trigger,read);
   for(int poll=0;poll<4;poll++){
    Thread.Sleep(200);
    var box=Read(Box,64);
    if(!ack&&read&&Word(box,0)==0&&box.Skip(32).All(b=>b==0))break;
    if(Word(box,32)!=0x31524e48||Word(box,36)!=nonce)continue;
    Check.That(box.Take(20).SequenceEqual(request)&&box[40]==1&&Check.Hex(box.Skip(52).ToArray())==uid,"برد این درخواست را تأیید نکرد.");
    string code=Encoding.ASCII.GetString(box,42,10);
    Check.Match(order,uid,code);
    Check.That(ValidateRecord(Read(Record,16))==code,"کد در حافظهٔ دائمی تأیید نشد.");
    lastReply=box;existing=true;return code;
   }
  }
  throw new InvalidDataException("پاسخ تازهٔ برد تأیید نشد. وضعیت همین سفارش را بررسی کنید.");
 }
}
public class Simulation:IBoard,IHost {
 public const string Id="0102030405060708090a0b0c", Code="0000105088";
 public static readonly byte[] Sample=Encoding.ASCII.GetBytes(":020000040800F2\n:0A000000C01F0020090000080000E6\n:00000001FF\n");
 public string fault="";public int writes,records;public string Identify(){return Id;}
 public Order Inspect(){return new Order{body="DEMO-14050925-0001",serial="00001",model="SOSHYA",board="STM32F030C8",version="DEMO",protocol=Check.Protocol,sha256=Check.Hash(Sample)};}
 public byte[] Fetch(string id){return fault=="bad image"?new byte[2]:Sample;}
 public void ProgramOrVerify(byte[] file,byte[] image,string uid){writes++;Check.That(image.Length==0xf000&&uid==Id,"bad image");}
 public string Exchange(string serial,string uid,bool readOnly){return fault=="mismatch"&&readOnly?"9999999999":Code;}
 public Receipt Record(string id,string code){records++;Check.That(fault!="offline","قطع ارتباط آزمایشی");return new Receipt{body=Inspect().body,recorded=true,code=code};}
}
}
