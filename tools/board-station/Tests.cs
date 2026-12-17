using System;
using System.IO;
using System.Text;
using System.Windows;
namespace HamNafas{
class Tests {
 static void Reject(Action f){try{f();}catch(InvalidDataException){return;}throw new Exception("expected rejection");}
 [STAThread] public static void Main(string[] args){
  if(args.Length==2&&args[0]=="--integration"){
   var t=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Ticket>(Console.In.ReadToEnd());
   var device=new Simulation();
   var job=new Session(new Server(t,Int32.Parse(args[1])),device);
   App.Submit(job,(i,label)=>{}); Check.That(job.done&&job.code==Simulation.Code&&device.writes==1,"receipt or duplicate write");return;
  }
  if(args.Length==2&&args[0]=="--emulated-swd"){
   var t=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Ticket>(Console.ReadLine());
   var server=new Server(t,Int32.Parse(args[1]));
   var job=server.Inspect();Link.TestImage=job.sha256;
   Link.Emulator=cmd=>{Console.WriteLine(cmd);Console.Out.Flush();return Console.ReadLine();};
   var run=new Session(job,server,new Link(job));
   App.Submit(run,(i,label)=>{});
   Check.That(run.done&&run.code==Simulation.Code,"no receipt");
   Console.WriteLine("RESULT "+run.code);return;
  }
  var sim=new Simulation();var s=new Session(sim,sim);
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
  Check.That(ok.probeReady&&ok.uid==Simulation.Id&&reads==2,"read-only preflight");
  new App().Shot("start.png",false,ok);new App().Shot("completed.png",true);
  Console.WriteLine("PASS missing tools, USB, duplicate probes, missing target, read-only preflight and swapped chip");
  Console.WriteLine("PASS WPF render");
 }
}
}
