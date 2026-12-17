using System;
using System.IO;
using System.Linq;
using System.ComponentModel;
using System.Diagnostics;
using System.Management;
using System.Threading;

namespace HamNafas {
internal static class StationDriver {
 internal enum State { Unknown, Absent, Ready, Fault }
 internal sealed class Result {
  internal readonly bool ok;
  internal readonly int code;
  internal readonly string text;
  internal Result(int code,string text){this.ok=code==0;this.code=code;this.text=text;}
 }
 // Compare the published OEM INF to the exact bundled INF. A file in the
 // extraction folder alone does not mean Windows has staged the driver.
 internal static bool Published(string inf){
  var expected=File.ReadAllBytes(inf);
  string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"INF");
  foreach(var file in new DirectoryInfo(dir).EnumerateFiles("oem*.inf")){
   try{
    if(file.Length==expected.Length&&File.ReadAllBytes(file.FullName).SequenceEqual(expected))return true;
   }catch(IOException){}catch(UnauthorizedAccessException){}
  }
  return false;
 }
 internal static State Probe(){
  try{
   using(var query=new ManagementObjectSearcher("SELECT ConfigManagerErrorCode,Service FROM Win32_PnPEntity WHERE Present=True AND DeviceID LIKE 'USB%VID_0483&PID_3748%'")){
    query.Options.Timeout=TimeSpan.FromSeconds(4);
    var state=State.Absent;
    using(var devices=query.Get())foreach(ManagementObject device in devices){
     using(device){
      if(device["ConfigManagerErrorCode"]==null||Convert.ToInt32(device["ConfigManagerErrorCode"])!=0||
         !string.Equals(device["Service"] as string,"WinUSB",StringComparison.OrdinalIgnoreCase))return State.Fault;
      state=State.Ready;
     }
    }
    return state;
   }
  }catch(Exception){return State.Unknown;}
 }
 static int Add(string inf){
  var start=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"pnputil.exe"),"/add-driver \""+inf+"\" /install"){
   UseShellExecute=true,Verb="runas",WorkingDirectory=Environment.SystemDirectory,WindowStyle=ProcessWindowStyle.Hidden};
  using(var p=Process.Start(start)){p.WaitForExit();return p.ExitCode;}
 }
 internal static Result Install(string inf){
  return Ensure(()=>Published(inf),Probe,()=>Add(inf),()=>Thread.Sleep(600));
 }
 internal static Result Ensure(Func<bool> published,Func<State> probe,Func<int> add,Action delay){
  try{
   bool staged=published();
   State state=probe();
   if(!staged||state==State.Fault){
    int code=add();
    if(code==3010)return new Result(code,"برای تکمیل نصب درایور، ویندوز را دوباره راه‌اندازی کنید. سپس ایستگاه را باز کنید.");
    if(code!=0&&code!=259)return new Result(code,"نصب درایور تأیید نشد. کد ویندوز "+code);
    for(int i=0;i<6;i++){
     if(i>0)delay();
     staged=published();state=probe();
     if(staged&&(state==State.Absent||state==State.Ready))break;
    }
   }
   if(!staged)return new Result(2,"ثبت درایور در ویندوز تأیید نشد. مجوز مدیر ویندوز را بررسی کنید.");
   if(state==State.Unknown)return new Result(3,"درایور ثبت شد اما بررسی وضعیت USB ممکن نشد.");
   if(state==State.Fault)return new Result(4,"ویندوز هنوز برای ST-LINK خطا نشان می‌دهد. کابل را جدا و دوباره وصل کنید.");
   return new Result(0,state==State.Ready?"ویندوز ST-LINK را شناسایی کرد.":"درایور در ویندوز ثبت شد. اکنون ST-LINK را وصل کنید.");
  }catch(Win32Exception e){
   return new Result(e.NativeErrorCode==1223?1223:5,e.NativeErrorCode==1223?"اجازهٔ مدیر ویندوز لغو شد. درایور نصب نشد.":"اجرای نصب درایور ممکن نشد. کد ویندوز "+e.NativeErrorCode);
  }catch(Exception){return new Result(6,"بررسی درایور انجام نشد. فایل نصب و دسترسی ویندوز را بررسی کنید.");}
 }
}
}
