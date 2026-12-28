// Compiled only by the isolated test runner. No USB or ST-Link.
using System;
using System.Web.Script.Serialization;
namespace HamNafas {
internal sealed class OxygenArmFixture:IOxygenPort {
 public void Dispose(){}
 public byte[] Read(uint a,int n){
  Console.WriteLine("R "+a+" "+n);
  var buffer=Console.ReadLine();
  if(buffer=="drop")throw new OxygenFault("usb","disconnected");
  return Convert.FromBase64String(buffer);
 }
 public void Request(uint[] args,uint token){
  Console.WriteLine("W "+String.Join(",",args)+","+token);
  Check.That(Console.ReadLine()=="OK","uncertain");
 }
 internal static void Run(){
  var j=new JavaScriptSerializer();
  Oxygen83 session=null;int opens=0;bool reconnect=false;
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
   if(line=="live"){
    int count=opens;
    try{
     var live=session.Live();
     Check.That(opens==count+(reconnect?1:0),"unexpected port reopen count");
     reconnect=false;Console.WriteLine("RESULT "+j.Serialize(live));
    }catch(OxygenFault e){
     reconnect=true;Console.WriteLine("RESULT "+j.Serialize(new {fault=e.kind}));
    }
    continue;
   }
   var t=j.Deserialize<OxygenTask>(line);
   if(t.op=="connect"||t.op=="reflash"){
    if(session!=null)session.Dispose();
    reconnect=false;
    opens=0;session=new Oxygen83(t,()=>{opens++;return new OxygenArmFixture();});
   }
   object receipt=null;
   var result=session.Execute(t,()=>{
    Check.That(t.op=="reflash","unexpected program");
    Console.WriteLine("ERASE");Check.That(Console.ReadLine()=="OK","reflash");
   },r=>receipt=r);
   Console.WriteLine("RESULT "+j.Serialize(new {receipt,result}));
  }
 }
}
}
