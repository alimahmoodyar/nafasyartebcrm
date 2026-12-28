using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;

namespace HamNafas {
internal sealed class OxygenTask {
 public string op,uid,run,channel,hash,image,eraseUid;
 public uint generation,checksum,token,gain,reference,index;
 public double estimate;
}
internal sealed class Oxygen83:IDisposable {
 const uint Box=0x20000f00,Sign=0x33334f32;
 const string Changed="شناسه، نسخه یا جدول سنسور تغییر کرد. دوباره وصل شوید.";
 readonly OxygenTask session;
 readonly Func<IOxygenPort> open;
 IOxygenPort port;
 readonly Stopwatch idle=new Stopwatch();
 int requested;
 internal Oxygen83(OxygenTask start,int rate){
  session=start;requested=rate>0?rate:950;open=()=>new OxygenPort(requested);
 }
 public void Dispose(){
  var old=port;port=null;
  if(old!=null)old.Dispose();
 }
 // Agent owns the operation lock. Release idle devices even if a tab vanishes.
 internal void ReleaseIdle(){if(idle.ElapsedMilliseconds>10000)Dispose();}
 IOxygenPort Acquire(bool verify){
  // Back off only during read-only identification. Never repeat a command.
  for(int attempt=0;;attempt++){
   bool fresh=port==null;
   try{
    if(fresh)port=open();
    idle.Restart();
    Identity(port,fresh||verify);
    return port;
   }catch(OxygenFault e){
    if(!fresh||e.kind!="swd"||requested<=100||attempt>=5)throw;
    Drop(e);
   }
  }
 }
 void Drop(Exception e){
  if(e is OxygenFault&&((OxygenFault)e).kind=="swd"){
   requested=requested>1800?1800:requested>950?950:requested>480?480:requested>240?240:100;
  }
  Dispose();
 }
 readonly Stopwatch clock=Stopwatch.StartNew();
 bool connected,uncertain;
 uint latest;
 internal Oxygen83(OxygenTask start,Func<IOxygenPort> port){session=start;open=port;}
 static uint U(byte[] b,int i){return BitConverter.ToUInt32(b,i);}
 static byte[] Block(IOxygenPort p,uint start,int size){
  byte[] data=new byte[size];
  for(int n=0;n<size;n+=1024)p.Read(start+(uint)n,Math.Min(1024,size-n)).CopyTo(data,n);
  return data;
 }
 static uint Crc(byte[] b,int size){
  uint x=0xffffffff;
  for(int n=0;n<size;n++){x^=b[n];for(int j=0;j<8;j++)x=(x&1)!=0?(x>>1)^0xedb88320u:x>>1;}
  return ~x;
 }
 void Identity(IOxygenPort p,bool image){
  Check.That((U(p.Read(0x40015800,4),0)&4095)==0x444&&(U(p.Read(0x1ffff7cc,4),0)&65535)==32&&
   Check.Hex(p.Read(0x1ffff7ac,12))==session.uid,Changed);
  if(image)Check.That(Check.Hash(Block(p,0x08000000,24576))==session.image,"برنامهٔ فعلی با نسخهٔ منتخب یکسان نیست.");
 }
 uint[] Read(IOxygenPort p,uint skip=0){
  for(int n=0;n<50;n++){
   uint seq=U(p.Read(Box+32,4),0);
   if(seq!=0&&seq!=skip){
    byte[] data=p.Read(Box,256);
    uint[] b=new uint[64];Buffer.BlockCopy(data,0,b,0,256);
    if(seq!=b[8]||seq!=U(p.Read(Box+32,4),0))continue;
    Check.That(b[0]==Sign&&b[1]==3&&b[39]==0x52323854&&Check.Hex(data.Skip(8).Take(12).ToArray())==session.uid,Changed);
    if(seq<latest)throw new OxygenFault("session","شمارندهٔ سنسور از ابتدا شروع شد. وضعیت نقاط را بازخوانی کنید.");
    latest=seq;
    return b;
   }
   Thread.Sleep(25);
  }
  throw new OxygenFault("sample","ارتباط برقرار است ولی شمارهٔ نمونه تغییر نکرد. منتظر نمونهٔ تازه هستیم.");
 }
 static uint[] References(uint[] b){return new uint[]{b[23],b[29],b[35]};}
 static bool Ordered(uint[] b){
  return b[23]<b[29]&&b[29]<b[35]&&(int)b[25]<(int)b[31]&&(int)b[31]<(int)b[37];
 }
 static bool Active(uint[] b){return b[5]>0&&b[6]==0&&(b[47]>>31)==1&&(b[38]&2047)>=900&&(b[38]&2047)<=1100;}
 static void Ready(uint[] b){
  Check.That(b[58]==0,"فرمان دیگری در جریان است.");
  Check.That((b[9]&35)==0&&b[12]<=500&&b[61]==48,"دما یا ۴۸ نمونهٔ سنسور هنوز معتبر نیست.");
 }
 internal object Live(){
  if(!connected||clock.Elapsed.TotalMinutes>=30||uncertain){
   Dispose();
   throw new OxygenFault("session","برای ادامه، همین سنسور را دوباره بازخوانی کنید.");
  }
  try{
   var p=Acquire(false);
   var b=Read(p,latest);
   var v2=p as OxygenPort;
   return new {uid=session.uid,run=session.run,words=b,uncertain,liveKHz=v2==null?0:v2.Speed};
  }catch(Exception e){
   Drop(e);
   if(e is OxygenFault)throw;
   if(e.Message==Changed||e.Message.Contains("نسخهٔ منتخب")){
    connected=false;throw new OxygenFault("identity",e.Message);
   }
   throw new OxygenFault("usb",e is InvalidDataException?e.Message:"ارتباط USB با پروگرامر قطع شد.");
  }
 }
 uint[] Send(IOxygenPort p,uint[] b,uint op,uint a,uint x,uint y){
  var first=b;
  for(int attempt=0;attempt<3;attempt++){
   Ready(b);
   byte[] rnd=new byte[4];
   using(var rng=RandomNumberGenerator.Create()){
    do{rng.GetBytes(rnd);}while(U(rnd,0)==0||U(rnd,0)==b[60]);
   }
   uint token=U(rnd,0);
   uint[] args={op,a,x,y,Sign,b[5],b[2],b[3],b[4],b[8]};
   uncertain=true;
   p.Request(args,token);
   uint[] r=Read(p);
   for(int k=0;k<8&&(r[60]!=token||r[58]!=0);k++)r=Read(p,r[8]);
   Check.That(r[60]==token&&r[58]==0&&r.Skip(48).Take(10).SequenceEqual(args),"پاسخ قطعی نیست. فرمان تکرار نشد.");
   if(r[59]==0)return r;
   // Only retry a confirmed rejection of a stale sample on the same table.
   uncertain=false;
   Check.That(r[59]==2,"رد فرمان سنسور "+r[59]+" • "+Reason(r[59]));
   Ready(r);
   Check.That(r[8]>b[8]&&r[8]-first[8]<48&&r[5]==first[5]&&r[6]==first[6]&&SamePoints(first,r)&&
    (op!=2||r[38]==x),"نمونه یا جدول حین ثبت تغییر کرد.");
   if(op==5)CheckGain(r,a,Plain(first));
   b=r;
  }
  throw new InvalidDataException("شمارهٔ نمونه طی سه تلاش تغییر کرد. دوباره بررسی کنید.");
 }
 static string Reason(uint x){
  switch(x){
   case 1:return Changed;
   case 3:return "تنظیمات عوض شده است.";
   case 4:return "شاهد نامعتبر است.";
   case 5:return "چیدمان یا صحت نقاط تأیید نشد.";
   case 6:return "نوشتن حافظه تأیید نشد.";
   case 8:return "۴۸ نمونه کامل نیست.";
   case 9:return "ضریب یا محدودهٔ خروجی تغییر کرده است.";
   case 10:return "حافظهٔ ضرایب پر است.";
   default:return "پاسخ نامعتبر بود.";
  }
 }
 static bool SamePoints(uint[] a,uint[] b){return a.Skip(20).Take(18).SequenceEqual(b.Skip(20).Take(18));}
 uint Key(IOxygenPort p,uint[] b){
  Check.That(b[7]==0x08007800||b[7]==0x08007c00,Changed);
  byte[] rec=p.Read(b[7],116);
  uint key=Crc(rec,108);
  Check.That(U(rec,0)==Sign&&Check.Hex(rec.Skip(4).Take(12).ToArray())==session.uid&&U(rec,16)==b[5]&&
   U(rec,108)==key&&BitConverter.ToUInt16(rec,112)==0x35a6,"بازخوانی جدول از حافظه تأیید نشد.");
  return key;
 }
 static double Plain(uint[] b){return (b[38]>>11)/1000.0;}
 static void CheckGain(uint[] b,uint old,double estimate){
  double raw=Plain(b);
  Check.That(Active(b)&&(b[38]&2047)==old,Changed);
  Check.That(raw>20.8&&raw<98,"خلوص قبل از ضریب به کف یا سقف رسیده است.");
  Check.That(Math.Abs(raw-estimate)<=0.8,"خلوص بیش از ۰٫۸ واحد با پیش‌نمایش تفاوت دارد.");
 }
 static void Space(IOxygenPort p){Check.That(p.Read(0x080077f0,16).All(v=>v==255),"حافظهٔ ضریب پر است.");}
 uint[] Stable(IOxygenPort p,uint[] r){
  uint token=r[60],gen=r[5];var b=r;
  for(int n=0;n<65;n++){
   if(Active(b)&&b[61]==48&&b[58]==0){Ready(b);return b;}
   b=Read(p,b[8]);
   Check.That(b[60]==token&&b[5]==gen&&b[6]==0&&SamePoints(r,b),Changed);
  }
  throw new InvalidDataException("سه نقطه را بررسی کنید. نمونهٔ معتبر ضریب نرسید.");
 }
 uint[] Gain(IOxygenPort p,uint[] b,OxygenTask t){
  uint key=Key(p,b),old=b[38]&2047;
  Check.That(t.gain>=900&&t.gain<=1100&&Active(b),Changed);
  if(old==t.gain)return b;
  Space(p);CheckGain(b,old,t.estimate);
  byte[] before=Block(p,0x08007400,3072);
  var r=Stable(p,Send(p,b,5,old,t.gain,key));
  byte[] after=Block(p,0x08007400,3072);
  int changes=0;
  for(int j=0;j<1024;j+=16){
   byte[] record=after.Skip(j).Take(16).ToArray();
   if(record.SequenceEqual(before.Skip(j).Take(16)))continue;
   changes++;
   Check.That(before.Skip(j).Take(16).All(v=>v==255)&&U(record,0)==key&&U(record,4)==t.gain&&
    U(record,8)==Crc(record,8)&&U(record,12)==0xffff27a5,"رکورد ضریب تأیید نشد.");
  }
  Check.That(changes==1&&before.Skip(1024).SequenceEqual(after.Skip(1024))&&SamePoints(b,r)&&
   Key(p,r)==key&&(r[38]&2047)==t.gain,"بازخوانی ضریب و سه نقطه تأیید نشد.");
  uncertain=false;
  return r;
 }
 internal object Execute(OxygenTask t,Action program,Action<object> report){
  string status="ok",detail="",sync="";
  bool saved=false;
  uint[] points=null;uint? gain=null;
  try{
   Check.That(t.run==session.run&&t.uid==session.uid&&t.channel==session.channel&&t.image==session.image&&t.hash==session.hash,Changed);
   bool erase=t.op=="reflash",programming=erase||t.op=="program";
   bool start=programming||t.op=="connect";
   Check.That(!erase||(t.uid!=null&&t.eraseUid==t.uid&&session.op==t.op),"مجوز پاک‌کردن این سنسور معتبر نیست.");
   Check.That(start||connected&&!uncertain&&clock.Elapsed.TotalMinutes<30,"پیش از ادامه، اتصال و وضعیت برد را دوباره بررسی کنید.");
   if(programming){uncertain=true;program();}
   {
    var p=Acquire(true);
    var b=Read(p);
    if(start){
     if(erase)Check.That(b[5]==0&&b[6]==0,"پاک‌بودن جدول کالیبراسیون تأیید نشد.");
     uncertain=false;connected=true;clock.Restart();
     detail=erase?"پاک‌کردن کامل و پروگرام تأیید شد. سه نقطه را از ابتدا کالیبره کنید.":t.op=="program"?"برنامه و حفظ ۸ کیلوبایت تنظیمات تأیید شد.":"نسخهٔ نصب‌شده و اتصال همین سنسور تأیید شد.";
    }else{
     Ready(b);
     Check.That(t.generation==b[5]&&t.token==b[60]&&(t.op=="capture"||(t.op=="gain"?t.checksum==(b[38]&2047):t.checksum==b[38])),Changed);
     if(t.op=="capture"){
      Check.That(t.index<3&&(t.index==0?t.reference>=1800&&t.reference<=2300:t.reference>=8000&&t.reference<=9800),"شاهد نامعتبر است.");
      b=Send(p,b,1,t.index,t.reference,t.index==0?1u:2u);
      Check.That((b[6]&(1u<<(int)t.index))!=0&&b[23+6*t.index]==t.reference&&b[5]==t.generation,"ثبت موقت تأیید نشد.");
      uncertain=false;detail="نقطه ثبت شد. برای اصلاح، همین ردیف را دوباره ثبت کنید.";
     }else{
      Check.That(t.gain>=900&&t.gain<=1100,"ضریب نامعتبر است.");
      if(t.op=="finish"){
       Check.That(b[6]==7&&Ordered(b),"ترتیب سیگنال و شاهدها را بررسی کنید.");
       if(t.gain!=1000){Space(p);Check.That(t.estimate>20.8&&t.estimate<98,"خلوص در کف یا سقف است.");}
       var r=Send(p,b,2,0,b[38],0);
       Check.That(r[5]==b[5]+1&&r[6]==0&&SamePoints(r,b)&&Key(p,r)==b[38],"بازخوانی سه نقطه ناموفق بود.");
       saved=true;uncertain=false;points=References(r);
       b=Stable(p,r);
       Check.That((b[38]&2047)==1000,"ضریب اولیه ۱۰۰ نیست.");
      }else Check.That(t.op=="gain"&&Active(b),"جدول فعال نیست.");
      b=Gain(p,b,t);points=References(b);gain=b[38]&2047;
      detail=(saved?"سه نقطه و ضریب ":"ضریب ")+(t.gain/10.0).ToString("F1",System.Globalization.CultureInfo.InvariantCulture)+" روی برد ثبت و بازخوانی شد.";
     }
    }
   }
  }catch(Exception e){
   Drop(e);
   status=saved?"partial":uncertain?"unknown":"failed";
   detail=(saved?"سه نقطه ذخیره شد. ضریب تأیید نشد. ":"")+(e is InvalidDataException||e is OxygenFault?e.Message:"ارتباط با سنسور قطع شد. وضعیت را بررسی کنید.");
  }
  try{report(new {status,detail,gain,points});}catch{sync="رسید در هم‌نفس تأیید نشد. پیش از هر تکرار، سوابق را بررسی کنید.";}
  return new {uid=session.uid,run=session.run,status,detail,sync,uncertain};
 }
}
}
