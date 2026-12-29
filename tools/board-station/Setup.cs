using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Linq;
using System.ServiceProcess;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
using HamNafas;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[assembly: AssemblyVersion("1.0.18.0")]
[assembly: AssemblyFileVersion("1.0.18.0")]

class Setup {
 static void Panel(string dir,bool test){
  using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("panel213.zip")){
   if(stream==null)return;
   var root=Path.Combine(dir,"O213");
   Directory.CreateDirectory(root);
   if((File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)throw new IOException();
   using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
    foreach(var item in zip.Entries){
     var name=Path.GetFullPath(Path.Combine(root,item.FullName));
     if(!name.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
     Directory.CreateDirectory(Path.GetDirectoryName(name));
     for(var parent=Path.GetDirectoryName(name);parent!=root;parent=Path.GetDirectoryName(parent))
      if((File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0)throw new IOException();
     if(File.Exists(name)&&(File.GetAttributes(name)&FileAttributes.ReparsePoint)!=0)throw new IOException();
     item.ExtractToFile(name,true);
    }
   }
   var python=Path.Combine(root,@"Runtime\pythonw.exe");
   var launcher=Path.Combine(root,"bridge.pyw");
   if(!File.Exists(python)||!File.Exists(launcher)||!File.Exists(Path.Combine(root,@"Panel-2.13.0\Panel.pyw")))throw new InvalidDataException();
   if(test)return;
   using(var key=Microsoft.Win32.Registry.LocalMachine.CreateSubKey(@"Software\Classes\hn-o213")){
    key.SetValue("","URL:HamNafas oxygen 2.13");
    key.SetValue("URL Protocol","");
    using(var cmd=key.CreateSubKey(@"shell\open\command"))
     cmd.SetValue("","\""+python+"\" -I -B \""+launcher+"\" \"%1\"");
   }
  }
 }
 static readonly bool offline=Assembly.GetExecutingAssembly().GetManifestResourceNames().Contains("st.zip");
 static void InstallTools(string dir){
  if(!offline)return;
  stage="آماده‌سازی ابزار ارتباطی ST";
  var root=Path.Combine(dir,"ST-2.24");
  Directory.CreateDirectory(root);
  using(var source=Assembly.GetExecutingAssembly().GetManifestResourceStream("st.zip"))
  using(var zip=new ZipArchive(source,ZipArchiveMode.Read))
  using(var sha=System.Security.Cryptography.SHA256.Create()){
   foreach(var entry in zip.Entries){
    var file=Path.GetFullPath(Path.Combine(root,entry.FullName));
    if(!file.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
    Directory.CreateDirectory(Path.GetDirectoryName(file));
    if(File.Exists(file)){
     using(var old=File.OpenRead(file))
     using(var fresh=entry.Open())
      if(old.Length==entry.Length&&sha.ComputeHash(old).SequenceEqual(sha.ComputeHash(fresh)))continue;
    }
    var tmp=file+"."+Guid.NewGuid().ToString("N");
    try{
     entry.ExtractToFile(tmp);
     if(File.Exists(file))File.Replace(tmp,file,null);else File.Move(tmp,file);
    }finally{if(File.Exists(tmp))File.Delete(tmp);}
   }
  }
  foreach(var name in new[]{@"bin\STM32_Programmer_CLI.exe",@"driver\stlink_dbg_winusb.inf",@"driver\STLinkDbgWinUSB_x64.cat","LICENSE","LICENSE.THIRDPARTY"})
   if(!File.Exists(Path.Combine(root,name)))throw new InvalidDataException("بستهٔ ارتباطی ناقص است.");
 }
 const string AppFile="HamNafasStation.exe";
 static string stage="آماده‌سازی";
 static string Extract(string dir){
  Directory.CreateDirectory(dir);
  string target=Path.Combine(dir,AppFile);
  string tmp=Path.Combine(dir,Guid.NewGuid().ToString("N")+".tmp");
  try{
   using(var src=Assembly.GetExecutingAssembly().GetManifestResourceStream("station.exe"))
   using(var dst=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){src.CopyTo(dst);}
   if(!File.Exists(target))File.Move(tmp,target);
   else if(!File.ReadAllBytes(tmp).SequenceEqual(File.ReadAllBytes(target)))File.Replace(tmp,target,null);
   return target;
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 const string Service="HamNafasBoard",Prefix="http://127.0.0.1:18746/hn/";
 static void Run(string program,string args){
  var si=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,program),args){UseShellExecute=false,CreateNoWindow=true};
  using(var p=Process.Start(si)){
   if(!p.WaitForExit(30000)||p.ExitCode!=0)throw new IOException(program+" اجرا نشد.");
  }
 }
 static string Install(string dir,bool test){
  stage="نصب سرویس ایستگاه";
  Directory.CreateDirectory(dir);
  if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException();
  string vault=Path.Combine(dir,"private");
  if(Directory.Exists(vault)&&(File.GetAttributes(vault)&FileAttributes.ReparsePoint)!=0)throw new IOException();
  var security=new DirectorySecurity();
  security.SetAccessRuleProtection(true,false);
  foreach(var sid in new[]{WellKnownSidType.LocalSystemSid,WellKnownSidType.BuiltinAdministratorsSid,WellKnownSidType.LocalServiceSid})
   security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid,null),sid==WellKnownSidType.LocalServiceSid?FileSystemRights.Modify:FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
  if(test)security.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
  Directory.CreateDirectory(vault,security);Directory.SetAccessControl(vault,security);
  var target=Extract(dir);
  InstallTools(dir);
  Panel(dir,test);
  return target;
 }
 static void CheckPackage(){
  string id=Guid.NewGuid().ToString("N"),root=Path.Combine(Path.GetTempPath(),id);
  string dir=Path.Combine(root,"برنامه");
  try{
   var target=Install(dir,true);
   Install(dir,true);
   if(offline){
    var start=new ProcessStartInfo(Path.Combine(dir,@"ST-2.24\bin\STM32_Programmer_CLI.exe"),"--version"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true};
    using(var p=Process.Start(start)){
     var version=p.StandardOutput.ReadToEnd();
     if(!p.WaitForExit(12000)||p.ExitCode!=0||!version.Contains("2.24.0"))throw new InvalidDataException("ST version");
    }
   }
   if(!Directory.GetAccessControl(Path.Combine(dir,"private")).AreAccessRulesProtected||
      !File.ReadAllBytes(target).SequenceEqual(File.ReadAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,AppFile))))throw new InvalidDataException();
  }finally{
   if(Directory.Exists(dir)&&Path.GetFullPath(dir)==Path.Combine(Path.GetFullPath(Path.GetTempPath()),id,"برنامه"))Directory.Delete(dir,true);
   if(Directory.Exists(root))Directory.Delete(root);
  }
 }
 [STAThread] static int Main(string[] args){
  try{
   if(args.Length==1&&args[0]=="--check"){CheckPackage();return 0;}
   if(args.Length!=0)return 1;
   if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)){
    var prompt=new ProcessStartInfo(Application.ExecutablePath){UseShellExecute=true,Verb="runas"};
    using(var p=Process.Start(prompt)){p.WaitForExit();return p.ExitCode;}
   }
   if(MessageBox.Show("سرویس پس‌زمینهٔ پروگرام هم‌نفس و متعلقات ایستگاه نصب شوند؟\nپروگرام در حال انجام نباشد. برنامهٔ قدیمی را ببندید و پروگرامر را از USB جدا کنید.","نصب ایستگاه برد ۱٫۰٫۱۸",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return 0;
   var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"HamNafasBoard");
   var exists=ServiceController.GetServices().Any(x=>x.ServiceName==Service);
   if(exists){
    using(var service=new ServiceController(Service)){
     if(service.Status!=ServiceControllerStatus.Stopped){
      service.Stop();service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(75));
     }
    }
   }
   var target=Install(dir,false);
   var reboot=false;
   if(offline){
    stage="نصب و بررسی درایور ST-LINK";
    while(true){
     var result=StationDriver.Install(Path.Combine(dir,@"ST-2.24\driver\stlink_dbg_winusb.inf"));
     if(result.ok||result.code==3010){reboot=!result.ok;break;}
     if(MessageBox.Show(result.text,stage,MessageBoxButtons.RetryCancel,MessageBoxIcon.Warning)!=DialogResult.Retry)return result.code;
    }
   }
   stage="ثبت سرویس ویندوز";
   Run("sc.exe",(exists?"config ":"create ")+Service+" binPath= \"\\\""+target+"\\\"\" start= auto obj= \"NT AUTHORITY\\LocalService\" DisplayName= \"HamNafas Board Station\"");
   Run("sc.exe","failure "+Service+" reset= 86400 actions= restart/15000/restart/60000/restart/120000");
   if(exists)try{Run("netsh.exe","http delete urlacl url="+Prefix);}catch(IOException){}
   Run("netsh.exe","http add urlacl url="+Prefix+" sddl=D:(A;;GX;;;LS)");
   stage="بررسی اجرای سرویس";
   using(var service=new ServiceController(Service)){
    service.Start();service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(25));
   }
   if(String.IsNullOrWhiteSpace(File.ReadAllText(Path.Combine(dir,"private","fingerprint.txt")))) throw new IOException("شناسهٔ سرویس ساخته نشد.");
   MessageBox.Show("ایستگاه نصب شد و در پس‌زمینه اجرا می‌شود.\n"+(reboot?"راه‌اندازی دوبارهٔ ویندوز لازم است.\n":"")+"با حساب خودتان در هم‌نفس و نقش «مسئول پروگرام برد» وارد ایستگاه پروگرام شوید.","ایستگاه برد");
   return reboot?3010:0;
  }catch(Exception e){
   if(args.Length==0)MessageBox.Show("مرحلهٔ «"+stage+"» انجام نشد.\n"+e.Message,"ایستگاه برد هم‌نفس",MessageBoxButtons.OK,MessageBoxIcon.Error);
   else Console.Error.WriteLine(stage+" "+e.GetType().Name);
   return 2;
  }
 }
}
