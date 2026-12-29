using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Windows;
namespace HamNafas{
class Tests {
 sealed class ResetHost:IHost {
  public Order job;
  public Func<Receipt> receipt;
  public Order Inspect(){return job;}
  public byte[] Fetch(string id){return Simulation.Sample;}
  public Receipt Record(string id,string code){
   Check.That(id==Simulation.Id&&code==(job.lab?"9900035082":"0000025089"),"unexpected reset fixture identity");
   return receipt();
  }
 }
 static void MemoryCases(){
  var job=new Simulation{six=true}.Inspect();
  var file=Simulation.Sample;Link.TestImage=job.sha256;
  var app=Check.Image(file,job.sha256,0xe000);
  byte[] flash=null;
  int wipes=0,writes=0;
  bool partial=false,noise=false,swapped=false;
  bool labMode=false,track=false,flag=false,accepted=false,loseAck=false,otherProbe=false;
  int normal=0,factory=0,markers=0,calls=0;
  bool badReset=false;
  string expectedCode="9900035082";
  byte[] box=new byte[64];int assignments=0;
  Action ready=()=>{box=new byte[64];BitConverter.GetBytes(0x32444e48).CopyTo(box,16);};
  ready();
  Func<byte[]> populated=()=>{
   var mem=Enumerable.Repeat((byte)255,65536).ToArray();
   mem[0]=0;mem[0xdfff]=33;mem[0xe000]=11;mem[0xe400]=12;mem[0xe800]=13;mem[0xf000]=14;mem[0xffff]=15;
   Encoding.ASCII.GetBytes("HN\u0002\0"+"1239875087OK").CopyTo(mem,0xefe0);
   return mem;
  };
  Link.Emulator=cmd=>{
   if(cmd!="-l st-link"&&!cmd.Contains(" freq=400 ")){
    if(!cmd.Contains("mode=HOTPLUG -u 0x1FFFF7CC"))throw new Exception("controller changed rate");
    return "RC1 Error: DEV_CONNECT_ERR";
   }
   if(track){
    calls++;
    if(cmd=="-l st-link"&&otherProbe)return "ST-LINK SN : ABCDEF0123456789";
    if(cmd.EndsWith(" -w32 0x20001FFC 0x324E4846")){flag=true;markers++;}
    if(cmd.EndsWith(" -rst")){
     if(flag){factory++;flag=false;}
     else{
      normal++;
      if(!accepted||swapped||otherProbe||!cmd.EndsWith("mode=HOTPLUG -rst"))badReset=true;
      if(loseAck)return "RC1 Error: reset failed";
      Array.Clear(box,0,box.Length);
      return "Device ID : 0x440";
     }
    }
   }
   if(cmd=="-l st-link")return "ST-LINK SN : 0123456789ABCDEF";
   if(cmd.Contains(" -u ")){
    byte[] data;
    if(cmd.Contains("0x1FFFF7CC"))data=new byte[]{64,0};
    else if(cmd.Contains("0x1FFFF7AC"))data=new byte[]{1,2,3,4,5,6,7,8,9,10,11,(byte)(swapped?13:12)};
    else if(cmd.Contains("0x20001FC0"))data=box.Take(cmd.Contains("0x14 ")?20:64).ToArray();
    else if(cmd.Contains("0x0800EFE0"))data=flash.Skip(0xefe0).Take(16).ToArray();
    else if(cmd.Contains("0x0800E000"))data=flash.Skip(0xe000).ToArray();
    else if(cmd.Contains("0x08000000"))data=flash;
    else throw new Exception(cmd);
    File.WriteAllBytes(cmd.Split('"')[1],data);
   }else if(cmd.EndsWith(" -e all")){
    wipes++;flash=Enumerable.Repeat((byte)255,65536).ToArray();if(partial)flash[0xffff]=0;
   }else if(cmd.Contains(" -w ")){
    writes++;var path=cmd.Split('"')[1];var data=File.ReadAllBytes(path);
    if(path.EndsWith(".bin")){
     Check.That(data.Length==0xe000&&cmd.EndsWith("0x08000000 -v"),"application boundary");
     data.CopyTo(flash,0);
    }else Check.Image(data,job.sha256,0xe000).CopyTo(flash,0);
    if(noise)flash[0xf000]=0;
   }else if(labMode&&cmd.EndsWith(" -rst"))ready();
   else if(labMode&&cmd.Contains(" -w32 0x20001FC4 ")){
    var fields=cmd.Substring(cmd.IndexOf("0x20001FC4 ")+11).Split(' ');
    for(int i=0;i<3;i++)BitConverter.GetBytes(Convert.ToUInt32(fields[i],16)).CopyTo(box,4+i*4);
   }else if(labMode&&cmd.EndsWith("-w32 0x20001FC0 0x32514E48")){
    Check.That(BitConverter.ToUInt32(box,8)==UInt32.Parse(expectedCode.Substring(0,6)),"wrong new serial");
    var op=BitConverter.ToUInt32(box,12);
    if(op==1){
     Check.That(flash.Skip(0xe000).All(x=>x==255)&&assignments++==0,"assignment before erase or repeated");
     Encoding.ASCII.GetBytes("HN\u0002\0"+expectedCode+"OK").CopyTo(flash,0xefe0);
    }else Check.That(op==2&&assignments==1,"readback before programming");
    BitConverter.GetBytes(0x32524e48).CopyTo(box,32);Array.Copy(box,4,box,36,4);box[40]=1;
    Array.Copy(flash,0xefe4,box,42,10);for(int i=0;i<12;i++)box[52+i]=(byte)(i+1);
   }else if(!cmd.EndsWith(" -rst")&&!cmd.Contains(" -w32 0x20001FFC "))throw new Exception(cmd);
   return "Device ID : 0x440";
  };
  var link=new Link(job);string uid=link.Identify();
  flash=populated();var before=flash.Skip(0xe000).ToArray();
  link.ProgramOrVerify(file,app,uid);
  Check.That(wipes==0&&writes==1&&before.SequenceEqual(flash.Skip(0xe000)),"preserve");
  Check.That(link.Exchange(job.serial,uid,false)=="1239875087"&&link.Exchange(job.serial,uid,true)=="1239875087","read retained");
  link.ProgramOrVerify(file,app,uid);Check.That(writes==1,"unneeded program");
  Reject(()=>link.ProgramOrVerify(file,app,uid,"other"));
  swapped=true;Reject(()=>link.ProgramOrVerify(file,app,uid,uid));swapped=false;
  flash[0xefe4]=(byte)'9';Reject(()=>link.ProgramOrVerify(file,app,uid,uid));
  flash=populated();Reject(()=>link.ProgramOrVerify(new byte[0],app,uid,uid));
  Check.That(wipes==0&&writes==1,"unsafe erase");
  job.eraseCheckedUid=uid;
  noise=true;Reject(()=>link.ProgramOrVerify(file,app,uid));noise=false;
  flash=populated();partial=true;Reject(()=>link.ProgramOrVerify(file,app,uid,uid));partial=false;
  Check.That(wipes==1&&writes==2,"partial erase continued");
  flash=populated();link.ProgramOrVerify(file,app,uid,uid);
  Check.That(wipes==2&&writes==3&&flash.Skip(0xe000).All(x=>x==255),"erase mode");
  flash=populated();flash[0xefe0]=255;Reject(()=>link.ProgramOrVerify(file,app,uid));
  Check.That(wipes==2&&writes==3,"unexpected re-erase");
  labMode=true;flash=populated();
  var next=new Simulation{six=true}.Inspect();next.body=next.serial="990003";
  var trial=new Link(next);trial.Identify();
  Reject(()=>trial.ProgramOrVerify(file,app,uid,uid)); // Production, different serial.
  next.lab=true;
  Reject(()=>trial.ProgramOrVerify(file,app,uid)); // Keep must preserve the previous serial.
  Reject(()=>trial.ProgramOrVerify(file,app,uid,"other"));
  swapped=true;Reject(()=>trial.ProgramOrVerify(file,app,uid,uid));swapped=false;
  Reject(()=>trial.ProgramOrVerify(new byte[0],app,uid,uid));
  Check.That(wipes==2&&writes==3&&flash.SequenceEqual(populated()),"unconfirmed erase");
  partial=true;Reject(()=>trial.ProgramOrVerify(file,app,uid,uid));partial=false;
  Check.That(wipes==3&&writes==3&&assignments==0,"partial lab erase");
  flash=populated();trial.ProgramOrVerify(file,app,uid,uid);
  Check.That(wipes==4&&writes==4&&trial.Exchange("990003",uid,false)=="9900035082"&&
    trial.Exchange("990003",uid,true)=="9900035082"&&assignments==1,"lab serial replacement");
  Check.That(Encoding.ASCII.GetString(flash,0xefe4,10)=="9900035082","lab flash mismatch");
  flash=populated();Encoding.ASCII.GetBytes("HN\u0001\0"+"0000105088OK").CopyTo(flash,0xffe0);
  Array.Clear(flash,0xefe0,16);
  Reject(()=>trial.ProgramOrVerify(file,app,uid));
  trial.ProgramOrVerify(file,app,uid,uid);
  Check.That(wipes==5&&writes==5&&flash.Skip(0xe000).All(x=>x==255),"lab older serial");
  Console.WriteLine("PASS lab full erase, new serial, persisted code after restart, older generation, no production or keep replacement");
  next.lab=false;next.body=next.serial="000002";labMode=false;flash=populated();
  next.eraseCheckedUid="other";Reject(()=>trial.ProgramOrVerify(file,app,uid,uid));
  next.eraseCheckedUid=uid;Reject(()=>trial.ProgramOrVerify(file,app,uid));
  Check.That(wipes==5,"unapproved erase or keep modified flash");
  trial.ProgramOrVerify(file,app,uid,uid);
  Check.That(wipes==6&&flash.Skip(0xe000).All(x=>x==255),"returned production chip not erased");
  labMode=true;
  next.lab=true;next.body=next.serial="990004";flash=populated();Array.Clear(flash,0xefe0,16);
  Reject(()=>trial.ProgramOrVerify(file,app,uid,uid));
  next.labEraseCheckedUid="other";Reject(()=>trial.ProgramOrVerify(file,app,uid,uid));
  next.labEraseCheckedUid=uid;Reject(()=>trial.ProgramOrVerify(file,app,uid));
  Check.That(wipes==6,"invalid trial erasure");
  trial.ProgramOrVerify(file,app,uid,uid);
  Check.That(wipes==7&&flash.Skip(0xe000).All(x=>x==255),"lab partial serial not erased");
  Check.That(Server.LabStop("registered","000001").Contains("000001")&&Server.LabStop("registered","000001").Contains("مدیر سیستم")&&
   !Server.LabStop("active","private").Contains("private"),"lab diagnostics");
  Console.WriteLine("PASS lab partial record, trusted UID, keep and serial diagnostics");
  Check.That(AgentService.ProductionError(2,new InvalidDataException("پاک‌شدن کامل فلش تأیید نشد.")).Contains("پاک‌شدن کامل فلش"),"lost erase diagnostic");
  Check.That(!AgentService.ProductionError(2,new IOException("private path")).Contains("private"),"unsafe native error");
  Console.WriteLine("PASS production approval matches exact UID, keep rejected, authorized complete erase, safe diagnostic");
  track=true;
  foreach(bool lab in new[]{true,false})
  foreach(string scenario in new[]{"erase","blank","previous","partial-record","older","keep","offline","wrong-code","wrong-mode","lost-ack","chip","probe","reply","other-model","other-board","sa5-lab","new-model"}){
   if(scenario=="sa5-lab"&&!lab)continue;
   if(lab&&(scenario=="blank"||scenario=="previous"||scenario=="partial-record"||scenario=="older"))continue;
   bool keep=!(scenario=="erase"||scenario=="blank"||scenario=="previous"||scenario=="partial-record"||scenario=="older");
   next.board=scenario=="other-board"?"OTHER":"SOSHYA STM32F030C8";
   next.model=scenario=="other-model"?"SA6":lab?"سوشیا 10 لیتری sa10":"SA10";
   next.target=scenario=="sa5-lab"?"SA5":"SA10";
   next.stationApproval=null;
   next.lab=lab;
   if(scenario=="sa5-lab")next.model="سوشیا 5 لیتری SA5";
   if(scenario=="new-model"){next.target="TEST-8";next.model=lab?"Fixture test-8":"TEST-8";}
   next.stationApproval=Link.ModelGrant(next);
   expectedCode=lab?"9900035082":"0000025089";
   next.serial=next.body=expectedCode.Substring(0,6);
   flash=populated();app.CopyTo(flash,0);
   Encoding.ASCII.GetBytes("HN\u0002\0"+expectedCode+"OK").CopyTo(flash,0xefe0);
   if(scenario=="blank")flash=Enumerable.Repeat((byte)255,65536).ToArray();
   if(scenario=="previous")flash=populated();
   if(scenario=="partial-record")Array.Clear(flash,0xefe0,16);
   if(scenario=="older")Encoding.ASCII.GetBytes("HN\u0001\0"+"0000105088OK").CopyTo(flash,0xffe0);
   var saved=flash.ToArray();
   int priorWipes=wipes,priorWrites=writes;
   normal=factory=markers=calls=assignments=0;
   flag=accepted=loseAck=swapped=otherProbe=badReset=false;
   var host=new ResetHost{job=next};
   int receipts=0;
   host.receipt=()=>{
    receipts++;
    Check.That(normal==0&&factory==2&&markers==2,"reset before receipt");
    if(scenario=="offline"&&receipts==1)throw new InvalidDataException("offline");
    if(scenario=="wrong-code")return new Receipt{recorded=true,lab=lab,body=next.body,code="invalid"};
    if(scenario=="wrong-mode")return new Receipt{recorded=true,lab=!lab,body=next.body,code=expectedCode,activation="00001"};
    swapped=scenario=="chip";otherProbe=scenario=="probe";loseAck=scenario=="lost-ack";
    if(scenario=="reply")box[16]=0;
    accepted=true;
    return new Receipt{recorded=true,lab=lab,body=next.body,code=expectedCode,activation=lab?"00001":null};
   };
   var session=new Session(next,host,new Link(next)){expectedUid=uid};
   session.SelectMemoryMode(!keep,uid);
   Action run=()=>session.Run((i,text)=>{});
   if(scenario=="offline"||scenario=="wrong-code"||scenario=="wrong-mode"){
    Reject(run);
    Check.That(!session.done&&session.awaiting&&normal==0&&!badReset,"reset without valid receipt");
    if(scenario!="offline"){
     Console.WriteLine("PASS invalid receipt: "+(lab?"lab ":"production ")+scenario+" ordinary="+normal);
     continue;
    }
    int checkpoint=calls;run();
    Check.That(calls==checkpoint&&receipts==2&&session.done,"replay touched board");
   }else run();
   bool fail=scenario=="chip"||scenario=="probe"||scenario=="reply"||loseAck;
   bool reset=!keep||scenario=="keep"||loseAck||scenario=="sa5-lab"||scenario=="new-model";
   Check.That(session.done&&!session.awaiting&&session.resetUnconfirmed==fail,"receipt state: "+scenario);
   Check.That(!badReset&&normal==(reset?1:0)&&markers==2&&factory==2&&!flag,"final reset sequence: "+scenario);
   Check.That(keep?flash.SequenceEqual(saved)&&wipes==priorWipes&&writes==priorWrites:
     wipes==priorWipes+1&&writes==priorWrites+1&&assignments==1,"memory changed on reset");
   int count=calls;Reject(run);Check.That(count==calls,"repeated completion touched board");
   Console.WriteLine("PASS receipt reset: "+(lab?"lab ":"production ")+scenario+" ordinary="+normal+" factory="+factory);
  }
  Link.Emulator=null;Link.TestImage=null;
  Console.WriteLine("PASS preserve 8 KiB, update, double read, erase once, UID, serial, bad image, incomplete erase and retention failure");
 }
 static void SpeedCases(){
  string sn="ABCDEF778899",fault="";
  int max=950,ids=0,lists=0;
  bool oxygen=false;
  var attempts=new System.Collections.Generic.List<int>();
  Link.Emulator=cmd=>{
   string line="ST-LINK SN : "+sn;
   if(cmd=="-l st-link"){
    lists++;
    if(fault=="swap"&&lists>1)return "ST-LINK SN : NEW12345";
    if(fault=="duplicate")return line+"\r\nST-LINK SN : Q";
    return line;
   }
   if(!cmd.Contains("mode=HOTPLUG -u ")||cmd.Contains("-rst"))throw new Exception("unsafe search");
   bool indexed=cmd.Contains(" index=0 ");
   if(!indexed&&!cmd.Contains(" sn="+sn+" "))throw new Exception("selector");
   int rate=Int32.Parse(cmd.Split(new[]{"freq="},StringSplitOptions.None)[1].Split(' ')[0]);
   bool capacity=cmd.Contains("0x1FFFF7CC");
   if(capacity)attempts.Add(rate);
   if(!indexed&&fault=="index")return "RC1 Error: DEV_NO_STLINK";
   if(rate>max)return "RC1 Error: DEV_CONNECT_ERR";
   if(fault=="protected")return "RC1 Error: DEV_CONNECT_ERR protection";
   byte[] data=capacity?new byte[]{(byte)(oxygen?32:64),0}:Enumerable.Range(1,12).Select(i=>(byte)i).ToArray();
   if(!capacity){
    ids++;
    if(fault=="blank")Array.Clear(data,0,data.Length);
    if(fault=="uid"&&ids==2)data[1]++;
    if(fault=="partial"&&ids==2)data=new byte[3];
   }
   File.WriteAllBytes(cmd.Split('"')[1],data);
   return (fault=="echo"?"ST-LINK SN : other":line)+"\r\nSWD freq : "+(rate==950?900:rate)+" KHz\r\nDevice ID : "+(oxygen?"0x444":"0x440");
  };
  Func<Connection> inspect=()=>{
   attempts.Clear();ids=lists=0;
   return Link.InspectTarget(true,()=>"usb",x=>{},oxygen,oxygen);
  };
  var first=inspect();
  Check.That(first.uid==Simulation.Id&&first.swdKHz==900&&first.swdReported&&ids==2&&attempts.SequenceEqual(new[]{4000,1800,950}),"negotiation");
  Check.That(inspect().uid==Simulation.Id&&attempts.SequenceEqual(new[]{950})&&ids==2,"preference");
  File.WriteAllText(Directory.GetFiles(Link.RateDirectory,Check.Hash(Encoding.UTF8.GetBytes(sn))+".txt").Single(),"950 -rst");
  Check.That(inspect().uid==Simulation.Id&&attempts.SequenceEqual(new[]{4000,1800,950}),"reject invalid preference");
  oxygen=true;max=100;
  Check.That(inspect().swdKHz==100&&attempts.SequenceEqual(new[]{950,4000,1800,400,100}),"stale preference");
  Check.That(inspect().uid==Simulation.Id&&attempts.Single()==100,"sensor preference");
  sn="BBAA002211FF";max=0;
  Check.That(inspect().uid==null&&attempts.SequenceEqual(new[]{4000,1800,950,400,100}),"per probe cache / exhausted speeds");
  fault="swap";Check.That(inspect().uid==null&&attempts.Count==1,"probe changed");
  max=4000;
  foreach(string f in new[]{"uid","blank","protected","echo","duplicate"}){
   fault=f;Check.That(inspect().uid==null&&attempts.Count==(f=="duplicate"?0:1),"fail closed "+f);
  }
  fault="partial";Check.That(inspect().uid==Simulation.Id&&ids==4&&attempts.SequenceEqual(new[]{4000,1800}),"short UID read");
  fault="";
  foreach(string bad in new[]{"","A -rst","ABCDEF01 -w","??","a/b",new string('a',65)}){
   sn=bad;Check.That(!inspect().probeReady&&attempts.Count==0,"invalid selector");
  }
  sn="Q";fault="index";
  Check.That(inspect().uid==Simulation.Id&&attempts.Count==2&&lists==4,"single short serial fallback");
  sn="Z";fault="";max=400;
  Check.That(inspect().uid==Simulation.Id&&attempts.SequenceEqual(new[]{4000,1800,950,400})&&lists==4,"short serial SWD failure");
  sn="Probe_3-A";fault="";max=4000;
  Check.That(inspect().uid==Simulation.Id&&attempts.Single()==4000,"alternative serial");
  Link.Emulator=null;
  Console.WriteLine("PASS SWD rates, reported clock, preference, stale cache, isolation, short serial, invalid/duplicate probe, swap, UID, partial read, protected target");
 }
 static void Reject(Action f){try{f();}catch(InvalidDataException){return;}throw new Exception("expected rejection");}
 static void OxygenBench(string path,bool modern=false){
  var bytes=File.ReadAllBytes(path);
  var t=modern?new OxygenTask{hash=Check.Hash(bytes),image="40add4118342e14b81716b42f2d3c38b34043b12f57ab3eef7276e49af75d6b1"}:null;
  if(!modern)Check.That(Check.Hash(bytes)==Link.OxygenHash&&!Link.Approved(Link.OxygenHash)&&!Link.Approved("lab:"+Link.OxygenHash),"Oxygen must stay off the controller lists");
  var mem=Enumerable.Repeat((byte)255,32768).ToArray();
  mem[0x6000]=17;mem[0x7801]=81;mem[0x7fff]=22;
  var uid=Enumerable.Range(1,12).Select(i=>(byte)i).ToArray();
  int writes=0,resets=0,seq=0,cap=32,last=0;
  bool corrupt=false,loseWrite=false,partialErase=false,loseErase=false;
  int erased=0;
  string temporary=null;
  Link.Emulator=cmd=>{
   if(cmd=="-l st-link")return modern?"ST-LINK SN : 1":"ST-LINK SN : 1122334455667788";
   if(modern&&cmd.Contains(" sn=1 "))return "RC1 Error: DEV_NO_STLINK";
   if(modern&&!cmd.Contains(" index=0 "))throw new Exception("unbound selector");
   if(modern&&!cmd.Contains(" freq=100 ")){
    if(!cmd.Contains("mode=HOTPLUG -u 0x1FFFF7CC"))throw new Exception("sensor changed rate");
    return "RC1 Error: DEV_CONNECT_ERR";
   }
   if(cmd.Contains(" -u ")){
    byte[] data;
    if(cmd.Contains("0x1FFFF7CC"))data=BitConverter.GetBytes((ushort)cap);
    else if(cmd.Contains("0x1FFFF7AC"))data=uid;
    else if(cmd.Contains("0x08000000"))data=mem;
    else{
     Check.That(cmd.Contains("0x20000F00"),"unexpected address");
     data=new byte[cmd.Contains(" 0x20 ")?32:36];BitConverter.GetBytes(modern?0x33334f32:0x32334f32).CopyTo(data,0);
     BitConverter.GetBytes(modern?3:2).CopyTo(data,4);uid.CopyTo(data,8);
     if(data.Length==36)BitConverter.GetBytes(++seq).CopyTo(data,32);
    }
    File.WriteAllBytes(cmd.Split('"')[1],data);
   }else if(cmd.EndsWith(" -e all")){
    Check.That(modern&&t.op=="reflash"&&cmd.Contains("mode=NORMAL"),"unexpected mass erase");
    erased++;mem=Enumerable.Repeat((byte)255,32768).ToArray();
    if(loseErase)return "RC1 Error: erase failed";
    if(partialErase)mem[32767]=1;
   }else if(cmd.Contains(" -w ")&&cmd.EndsWith("0x08000000 -v")){
    temporary=cmd.Split('"')[1];var code=File.ReadAllBytes(temporary);
    Check.That(code.Length==0x6000,"memory range");code.CopyTo(mem,0);writes++;
    if(loseWrite)return "RC1 Error: download failed";
    if(corrupt)mem[0x7801]++;
   }else if(cmd.EndsWith(" -rst"))resets++;
   else throw new Exception("unexpected operation");
   return modern?"ST-LINK SN : 1\r\nDevice ID : 0x444":"Device ID : 0x440";
  };
  if(modern)Check.That(Link.InspectTarget(true,()=>"usb",x=>{},true,true).uid==Simulation.Id,"managed probe");
  Action go=()=>new Link().ProgramOxygen(Simulation.Id,()=>bytes,i=>last=i,t);
  cap=64;Reject(go);cap=32;uid[0]=3;Reject(go);uid[0]=1;
  bytes[1]^=1;Reject(go);bytes[1]^=1;
  Check.That(writes==0&&resets==0,"wrote on failed checks");
  go();
  Check.That(last==6&&writes==1&&resets==1&&mem[0x6000]==17&&mem[0x7801]==81&&mem[0x7fff]==22&&!File.Exists(temporary),"oxygen verify");
  if(modern){go();Check.That(writes==1&&resets==1,"same firmware");}
  mem[0]=0;corrupt=true;Reject(go);
  Check.That(writes==2&&resets==1&&!File.Exists(temporary),"bad retention");
  mem[0]=0;corrupt=false;loseWrite=true;Reject(go);
  Check.That(writes==3&&resets==1&&!File.Exists(temporary),"lost response must not replay");
  Check.That(erased==0,"normal programming erased flash");
  if(modern){
   t.op="reflash";t.uid=Simulation.Id;loseWrite=false;
   Reject(go);t.eraseUid="other";Reject(go);t.eraseUid=t.uid;
   cap=64;Reject(go);cap=32;uid[0]=4;Reject(go);uid[0]=1;
   bytes[1]^=1;Reject(go);bytes[1]^=1;
   Check.That(erased==0&&writes==3,"wipe before authorization/image/identity");
   loseErase=true;Reject(go);loseErase=false;
   Check.That(erased==1&&writes==3&&resets==1,"lost erase repeated");
   partialErase=true;Reject(go);partialErase=false;
   Check.That(erased==2&&writes==3&&resets==1,"incomplete wipe");
   loseWrite=true;Reject(go);loseWrite=false;
   Check.That(erased==3&&writes==4&&resets==1,"lost write repeated");
   // A separately confirmed operation must reflash even an identical image.
   mem[0x7801]=29;go();
   Check.That(erased==4&&writes==5&&resets==2&&last==6&&mem.Skip(0x6000).All(x=>x==255),"reflash not clean");
   Console.WriteLine("PASS explicit reflash, missing and wrong UID, damaged HEX, lost erase, partial erase, lost write, fresh recovery");
  }
  Directory.Delete(Link.RateDirectory,true);
  Console.WriteLine((modern?"PASS R2.8":"PASS R2.1")+" real HEX, mock SWD, rejection, boundary, retention, reset, heartbeat, cleanup");
 }
 [STAThread] public static void Main(string[] args){
  if(args.Length==2&&args[0]=="--gateway213"){
   Console.OutputEncoding=new UTF8Encoding(false);
   Server.TestPort=int.Parse(args[1]);
   var gate213=new Server(new Ticket{protocol="HN-O2-83",secret=new string('a',64)},native213:true);
   try{
    gate213.SensorPermit(Simulation.Id,"fixture");
    gate213.SensorImage(Simulation.Id);
    Console.WriteLine("OK");
   }catch(InvalidDataException e){Console.WriteLine(e.Message);}
   return;
  }
  if(args.Length==3&&args[0]=="--desktop213"){AgentService.TestDesktop(args[1],int.Parse(args[2]));return;}
  if(args.Length==2&&args[0]=="--oxygen83"){OxygenBench(args[1],true);return;}
  if(args.Length==1&&args[0]=="--arm83"){OxygenArmFixture.Run();return;}
  if(args.Length==2&&args[0]=="--oxygen-session"){AgentService.TestCalibration(args[1]);return;}
  if(args.Length==2&&args[0]=="--oxygen-lab"){OxygenBench(args[1]);return;}
  if(args.Length==2&&args[0]=="--check-sa5-image"){
   var bytes=File.ReadAllBytes(args[1]);string hash=Check.Hash(bytes);
   Check.Image(bytes,hash,0xe000);
   var sample=new Order{sha256=hash,board="SOSHYA STM32F030C8",model="سوشیا 5 لیتری SA5",target="SA5",protocol=Check.Six,lab=true};
   Check.That(!Link.Allowed(sample),"unselected SA5");
   sample.stationApproval="lab:SA10:"+hash;Check.That(!Link.Allowed(sample),"SA10 grant on SA5");
   sample.stationApproval=Link.ModelGrant(sample);Check.That(Link.Allowed(sample),"SA5 lab denied");
   sample.lab=false;Check.That(!Link.Allowed(sample),"SA5 lab in production");
   sample.model="SA5";sample.stationApproval=Link.ModelGrant(sample);
   Check.That(Link.Allowed(sample),"explicit SA5 production grant denied");
   sample.lab=true;Check.That(!Link.Allowed(sample),"production as trial");
   sample.stationApproval=Link.ModelGrant(sample);
   sample.lab=true;sample.target="SA10";Check.That(!Link.Allowed(sample),"SA5 on SA10");
   sample.target="SA5";sample.model="SA50";Check.That(!Link.Allowed(sample),"wrong model");
   sample.model="SA5";sample.board="other";Check.That(!Link.Allowed(sample),"wrong board");
   sample.board="SOSHYA STM32F030C8";sample.sha256=new string('a',64);Check.That(!Link.Allowed(sample),"wrong hash");
   Console.WriteLine("PASS SA5 separate channel grants, exact target, hardware, digest and HEX bounds");return;
  }
  if(args.Length==2&&args[0]=="--check-managed-image"){
   var image=File.ReadAllBytes(args[1]);string hash=Check.Hash(image);
   Check.Image(image,hash,0xe000);
   var sample=new Order{sha256=hash,board="SOSHYA STM32F030C8",target="SA10",model="SA10",protocol=Check.Six,lab=true};
   Check.That(!Link.Allowed(sample),"unexpected pinned grant");
   sample.stationApproval=Link.ModelGrant(sample);Check.That(Link.Allowed(sample),"valid managed lab rejected");
   sample.lab=false;Check.That(!Link.Allowed(sample),"lab as production");
   sample.lab=true;sample.target="SA5";Check.That(!Link.Allowed(sample),"wrong model");
   sample.target="SA10";sample.sha256=new string('a',64);Check.That(!Link.Allowed(sample),"changed file");
   sample.sha256=hash;sample.board="OTHER";Check.That(!Link.Allowed(sample),"wrong hardware");
   Console.WriteLine("PASS managed test-only digest, channel, target, board and HEX bounds");return;
  }
  if(args.Length==2&&args[0]=="--check-lab-image"){
   var bytes=File.ReadAllBytes(args[1]);
   string digest=Check.Hash(bytes);
   Check.Image(bytes,digest,0xe000);
   Check.That(Link.Allowed(new Order{lab=true,sha256=digest,protocol=Check.Six}),"Missing lab approval");
   Check.That(!Link.Allowed(new Order{lab=false,sha256=digest,protocol=Check.Six}),"Lab file approved for production");
   Check.That(!Link.Allowed(new Order{lab=true,sha256=new string('0',64),protocol=Check.Six}),"Unexpected file accepted");
   Console.WriteLine("PASS lab-only installer release, HEX bounds and production denial, no SWD");return;
  }
  if(args.Length==2&&args[0]=="--check-hex-only"){
   var bytes=File.ReadAllBytes(args[1]);
   Check.Image(bytes,Check.Hash(bytes),0xe000);
   Console.WriteLine("PASS HEX structural bounds only, no SWD connection");return;
  }
  if(args.Length==2&&args[0]=="--managed-session"){
   Server.TestPort=Int32.Parse(args[1]);
   Check.That(Server.TestPort>0,"local test port missing");
   var ticket=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Ticket>(Console.ReadLine());
   ticket.origin="https://newcrm.nafasyar.com";
   var connection=new Server(ticket,null);var grant=connection.Inspect();
   Check.That(grant.lab==ticket.lab&&grant.stationApproval!=null&&Link.Allowed(grant)&&!Link.Approved((grant.lab?"lab:":"")+grant.sha256),"missing managed approval");
   Check.Image(connection.Fetch(new string('a',24)),grant.sha256,0xe000);
   if(grant.lab&&grant.target=="SA5")Check.That(grant.labEraseCheckedUid==new string('a',24)&&grant.eraseCheckedUid==null,"wrong lab erase grant");
   if(!grant.lab)Check.That(grant.eraseCheckedUid==new string('a',24)&&grant.labEraseCheckedUid==null,"wrong production grant");
   Console.WriteLine("PASS managed ticket and QC HEX over local HTTP, no embedded approval or USB");return;
  }
  if(args.Length==2&&args[0]=="--erase-http"){
   // The test transport replaces the network origin with loopback before every request.
   Server.TestPort=Int32.Parse(args[1]);
   Check.That(Server.TestPort>0&&Server.TestPort<=65535,"invalid loopback port");
   var test=new Ticket{body="000009",origin="https://newcrm.nafasyar.com",protocol=Check.Six,secret=new string('a',64)};
   var server=new Server(test);
   var order=server.Inspect();
   Check.That(order.eraseCheckedUid==null,"inspection granted erase");
   Check.Image(server.Fetch(Simulation.Id),order.sha256,0xe000);
   Console.WriteLine(order.eraseCheckedUid==Simulation.Id?"MATCH":"DENY");
   return;
  }
  if(args.Length==2&&args[0]=="--lab-http"){
   Console.OutputEncoding=new UTF8Encoding(false);
   var sample=new Ticket{body="990002",lab=true,protocol=Check.Six,secret=new string('a',64)};
   var server=new Server(sample,Int32.Parse(args[1]));
   try{
    var order=server.Inspect();
    Check.Image(server.Fetch(Simulation.Id),order.sha256,0xe000);
    var receipt=server.Record(Simulation.Id,"9900020000");
    Check.That(receipt.recorded&&receipt.body==sample.body&&receipt.lab,"invalid test receipt");
    Console.WriteLine("OK");
   }catch(InvalidDataException e){Console.WriteLine(e.Message);}
   return;
  }
  if(args.Length==2&&args[0]=="--integration"){AgentService.Integration(Int32.Parse(args[1]));return;}
  if(args.Length==2&&args[0]=="--emulated-swd"){
   var t=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Ticket>(Console.ReadLine());
   var server=new Server(t,Int32.Parse(args[1]));
   var job=server.Inspect();Link.TestImage=job.sha256;
   Link.Emulator=cmd=>{Console.WriteLine(cmd);Console.Out.Flush();return Console.ReadLine();};
   var run=new Session(job,server,new Link(job));
   App.Submit(run,(i,label)=>{});
   Check.That(run.done&&run.code==(job.protocol==Check.Six?"1239875087":Simulation.Code),"no receipt");
   Console.WriteLine("RESULT "+run.code);return;
  }
  string tmp=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(tmp);
  try{
   var store=new Store(tmp);
   var testOrder=new Simulation().Inspect();
   var t=new Ticket{body=testOrder.body,secret=new string('a',64),protocol=testOrder.protocol,origin="https://newcrm.nafasyar.com"};
   var data=new Pending{ticket=t,order=testOrder,uid=Simulation.Id,run="demo"};
   store.Save(data);
   var fresh=new Store(tmp);
   Check.That(store.agent==fresh.agent&&fresh.Load().code==null,"interrupted write");
   Check.That(AgentService.BusyReason(false,"idle",null)==null&&
     AgentService.BusyReason(true,"running",null)=="programming"&&
     AgentService.BusyReason(true,"running",fresh.Load())=="programming"&&
     AgentService.BusyReason(true,"done",null)=="finishing"&&
     AgentService.BusyReason(false,"uncertain",fresh.Load())=="production-unverified","production queue diagnosis");
   var retry=new Ticket{body="990004",origin=t.origin,protocol=Check.Six,lab=true};
   Check.That(!AgentService.CanStart(fresh.Load(),retry,Simulation.Id,true),"pending production replaced");
   var prod=new Simulation{six=true}.Inspect();
   var checkpoint=new Pending{order=prod,uid=Simulation.Id,ticket=new Ticket{origin=t.origin,protocol=Check.Six,body=prod.body,secret=t.secret}};
   fresh.Save(checkpoint);
   Check.That(!fresh.Load().beforeSerial,"unknown write must not auto return");
   checkpoint.fetching=true;fresh.Save(checkpoint);
   Check.That(AgentService.InterruptedReference(fresh.Load(),t.origin)==null&&AgentService.BusyReason(false,"failed",fresh.Load())=="fetch-failed","download pending");
   checkpoint.fetching=false;
   checkpoint.beforeSerial=true;fresh.Save(checkpoint);
   string marker=AgentService.InterruptedReference(fresh.Load(),t.origin);
   Check.That(fresh.Load().beforeSerial&&marker!=null&&marker.Length==64&&
     AgentService.InterruptedReference(fresh.Load(),"https://other.invalid")==null,"before serial recovery");
   checkpoint.beforeSerial=false;fresh.Save(checkpoint);
   Check.That(!fresh.Load().beforeSerial&&marker==AgentService.InterruptedReference(fresh.Load(),t.origin),"exchange boundary");
   checkpoint.code="0000025089";
   Check.That(AgentService.InterruptedReference(checkpoint,t.origin)==null,"never release receipt");
   Console.WriteLine("PASS production checkpoint, origin, exchange boundary and verified receipt exclusion");
   var oldTrial=new Simulation{six=true}.Inspect();
   oldTrial.lab=true;oldTrial.body=oldTrial.serial="990003";
   var stop=new Pending{order=oldTrial,uid=Simulation.Id,ticket=new Ticket{origin=t.origin,lab=true,protocol=Check.Six,body=oldTrial.body}};
   fresh.Save(stop);
   var prev=fresh.Load();
   Check.That(AgentService.BusyReason(false,"uncertain",prev)=="lab-unverified","unfinished lab diagnosis");
   Check.That(AgentService.CanStart(prev,retry,Simulation.Id,true)&&!AgentService.CanStart(prev,retry,Simulation.Id,false)
    &&!AgentService.CanStart(prev,t,Simulation.Id,true)&&!AgentService.CanStart(prev,retry,"other",true)
    &&!AgentService.CanStart(prev,prev.ticket,Simulation.Id,true),"lab recovery scope");
   prev.code="9900035082";fresh.Save(prev);
   Check.That(AgentService.BusyReason(false,"pending",fresh.Load())=="receipt"&&
     AgentService.BusyReason(true,"syncing",fresh.Load())=="syncing","receipt diagnosis");
   Console.WriteLine("PASS busy reasons: idle, programming, finishing, lab, production, receipt, syncing");
   Check.That(!AgentService.CanStart(fresh.Load(),retry,Simulation.Id,true),"pending receipt replaced");
   Console.WriteLine("PASS restart with unfinished same-chip lab only, production and receipt queues protected");
   data.code=Simulation.Code;fresh.Save(data);
   var pending=new Store(tmp).Load();
   Check.That(!Encoding.ASCII.GetString(File.ReadAllBytes(Path.Combine(tmp,"receipt.dat"))).Contains(t.secret),"plaintext");
   var host=new Simulation(){fault="offline"};
   var replay=new Session(pending.order,host,null){uid=pending.uid,code=pending.code,awaiting=true};
   Reject(()=>replay.Run((i,msg)=>{}));host.fault="";replay.Run((i,msg)=>{});
   Check.That(replay.done&&host.writes==0&&host.records==2,"replay");
   fresh.Clear();Check.That(fresh.Load()==null,"queue not cleared");
   Console.WriteLine("PASS DPAPI restart, interrupted job, offline receipt only, no board access");
  }finally{foreach(var f in Directory.GetFiles(tmp))File.Delete(f);Directory.Delete(tmp);}
  var sim=new Simulation();var s=new Session(sim,sim);
  var six=sim.Inspect();six.protocol=Check.Six;six.body=six.serial="123987";
  Check.Match(six,Simulation.Id,"1239875087");
  Reject(()=>Check.Match(six,Simulation.Id,"1239875088"));
  six.body="123988";Reject(()=>new Link(six));
  six.body=six.serial="000001";Check.Match(six,Simulation.Id,"0000015080");
  six.body=six.serial="999999";Check.Match(six,Simulation.Id,"9999995083");
  six.body=six.serial="000000";Reject(()=>new Link(six));
  var invalid=sim.Inspect();invalid.serial="00000";Reject(()=>new Link(invalid));
  Action<int,string> progress=(i,t)=>{};
  sim.fault="bad image";Reject(()=>s.Run(progress));Check.That(sim.writes==0,"write attempted");
  sim.fault="mismatch";Reject(()=>s.Run(progress));Check.That(sim.records==0,"posted mismatch");
  sim.fault="offline";Reject(()=>s.Run(progress));int n=sim.writes;
  sim.fault="";s.Run(progress);Check.That(s.done&&sim.writes==n&&s.code=="0000105088","retry");
  Reject(()=>s.Run(progress));
  Reject(()=>Link.ConfirmRelease(s.order.sha256));
  Reject(()=>Check.Match(s.order,Simulation.Id,"0000105080"));
  Reject(()=>Check.Match(s.order,"1102030405060708090a0b0c",Simulation.Code));
  foreach(var value in new[]{"E6:EF","C01F0020:00200020","00040800F2:00040801F1","00000001FF:","0A0000:0AF000"}){
   var p=value.Split(':');var b=Encoding.ASCII.GetBytes(Encoding.ASCII.GetString(Simulation.Sample).Replace(p[0],p[1]));
   Reject(()=>Check.Image(b,Check.Hash(b)));
  }
  Console.WriteLine("PASS HEX, serial, UID, readback, duplicate, retry without reflashing, preview guard");
  var moved=new Simulation();var pinned=new Session(moved,moved){expectedUid="aaaaaaaaaaaaaaaaaaaaaaaa"};
  Reject(()=>pinned.Run(progress));Check.That(moved.writes==0,"swapped chip");
  int calls=0;
  Func<int> add=()=>{calls++;return 0;};
  Action wait=()=>{};
  Func<StationDriver.State> absent=()=>StationDriver.State.Absent;
  Func<StationDriver.State> ready=()=>StationDriver.State.Ready;
  Check.That(StationDriver.Ensure(()=>true,ready,add,wait).ok&&calls==0,"skip healthy driver");
  Check.That(StationDriver.Ensure(()=>calls>0,absent,add,wait).ok&&calls==1,"automatic offline staging");
  calls=0;
  Check.That(StationDriver.Ensure(()=>true,()=>calls>0?StationDriver.State.Ready:StationDriver.State.Fault,add,wait).ok&&calls==1,"repair yellow mark");
  Check.That(!StationDriver.Ensure(()=>false,absent,add,wait).ok,"zero exit without published inf");
  Check.That(!StationDriver.Ensure(()=>true,()=>StationDriver.State.Fault,add,wait).ok,"persistent USB fault");
  Check.That(!StationDriver.Ensure(()=>true,()=>StationDriver.State.Unknown,add,wait).ok,"unverified device");
  Check.That(StationDriver.Ensure(()=>false,absent,()=>3010,wait).code==3010,"restart");
  Check.That(StationDriver.Ensure(()=>false,absent,()=>{throw new System.ComponentModel.Win32Exception(1223);},wait).code==1223,"UAC cancel");
  Check.That(!StationDriver.Ensure(()=>false,absent,()=>5,wait).ok,"access denied");
  Check.That(!StationDriver.Ensure(()=>false,absent,()=>259,wait).ok,"no matching driver");
  calls=0;
  Check.That(StationDriver.Ensure(()=>calls>0,absent,()=>{calls++;return 259;},wait).ok,"staged with cable disconnected");
  Console.WriteLine("PASS automatic USB driver, staging, repair, cancellation, failure, restart, verification");
  byte divisor;
  Check.That(OxygenPort.Clock(400,out divisor)==240&&divisor==15&&OxygenPort.Clock(950,out divisor)==950&&divisor==3&&OxygenPort.Clock(100,out divisor)==100&&divisor==40,"V2 speeds");
  SpeedCases();
  MemoryCases();
  var app=new Application();
  var noTool=Link.Inspect(false,()=>"در USB دیده شد",c=>{throw new Exception();});
  Check.That(!noTool.toolReady&&noTool.uid==null&&noTool.advice!=null,"missing tools");
  int reads=0;
  string probe="ST-LINK SN : 0123456789ABCDEF";
  Link.Emulator=cmd=>"No ST-Link detected!";
  var noUsb=Link.Inspect(true,()=>"درایور USB را بررسی کنید",c=>{});
  Check.That(!noUsb.probeReady&&noUsb.uid==null&&noUsb.advice!=null,"USB");
  new App().Shot("driver.png",false,noUsb);
  Link.Emulator=cmd=>probe+"\n"+probe;
  Check.That(!Link.Inspect(true,()=>"USB",c=>{}).probeReady,"two probes");
  Link.Emulator=cmd=>cmd=="-l st-link"?probe:"RC1 Error: DEV_CONNECT_ERR";
  var noBoard=Link.Inspect(true,()=>"USB",c=>{});
  Check.That(noBoard.probeReady&&noBoard.uid==null&&noBoard.advice!=null,"missing board");
  new App().Shot("no-board.png",false,noBoard);
  Link.Emulator=cmd=>{
   if(cmd=="-l st-link")return probe;
   Check.That(cmd.Contains("mode=HOTPLUG -u "),"preflight may only read");
   reads++;
   File.WriteAllBytes(cmd.Split('"')[1],cmd.Contains("0x1FFFF7CC")?new byte[]{64,0}:new byte[]{1,2,3,4,5,6,7,8,9,10,11,12});
   return "Device ID : 0x440";
  };
  var ok=Link.Inspect(true,()=>"USB",c=>{});
  Check.That(ok.probeReady&&ok.uid==Simulation.Id&&reads==3&&ok.swdKHz==400&&!ok.swdReported,"read-only preflight");
  Check.That(Link.InspectTarget(true,()=>"USB",c=>{},true).uid==null,"64KB is not an oxygen target");
  string device="0x440";
  Link.Emulator=cmd=>{
   if(cmd=="-l st-link")return probe;
   Check.That(cmd.Contains("mode=HOTPLUG -u ")&&!cmd.Contains("-rst"),"sensor probe must only read");
   File.WriteAllBytes(cmd.Split('"')[1],cmd.Contains("0x1FFFF7CC")?new byte[]{32,0}:new byte[]{1,2,3,4,5,6,7,8,9,10,11,12});
   return "Device ID : "+device;
  };
  Check.That(Link.InspectTarget(true,()=>"USB",c=>{},true).uid==Simulation.Id,"sensor probe");
  Check.That(Link.Inspect(true,()=>"USB",c=>{}).uid==null,"32KB cannot open a board order");
  device="0x444";
  Check.That(Link.InspectTarget(true,()=>"USB",c=>{},true).uid==null,"wrong family");
  Console.WriteLine("PASS isolated sensor probe, wrong family and 32/64 KB cross rejection");
  new App().Shot("start.png",false,ok);new App().Shot("completed.png",true);
  new App().MemoryShot("erase.png",ok,true);new App().MemoryShot("keep.png",ok,false);
  Console.WriteLine("PASS missing tools, USB, duplicate probes, missing target, read-only preflight and swapped chip");
  Console.WriteLine("PASS WPF render");
  Directory.Delete(Link.RateDirectory,true);
 }
}
}
