using System;
using System.IO;
using System.Linq;
using System.Threading;

namespace HamNafas {
// One volatile session per completed R2.1 lab run. Only firmware commits Flash.
internal sealed class OxygenSession {
 const uint Box=0x20000f00, Sign=0x32334f32;
 const string Changed="شناسه یا نسخهٔ سنسور با آزمون جاری مطابقت ندارد.";
 const string Conflict="نقاط یا نسل کالیبراسیون در سنسور تغییر کرده است. وضعیت را بررسی کنید.";
 const string Stale="نمونهٔ تازه دریافت نشد. اتصال و پایداری سنسور را بررسی کنید.";
 readonly string uid,imageHash;
 readonly Action reset;
 readonly Func<IOxygenPort> open;
 readonly uint[][] points=new uint[3][];
 uint? generation;
 uint mask,crc,lastRequest;
 bool committed,uncertain;
 internal OxygenSession(string chip,string hash,Action restart,Func<IOxygenPort> factory){
  uid=chip;imageHash=hash;reset=restart;open=factory;
 }
 static uint U(byte[] data,int at){return BitConverter.ToUInt32(data,at);}
 void Match(IOxygenPort p,bool firmware){
  Check.That((U(p.Read(0x1ffff7cc,4),0)&65535)==32&&Check.Hex(p.Read(0x1ffff7ac,12))==uid,Changed);
  if(firmware){
   byte[] code=new byte[0x6000];
   for(int i=0;i<code.Length;i+=1024)p.Read(0x08000000u+(uint)i,1024).CopyTo(code,i);
   Check.That(Check.Hash(code)==imageHash,Changed);
  }
 }
 uint[] Snapshot(IOxygenPort p,uint skip=0){
  // seq is zero while o2_sample updates RAM. Check both edges of the read.
  for(int n=0;n<40;n++){
   uint seq=U(p.Read(Box+32,4),0);
   if(seq!=0&&seq!=skip){
    var bytes=p.Read(Box,244);
    uint[] b=new uint[61];Buffer.BlockCopy(bytes,0,b,0,244);
    Check.That(b[0]==Sign&&b[1]==2&&Check.Hex(bytes.Skip(8).Take(12).ToArray())==uid,Changed);
    if(seq==b[8]&&seq==U(p.Read(Box+32,4),0))return b;
   }
   Thread.Sleep(40);
  }
  throw new InvalidDataException(Stale);
 }
 static uint[] Point(uint[] b,int index){return b.Skip(20+index*6).Take(6).ToArray();}
 void Compare(uint[] b,int except=-1){
  for(int i=0;i<3;i++)if(points[i]!=null&&i!=except)
   Check.That(Point(b,i).SequenceEqual(points[i]),Conflict);
 }
 void Stage(uint[] b){
  if(generation==null)generation=b[5];
  Check.That(b[5]==generation&&b[6]==mask&&b[58]==0&&b[60]==lastRequest,Conflict);
  Compare(b);
  if(mask==7)Check.That(b[38]==crc,Conflict);
 }
 static void ValidSample(uint[] b){
  Check.That((b[9]&1)==0,"گرم شدن سنسور هنوز کامل نشده است.");
  Check.That((b[9]&2)==0&&b[12]<=500,"دمای سنسور برای ثبت معتبر نیست.");
  Check.That((b[9]&32)==0,"ورودی سنسور معتبر نیست.");
 }
 static string Status(uint status){
  switch(status){
   case 1:return Changed;
   case 2:return Stale;
   case 3:return "تنظیمات اندازه‌گیری حین ثبت تغییر کرد.";
   case 4:return "نقطه، منبع یا مقدار شاهد نامعتبر است.";
   case 5:return "ترتیب یا تطبیق سه نقطه تأیید نشد.";
   case 6:return "ذخیرهٔ دائمی در سنسور تأیید نشد.";
   default:return "دستور کالیبراسیون پذیرفته نشد.";
  }
 }
 uint[] Submit(IOxygenPort p,uint[] b,bool save,int index,uint reference){
  ValidSample(b);Stage(b);
  uint token=unchecked(lastRequest+1);
  if(token==0)token=1;
  var cmd=new uint[]{save?2u:1u,(uint)index,save?crc:reference,index==0?1u:2u,Sign,b[5],b[2],b[3],b[4],b[8]};
  uncertain=true;
  p.Request(cmd,token);
  for(int i=0;i<50;i++){
   Thread.Sleep(40);
   if(U(p.Read(Box+240,4),0)!=token)continue;
   var reply=Snapshot(p);
   Check.That(reply[60]==token&&reply[58]==0,Conflict);
   lastRequest=token;
   if(reply[59]!=0){
    uncertain=reply[59]==6;
    throw new InvalidDataException(Status(reply[59]));
   }
   Compare(reply,save?-1:index);
   if(save){
    Check.That(reply[5]==generation+1&&reply[6]==0,Conflict);
   }else{
    uint bit=1u<<index;
    var point=Point(reply,index);
    Check.That(reply[5]==generation&&reply[6]==(mask|bit)&&point.SequenceEqual(new uint[]{
     b[10],b[11],b[12],reference,cmd[3],b[16]}),Conflict);
    points[index]=point;mask|=bit;crc=reply[38];uncertain=false;
   }
   return reply;
  }
  throw new InvalidDataException("پاسخ درخواست سنسور دریافت نشد.");
 }
 static uint RecordCrc(byte[] r){
  uint c=uint.MaxValue;
  for(int i=0;i<108;i++){
   c^=r[i];
   for(int j=0;j<8;j++)c=(c>>1)^((c&1)!=0?0xedb88320u:0u);
  }
  return ~c;
 }
 uint[] ReadBack(){
  using(var p=open()){
   Match(p,true);
   var b=Snapshot(p,Snapshot(p)[8]);
   Check.That(b[60]==0&&b[58]==0&&b[5]==generation+1&&b[6]==0&&(b[7]==0x08007800||b[7]==0x08007c00),Conflict);
   Compare(b);
   var r=p.Read(b[7],116);
   Check.That(U(r,0)==Sign&&Check.Hex(r.Skip(4).Take(12).ToArray())==uid&&U(r,16)==b[5]&&
    RecordCrc(r)==crc&&U(r,108)==crc&&BitConverter.ToUInt16(r,112)==0x35a6,Conflict);
   for(int i=0;i<3;i++){
    int offset=36+24*i;
    for(int j=0;j<5;j++)Check.That(U(r,offset+j*4)==points[i][j],Conflict);
    Check.That((int)(BitConverter.ToSingle(r,offset+20)*256)==(int)points[i][5],Conflict);
   }
   committed=true;uncertain=false;return b;
  }
 }
 internal object Execute(Command c){
  Check.That(!committed&&!uncertain,"وضعیت ذخیره‌سازی را بررسی کنید. دستور تکرار نشد.");
  bool capture=c.action=="oxygen-capture",save=c.action=="oxygen-commit";
  Check.That(capture||save||c.action=="oxygen-live",Changed);
  int index=c.index;
  if(capture){
   Check.That(c.stable&&index>=0&&index<3&&c.reference>=1&&c.reference<=1000&&c.source==(index==0?1:2),"عدد شاهد، منبع و پایداری را بررسی کنید.");
   for(int i=0;i<3;i++){
    if(i<index)Check.That(points[i]!=null&&points[i][3]<c.reference,Conflict);
    if(i>index&&points[i]!=null)Check.That(points[i][3]>c.reference,Conflict);
   }
  }
  if(save)Check.That(c.confirm&&mask==7&&c.checksum==crc&&c.generation==generation&&generation<uint.MaxValue,Conflict);
  uint[] b;
  using(var p=open()){
   Match(p,capture||save);
   b=Snapshot(p,Snapshot(p)[8]);Stage(b);
   if(capture||save){
    if(capture)for(int i=0;i<3;i++)if(points[i]!=null&&i!=index)
     Check.That(i<index?(int)points[i][5]<(int)b[16]:(int)points[i][5]>(int)b[16],"خوانش جبران‌شدهٔ سنسور باید در سه نقطه صعودی باشد.");
    var sample=b;
    b=Submit(p,b,save,index,(uint)c.reference);
    if(capture)b=sample;
   }
  }
  if(save){
   reset();
   b=ReadBack();
  }
  return new {seq=b[8],flags=b[9],temp=(int)b[12],raw=(int)b[17],wire=(int)b[18],normal=(int)b[16],
   mask=mask,generation=b[5],checksum=crc,verified=committed,
   points=points.Select(x=>x==null?null:new {temp=(int)x[2],reference=x[3],source=x[4],normal=(int)x[5]}).ToArray()};
 }
 internal bool Uncertain{get{return uncertain;}}
}
}
