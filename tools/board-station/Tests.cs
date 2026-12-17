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
  var app=new Application();new App().Shot("start.png",false);new App().Shot("completed.png",true);
  Console.WriteLine("PASS WPF render");
 }
}
}
