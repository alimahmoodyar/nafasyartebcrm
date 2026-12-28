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
 public bool toolReady,probeReady,swdReported;
 public int swdKHz;
}
#if BENCH_READBACK && !STATION_TEST
#error BENCH_READBACK requires an isolated test client
#endif
public sealed class Link:IBoard {
 static readonly string bundle=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ST-2.24");
 static readonly string local=Path.Combine(bundle,"bin","STM32_Programmer_CLI.exe");
 public static readonly string Driver=Path.Combine(bundle,"driver","stlink_dbg_winusb.inf");
 public static readonly string Cli=File.Exists(local)?local:Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"STMicroelectronics","STM32Cube","STM32CubeProgrammer","bin","STM32_Programmer_CLI.exe");
 // Legacy, pinned releases are still valid for their original channel.
 static readonly string[] approvedHashes=ReadApprovals();
 static string[] ReadApprovals(){
  using(var r=new StreamReader(typeof(Link).Assembly.GetManifestResourceStream("reviewed.txt")))
   return r.ReadToEnd().Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries);
 }
 public static bool Approved(string hash){return approvedHashes.Contains(hash);}
 // Only issued by Server.Inspect after the trusted site validates the ticket.
 // Production orders carry the model alone. Trials include the product name.
 internal static string ModelGrant(Order o){
  if(o==null||o.protocol!=Check.Six||o.board!="SOSHYA STM32F030C8"||
     String.IsNullOrWhiteSpace(o.target)||o.target.Length>160||o.target.Trim()!=o.target||
     o.target.Any(Char.IsControl)||String.IsNullOrWhiteSpace(o.model))return null;
  if(!String.Equals(o.model,o.target,StringComparison.OrdinalIgnoreCase)&&
     !(o.lab&&o.model.EndsWith(" "+o.target,StringComparison.OrdinalIgnoreCase)))return null;
  return (o.lab?"lab:":"production:")+o.target+":"+o.sha256;
 }
 public static bool Allowed(Order o){
  if(o==null||!Regex.IsMatch(o.sha256??"",@"\A[a-f0-9]{64}\z"))return false;
  if(o.stationApproval!=null)return o.stationApproval==ModelGrant(o);
  return Approved((o.lab?"lab:":"")+o.sha256);
 }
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
  return InspectTarget(installed,usb,update,false);
 }
 internal static Connection InspectOxygen(bool managed=false){
  return InspectTarget(File.Exists(Cli),UsbHint,x=>{},true,managed);
 }
 internal static Connection InspectTarget(bool installed,Func<string> usb,Action<Connection> update,bool oxygen,bool managed=false){
  var status=new Connection{toolReady=installed,tool=installed?"نصب است":"پیدا نشد"};
  var link=new Link{checking=true,k6=oxygen&&managed};
  if(!installed){
   status.probe=usb();status.advice="ابتدا STM32CubeProgrammer و درایور ST-LINK را نصب کنید. سپس بررسی دوباره را بزنید.";
   return status;
  }
  try{
   status.probe="جست‌وجو در USB…";update(status);
   link.Discover();
   status.probeReady=true;status.probe="شناسایی شد";status.board="خواندن تراشه…";update(status);
   status.uid=link.Detect(oxygen);
   status.swdReported=link.reported>0;
   status.swdKHz=status.swdReported?link.reported:link.rate;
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
 const uint Box=0x20001fc0;
 bool Six {get{return order.protocol==Check.Six;}}
 uint Record {get{return Six?0x0800efe0u:0x0800ffe0u;}}
 uint Ready {get{return Six?0x32444e48u:0x31444e48u;}}
 string Trigger {get{return Six?"-w32 0x20001FC0 0x32514E48":"-w32 0x20001FC0 0x31514E48";}}
 public Link(){} // connection test only
 public Link(Order job){
  Check.That(Check.Valid(job) && !String.IsNullOrWhiteSpace(job.model) && !String.IsNullOrWhiteSpace(job.board),
    "مشخصات سفارش یا سریال برد معتبر نیست.");
  order=job;
 }
 public static void ConfirmRelease(string digest){Check.That(Approved(digest),"فایل این سفارش برای پروگرام تأیید نشده است.");}
 sealed class Missing:IOException{public bool selector;}
 sealed class Uncertain:IOException{}
#if STATION_TEST
 internal static Func<string,string> Emulator;
 internal static string TestImage;
#if BENCH_READBACK
 internal static string PinnedFixture;
#endif
#endif
 static string WorkArea(){
#if STATION_TEST
  return Path.GetTempPath();
#else
  // Only SCM can launch the programming path. Never fall back to user TEMP.
  Check.That(AgentService.PrivateWork!=null,"سرویس ایستگاه در دسترس نیست.");
  return AgentService.PrivateWork;
#endif
 }
 string Run(string args){
  if(search!=null&&search.ElapsedMilliseconds>=Budget)throw new IOException();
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
   start.EnvironmentVariables["TEMP"]=start.EnvironmentVariables["TMP"]=WorkArea();
   using(var p=Process.Start(start)){
    var a=p.StandardOutput.ReadToEndAsync();var b=p.StandardError.ReadToEndAsync();
    int timeout=checking?8000:45000;
    if(search!=null)timeout=(int)Math.Max(1L,Math.Min(3500L,Budget-search.ElapsedMilliseconds));
    if(!p.WaitForExit(timeout)){
     p.Kill();
     if(search!=null&&p.WaitForExit(1000))throw new IOException();
     throw new InvalidDataException("زمان پاسخ تمام شد. وضعیت اتصال را بررسی کنید.");
    }
    output=a.Result+"\n"+b.Result;status=p.ExitCode;
   }
  }
  if(status==0&&!Regex.IsMatch(output,@"(?im)\berror\s*[:(]|failed|no (debug probe|st-link) detected"))return output;
  if(search!=null&&Regex.IsMatch(output,@"(?i)protection|unsupported|invalid address|unknown command|invalid device|wrong device"))
   throw new InvalidDataException("نوع تراشه، حفاظت حافظه یا پشتیبانی ابزار ST را بررسی کنید.");
  if(search!=null&&args.Contains(" sn=")&&Regex.IsMatch(output,@"(?i)invalid (st-link )?(serial number|sn)\b|no st-link with"))
   throw new Missing{selector=true};
  if(args=="-l st-link" || (Regex.IsMatch(output,@"(?i)no (debug probe|st-link) detected|DEV_NO_STLINK|DEV_CONNECT_ERR")
    && !Regex.IsMatch(output,@"(?i)device\s+ID|download|memory programming|reset is performed|verifying|writing|erase")))
   throw new Missing{selector=Regex.IsMatch(output,@"(?i)no (debug probe|st-link) detected|DEV_NO_STLINK")};
  Check.That(!Regex.IsMatch(output,@"(?i)invalid device|wrong device|unsupported|invalid address|protection|unknown command")
    && (!Regex.IsMatch(output,@"(?i)device\s+ID\s*:")||CorrectModel(output)),"نوع برد یا سطح دسترسی حافظه را بررسی کنید.");
  if(args.Contains(" -u "))throw new IOException();
  // A fast MCU can consume a RAM command before the CLI compares it.
  // Never infer success from a CLI diagnostic. Require independent readback.
  if(args.Contains(" -w32 ")||args.EndsWith(" -rst"))throw new Uncertain();
  if(args.EndsWith(" -e all",StringComparison.Ordinal))throw new InvalidDataException("پاک‌کردن کامل فلش ناموفق بود. نوشتن برنامه شروع نشد.");
  throw new InvalidDataException("نوشتن یا تأیید فایل ناموفق بود. سفارش را بررسی کنید.");
 }
 bool k6;
 bool CorrectModel(string s){return Regex.IsMatch(s,k6?@"(?i)device\s+ID\s*:\s*0x0*444\b":@"(?i)device\s+ID\s*:\s*0x0*440\b");}
 // Only a successful read-only handshake may select a speed. Keep that
 // request fixed through erase, program, verification and reset.
 static readonly int[] Rates={4000,1800,950,400,100};
 const long Budget=20000;
 Stopwatch search;
 int rate,reported;
 bool indexed;
 const string SerialLine=@"(?im)^[ \t]*ST-LINK[ \t]+SN[ \t]*:[ \t]*([^\r\n]*?)[ \t]*\r?$";
#if STATION_TEST
 internal static string RateDirectory=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"));
#else
 static string RateDirectory{get{return Path.Combine(WorkArea(),"swd-rate-v1");}}
#endif
 string RatePath{get{return Path.Combine(RateDirectory,Check.Hash(Encoding.UTF8.GetBytes(probe))+".txt");}}
 int Preferred(){
  try{
   int value;
   if(File.Exists(RatePath)&&Int32.TryParse(File.ReadAllText(RatePath),out value)&&Rates.Contains(value))return value;
  }catch(IOException){}catch(UnauthorizedAccessException){}
  return 0;
 }
 void Remember(){
  try{
   Directory.CreateDirectory(RateDirectory);
   File.WriteAllText(RatePath,rate.ToString(System.Globalization.CultureInfo.InvariantCulture));
  }catch(IOException){}catch(UnauthorizedAccessException){}
 }
 void Discover(){
  var listing=Run("-l st-link");
  var ids=Regex.Matches(listing,SerialLine);
  Check.That(ids.Count<=1&&Regex.Matches(listing,@"(?i)ST-Link Probe \d+").Count<=1,"فقط یک پروگرامر متصل کنید.");
  if(ids.Count==0)throw new Missing();
  string sn=ids[0].Groups[1].Value;
  Check.That(Regex.IsMatch(sn,@"\A[A-Za-z0-9][A-Za-z0-9_-]{0,63}\z"),"شناسهٔ پروگرامر معتبر نیست. اتصال و نسخهٔ ST-LINK را بررسی کنید.");
  Check.That(probe==null||probe==sn,"پروگرامر تغییر کرده است.");probe=sn;
 }
 string Detect(bool oxygen){
  bool previous=checking;
  int preferred=Preferred(),attempts=0;
  checking=true;search=Stopwatch.StartNew();
  try{
   foreach(int speed in Rates.OrderByDescending(x=>x==preferred)){
    if(search.ElapsedMilliseconds>=Budget)break;
    if(attempts>0){
     try{Discover();}catch(IOException){throw new InvalidDataException("ارتباط USB با پروگرامر قطع شد. اتصال را دوباره بررسی کنید.");}
    }
    attempts++;rate=speed;reported=0;
    try{
     try{Capacity(oxygen);}
     catch(Missing ex){
      // Some probes expose a short SN that the CLI cannot select by name.
      // An index is allowed only for a single, rechecked, echoing probe.
      if(!ex.selector||indexed||Regex.IsMatch(probe,@"\A[0-9a-fA-F]{8,48}\z"))throw;
      indexed=true;Capacity(oxygen);
     }
     chip=Identity();
     Same();
     if(rate!=preferred)Remember();
     return chip;
    }catch(IOException){} // transport only. Invalid UID, model or size is terminal.
   }
   throw new InvalidDataException("تراشه در "+attempts+" سرعت SWD پاسخ پایدار نداد. تغذیه، زمین مشترک، سیم‌های SWDIO و SWCLK و اتصال کابل را بررسی کنید.");
  }finally{search=null;checking=previous;}
 }
 void Capacity(bool oxygen){
  Check.That(BitConverter.ToUInt16(Read(0x1ffff7cc,2),0)==(oxygen?32:64),
    oxygen?"ظرفیت سنسور باید ۳۲ کیلوبایت باشد.":"ظرفیت برد باید ۶۴ کیلوبایت باشد.");
 }
 string Command(string cmd){
  bool flash=cmd.StartsWith("-w ")||cmd.StartsWith("-e "),read=cmd.StartsWith("-u ");
  var watch=Stopwatch.StartNew();
  for(int n=0;;n++){
   try{
    if(n>=2){
     Discover();
     if(!read)Same();
    }
    Check.That(probe!=null,"پروگرامر شناسایی نشده است.");
    if(indexed&&n<2)Discover();
    Check.That(rate>0,"سرعت اتصال به تراشه تأیید نشده است.");
    string selector=indexed?"index=0":"sn="+probe;
    var s=Run("-c port=SWD "+selector+" freq="+rate+" mode="+(flash?"NORMAL ":"HOTPLUG ")+cmd);
    var echo=Regex.Matches(s,SerialLine);
    Check.That((!indexed&&echo.Count==0)||(echo.Count==1&&echo[0].Groups[1].Value==probe),"شناسهٔ پروگرامر با اتصال اولیه تطبیق ندارد.");
    Check.That(CorrectModel(s),k6?"تراشه با سنسور STM32F030K6 سازگار نیست.":"شناسهٔ تراشه پشتیبانی نمی‌شود.");
    if(search!=null){
     var match=Regex.Match(s,@"(?i)\bSWD\s+freq(?:uency)?\s*:\s*(\d{1,6})\s*kHz\b");
     if(match.Success){
      int value=Int32.Parse(match.Groups[1].Value);
      if(value<=0||(reported!=0&&value!=reported))throw new IOException();
      reported=value;
     }
    }
    return s;
   }catch(Missing){
    if(checking)throw;
    if(indexed&&!read)throw new InvalidDataException("اتصال پروگرامر قطع شد. وضعیت برد را دوباره بررسی کنید.");
    if(flash||n>=11||(n>=3&&watch.ElapsedMilliseconds>45000))
     throw new InvalidDataException("اتصال پروگرامر برقرار نشد. کابل را بررسی و همین سفارش را دوباره باز کنید.");
    Thread.Sleep(Math.Min(2400,(n+1)*500));
   }
  }
 }
 byte[] Read(uint addr,int size){
  for(int n=0;;n++){
   string path=Path.Combine(WorkArea(),Guid.NewGuid().ToString("N")+".bin");
   try{
    Command(String.Format("-u 0x{0:X8} 0x{1:X} \"{2}\"",addr,size,path));
    var data=File.ReadAllBytes(path);
    if(data.Length==size)return data;
    if(search!=null)throw new IOException();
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
  Discover();
  if(chip==null)return Detect(false);
  Capacity(false);Same();return chip;
 }
 internal const string OxygenHash="22694124a1c5f0664da7dccce85337a80edaf6246fd07e0b6f2e27d10a0619ca";
 internal OxygenSession ProgramOxygen(string uid,Func<byte[]> fetch,Action<int> progress,OxygenTask managed=null){
#if STATION_TEST
  Check.That(Emulator!=null,"No hardware in tests");
#endif
  const int limit=0x6000;
  k6=managed!=null;
  bool erase=k6&&managed.op=="reflash";
  Check.That(!erase||(uid!=null&&managed.uid==uid&&managed.eraseUid==uid),"شناسهٔ سنسور با مجوز پاک‌کردن تطبیق ندارد.");
  checking=true; // Never rediscover or retry a write on a different target.
  Discover();
  Check.That(uid!=null,"شناسهٔ سنسور معتبر نیست.");
  chip=uid;
  Detect(true);
  progress(1);
  var file=fetch();
  var image=Check.Image(file,managed==null?OxygenHash:managed.hash,limit).Take(limit).ToArray();
  Check.That((managed==null?file.Length==61317:Check.Hash(image)==managed.image)&&Word(image,0)<=0x20000f00,"فایل سنسور تأیید نشد.");
  var before=Read(0x08000000,32768);
  Same();progress(2);
  if(managed!=null&&!erase){
   // Do not reset a recognized sensor with pending calibration points.
   if(before.Take(limit).SequenceEqual(image)){progress(6);return null;}
   var live=Read(0x20000f00,32);
   Check.That((Word(live,0)!=0x33334f32&&Word(live,0)!=0x32334f32)||Word(live,24)==0,"ثبت موقت باز است. ابتدا وضعیت سه نقطه را بررسی کنید.");
  }
  if(erase||!before.Take(limit).SequenceEqual(image)){
   string fn=Path.Combine(WorkArea(),Guid.NewGuid().ToString("N")+".bin");
   try{
    using(var writer=new FileStream(fn,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     File.SetAttributes(fn,FileAttributes.Temporary|FileAttributes.NotContentIndexed);
     writer.Write(image,0,image.Length);writer.Flush(true);
    }
    using(var hold=new FileStream(fn,FileMode.Open,FileAccess.Read,FileShare.Read)){
     Check.That(File.ReadAllBytes(fn).SequenceEqual(image),"محتوای فایل سنسور تغییر کرده است.");
     if(erase){
      // Only a separate, consumed reflash grant can reach this point.
      // Both the HEX and its full application image have already been checked.
      Discover();Capacity(true);Same();
      Command("-e all");
      Same();before=Read(0x08000000,32768);
      Check.That(before.All(x=>x==255),"پاک‌شدن کامل حافظه تأیید نشد. نوشتن برنامه شروع نشد.");
      Discover();
     }
     Same();Command("-w \""+fn+"\" 0x08000000 -v");
    }
   }finally{if(File.Exists(fn))File.Delete(fn);}
  }
  progress(3);
  var after=Read(0x08000000,32768);
  Same();
  Check.That(after.Take(limit).SequenceEqual(image),"تطبیق حافظهٔ سنسور ناموفق بود.");
  Check.That(after.Skip(limit).SequenceEqual(before.Skip(limit)),"صفحه‌های تنظیمات سنسور تغییر کرده است.");
  progress(4);
  Command("-rst");
  progress(5);
  Thread.Sleep(3000);
  uint previous=0;
  for(int i=0;i<10;i++){
   var frame=Read(0x20000f00,36);
   if(Word(frame,0)==(managed==null?0x32334f32:0x33334f32)&&Word(frame,4)==(managed==null?2:3)&&Check.Hex(frame.Skip(8).Take(12).ToArray())==uid){
    uint seq=Word(frame,32);
    if(seq!=0&&previous!=0&&seq!=previous){
     Same();progress(6);
     if(managed!=null)return null;
     return new OxygenSession(uid,Check.Hash(image),()=>{
      Discover();Same();Command("-rst");Thread.Sleep(3000);Same();
     },()=>new OxygenPort());
    }
    previous=seq;
   }
   Thread.Sleep(350);
  }
  throw new InvalidDataException("فایل تطبیق شد، ولی پاسخ زندهٔ همین سنسور پس از ریست تأیید نشد.");
 }
 static uint Word(byte[] b,int offset){return BitConverter.ToUInt32(b,offset);}
 byte[] lastReply;
 // Called only after the live session's receipt. Never set the factory
 // request word here, and never retry a reset if the reply is lost.
 internal void StartApplication(string uid){
  Check.That(verified && Six && chip==uid && uid!=null,"برد تأیید نشده است.");
  checking=true; // single attempt, including discovery and reads
  try{
   Discover();
   var box=Read(Box,64);
   Check.That(Word(box,0)==0 && Word(box,16)==Ready && Word(box,60)!=0x324e4846u &&
     (retained!=null ? box.Skip(20).All(b=>b==0) :
       lastReply!=null && Word(box,12)==2 && box.SequenceEqual(lastReply)),
     "پاسخ ایستگاه تغییر کرده است.");
   Same();
   Command("-rst");
  }finally{checking=false;}
 }
 void Restart(){
  for(int i=0;i<3;i++){
   Same();
   bool ack=true;
   try{
    if(Six)Command("-w32 0x20001FFC 0x324E4846");
    Command("-rst");
   }catch(Uncertain){ack=false;}
   Thread.Sleep(600);
   Same();
   var box=Read(Box,64);
   bool cleared=Word(box,16)==Ready&&box.Take(16).Concat(box.Skip(20)).All(x=>x==0);
   if(cleared&&(ack||lastReply!=null))return;
   if(ack||(lastReply!=null&&!lastReply.SequenceEqual(box)))break;
   Thread.Sleep(750);
  }
  throw new InvalidDataException("راه‌اندازی مجدد و آمادگی برد تأیید نشد.");
 }
 string ValidateRecord(byte[] b){
  Check.That(b[0]=='H'&&b[1]=='N'&&b[2]==(Six?2:1)&&b[3]==0&&b[14]=='O'&&b[15]=='K',"سابقهٔ سریال روی برد ناقص است.");
  string code=Encoding.ASCII.GetString(b,4,10);
  Check.Match(order,chip,code);return code;
 }
 byte[] retained;
 // Lab replacement still validates the prior record against this chip.
 void ValidatePrevious(byte[] record,bool six){
  Check.That(LooksSerialized(record,0,(byte)(six?2:1))&&record[14]=='O'&&record[15]=='K',"سابقهٔ سریال روی برد ناقص است.");
  string code=Encoding.ASCII.GetString(record,4,10),serial=code.Substring(0,six?6:5);
  Check.Match(new Order{serial=serial,body=serial,protocol=six?Check.Six:Check.Protocol},chip,code);
 }
 public void ProgramOrVerify(byte[] file,byte[] image,string uid){
  ProgramOrVerify(file,image,uid,null);
 }
 internal void ProgramOrVerify(byte[] file,byte[] image,string uid,string eraseOnce){
  verified=false;lastReply=null;retained=null;
  Check.That(order!=null&&chip!=null&&chip==uid&&(eraseOnce==null||eraseOnce==uid),"سفارش و برد را بررسی کنید.");
#if BENCH_READBACK
  Check.That(eraseOnce==null&&PinnedFixture!=null&&TestImage==order.sha256,"Wrong bench order");
#elif STATION_TEST
  Check.That(TestImage==order.sha256&&Emulator!=null,"Not a test image");
#else
  Check.That(Allowed(order),"فایل برای این نوع پروگرام مجاز نیست.");
#endif
  int offset=(int)(Record-0x08000000),limit=Six?0xe000:0xf000;
  Check.That(Check.Image(file,order.sha256,limit).SequenceEqual(image),"فایل سفارش تغییر کرده است.");
  Same();
  bool erase=eraseOnce!=null;
  byte[] before=null;
  existing=false;
  if(erase&&Six&&!order.lab){
   // A previous image can contain any bytes, including incomplete or older
   // serial records. The server authorized this exact chip before delivery.
   Check.That(order.eraseCheckedUid==uid&&uid!=null,"مجوز پاک‌کردن این تراشه از هم‌نفس دریافت نشد. حافظه تغییر نکرد.");
  }else if(erase&&Six&&order.lab&&order.serial.StartsWith("99",StringComparison.Ordinal)&&order.labEraseCheckedUid!=null){
   // A partial record is disposable only for the exact chip cleared by the lab server.
   Check.That(order.labEraseCheckedUid==uid&&uid!=null,"تراشه با مجوز پاک‌کردن آزمایشی مطابقت ندارد. حافظه تغییر نکرد.");
  }else{
   before=Read(0x08000000,65536);
   byte[] record=before.Skip(offset).Take(16).ToArray();
   existing=record.Any(x=>x!=255);
   if(erase&&order.lab&&Six&&order.serial.StartsWith("99",StringComparison.Ordinal)){
    if(LooksSerialized(before,0xffe0,1))ValidatePrevious(before.Skip(0xffe0).Take(16).ToArray(),false);
    else if(existing)ValidatePrevious(record,true);
   }else{
    if(existing)ValidateRecord(record);
    if(Six)Check.That(!LooksSerialized(before,0xffe0,1),"برد از نسل قبلی است. سریال حفظ شد.");
    else Check.That(!LooksSerialized(before,0xefe0,2),"نسل سریال با سفارش سازگار نیست.");
   }
  }
  var target=image.Take(limit).ToArray();
  if(!erase){
   if(!existing)Check.That(before.Skip(limit).All(x=>x==255),"اطلاعات قبلی بدون سریال معتبر پیدا شد. حافظه تغییر نکرد.");
   if(!Six)Check.That(before.Skip(limit).Take(offset-limit).Concat(before.Skip(offset+16)).All(x=>x==255),"تنظیمات این نسل قابل تأیید نیست.");
   if(existing&&Six&&before.Skip(0xf000).Any(x=>x!=255))retained=before.Skip(limit).ToArray();
  }
#if BENCH_READBACK
  Check.That(existing,"Hardware test requires an existing record");
#else
  if(erase||!before.Take(limit).SequenceEqual(target)){
   // Stage and lock the complete application span before any destructive operation.
   // Fresh boards retain the original checked HEX path. On an update use an
   // aligned, FF-padded binary so no stale application tail can survive.
   bool update=!erase&&before.Take(limit).Any(x=>x!=255);
   byte[] payload=update?target:file;
   string fn=Path.Combine(WorkArea(),Guid.NewGuid().ToString("N")+(update?".bin":".hex"));
   try{
    using(var writer=new FileStream(fn,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     File.SetAttributes(fn,FileAttributes.Temporary|FileAttributes.NotContentIndexed);writer.Write(payload,0,payload.Length);writer.Flush();
    }
    using(var handle=new FileStream(fn,FileMode.Open,FileAccess.Read,FileShare.Read)){
     Check.That(File.ReadAllBytes(fn).SequenceEqual(payload),"فایل محلی با سفارش مطابقت ندارد.");
     if(erase){
      Same();Command("-e all");Same();
      before=Read(0x08000000,65536);
      Check.That(before.All(x=>x==255),"پاک‌شدن کامل فلش تأیید نشد. پروگرام متوقف شد.");
      existing=false;
     }
     Same();Command("-w \""+fn+"\" "+(update?"0x08000000 ":"")+"-v");
    }
   }finally{if(File.Exists(fn))File.Delete(fn);}
  }
#endif
  Same();var after=Read(0x08000000,65536);
  Check.That(after.Take(limit).SequenceEqual(target),"برنامه با فایل سفارش مطابقت ندارد.");
  Check.That(after.Skip(limit).SequenceEqual(before.Skip(limit)),"اطلاعات ذخیره‌شده با وضعیت مورد انتظار مطابقت ندارد. برد را بررسی کنید.");
  Restart();verified=true;
 }
 static bool LooksSerialized(byte[] bytes,int p,byte generation){
  return bytes[p]=='H'&&bytes[p+1]=='N'&&bytes[p+2]==generation&&bytes[p+3]==0;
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
  // In-service SOSHYA boards have nonblank service pages. The factory
  // mailbox only provisions empty settings. Verify the committed record
  // directly twice, including after the factory-mode restart, without writing.
  if(retained!=null){
   Same();var data=Read(0x0800e000,0x2000);
   Check.That(data.SequenceEqual(retained),"اطلاعات برد پس از راه‌اندازی تغییر کرد.");
   return ValidateRecord(data.Skip(0xfe0).Take(16).ToArray());
  }
  bool read=existing||readOnly;
#if BENCH_READBACK
  Check.That(read,"Readback only");
#endif
  for(int attempt=0;attempt<(read?4:1);attempt++){
   if(attempt>0){
    Thread.Sleep(500*attempt);Same();
    var idle=Read(Box,64);
    Check.That(Word(idle,0)==0&&Word(idle,16)==Ready&&idle.Skip(32).All(b=>b==0),"نتیجهٔ درخواست قبلی نامشخص است.");
   }
   byte[] token=new byte[4];
   using(var random=RandomNumberGenerator.Create())do{random.GetBytes(token);}while(Word(token,0)==0);
   uint nonce=Word(token,0),operation=read?2u:1u;
   var payload=String.Format("-w32 0x20001FC4 0x{0:X8} 0x{1:X8} 0x{2:X8}",nonce,UInt32.Parse(serial),operation);
   bool sent=VolatileCommand(payload,read);
   var request=Read(Box,20);
   if(!sent&&Word(request,4)!=nonce)continue;
   Check.That(Word(request,0)==0&&Word(request,4)==nonce&&Word(request,8)==UInt32.Parse(serial)&&
    Word(request,12)==operation&&Word(request,16)==Ready,"درخواست در حافظهٔ موقت تأیید نشد.");
   Same();
   bool ack=VolatileCommand(Trigger,read);
   for(int poll=0;poll<4;poll++){
    Thread.Sleep(200);
    var box=Read(Box,64);
    if(!ack&&read&&Word(box,0)==0&&box.Skip(32).All(b=>b==0))break;
    if(Word(box,32)!=(Six?0x32524e48u:0x31524e48u)||Word(box,36)!=nonce)continue;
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
 public bool six;
 public string fault="";public int writes,records;public string Identify(){return Id;}
 public Order Inspect(){if(six)return new Order{body="123987",serial="123987",model="SOSHYA",board="STM32F030C8",version="DEMO",protocol=Check.Six,sha256=Check.Hash(Sample)};
  return new Order{body="DEMO-14050925-0001",serial="00001",model="SOSHYA",board="STM32F030C8",version="DEMO",protocol=Check.Protocol,sha256=Check.Hash(Sample)};}
 public byte[] Fetch(string id){return fault=="bad image"?new byte[2]:Sample;}
 public void ProgramOrVerify(byte[] file,byte[] image,string uid){writes++;Check.That(image.Length==0xf000&&uid==Id,"bad image");}
 public string Exchange(string serial,string uid,bool readOnly){return fault=="mismatch"&&readOnly?"9999999999":(six?"1239875087":Code);}
 public Receipt Record(string id,string code){records++;Check.That(fault!="offline","قطع ارتباط آزمایشی");return new Receipt{body=Inspect().body,recorded=true,code=code};}
}
}
