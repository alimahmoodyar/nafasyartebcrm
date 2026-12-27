// Compiled only by the isolated test runner. No USB or ST-Link.
using System;
using System.Web.Script.Serialization;
namespace HamNafas {
internal sealed class OxygenArmFixture:IOxygenPort {
 public void Dispose(){}
 public byte[] Read(uint a,int n){
  Console.WriteLine("R "+a+" "+n);
  return Convert.FromBase64String(Console.ReadLine());
 }
 public void Request(uint[] args,uint token){
  Console.WriteLine("W "+String.Join(",",args)+","+token);
  Check.That(Console.ReadLine()=="OK","uncertain");
 }
 internal static void Run(){
  var j=new JavaScriptSerializer();
  Oxygen83 session=null;
  string line;
  while((line=Console.ReadLine())!=null){
   if(line.StartsWith("http ")){
    var fields=line.Split(' ');
    int port=int.Parse(fields[1]);
    var host=new Server(new Ticket{protocol="HN-O2-83",secret=fields[2]},port);
    var grant=host.SensorPermit(fields[3],fields[4]);
    Check.That(grant.op=="program"&&grant.uid==fields[3]&&grant.run==fields[4],"authorization");
    var bytes=host.SensorImage(grant.uid);
    Check.That(Check.Hash(bytes)==grant.hash,"sensor image");
    host.SensorReport(grant.uid,new {status="ok",detail="local station fixture"});
    Console.WriteLine("OK");
    continue;
   }
   if(line=="live"){Console.WriteLine("RESULT "+j.Serialize(session.Live()));continue;}
   var t=j.Deserialize<OxygenTask>(line);
   if(t.op=="connect")session=new Oxygen83(t,()=>new OxygenArmFixture());
   object receipt=null;
   var result=session.Execute(t,()=>{throw new Exception();},r=>receipt=r);
   Console.WriteLine("RESULT "+j.Serialize(new {receipt,result}));
  }
 }
}
}
