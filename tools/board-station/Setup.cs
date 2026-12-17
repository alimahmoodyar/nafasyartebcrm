using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Linq;
using Microsoft.Win32;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
using HamNafas;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[assembly: AssemblyVersion("0.5.0.0")]
[assembly: AssemblyFileVersion("0.5.0.0")]

// WScript.Shell can narrow the destination path to the system ANSI code page.
// Persist the link via the Windows Unicode shell interfaces, including on updates.
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellLinkW {
 void GetPath([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder path,int count,IntPtr findData,uint flags);
 void GetIDList(out IntPtr list);
 void SetIDList(IntPtr list);
 void GetDescription([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder value,int count);
 void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string value);
 void GetWorkingDirectory([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder value,int count);
 void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string value);
 void GetArguments([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder value,int count);
 void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string value);
 void GetHotkey(out short key);
 void SetHotkey(short key);
 void GetShowCmd(out int show);
 void SetShowCmd(int show);
 void GetIconLocation([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder value,int count,out int index);
 void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path,int index);
 void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path,uint reserved);
 void Resolve(IntPtr hwnd,uint flags);
 void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
}
class Setup {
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
 const string AppFile="HamNafasStation.exe", Shortcut="ایستگاه برد هم‌نفس.lnk";
 const string ProgId="HamNafas.StationJob", CommandKey=ProgId+@"\shell\open\command";
 static string stage="آماده‌سازی";
 static IShellLinkW NewLink(){
  return (IShellLinkW)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
 }
 static void VerifyLink(string name,string target){
  var link=NewLink();
  try{
   ((IPersistFile)link).Load(name,0);
   var path=new StringBuilder(32768);link.GetPath(path,path.Capacity,IntPtr.Zero,4);
   var args=new StringBuilder(32768);link.GetArguments(args,args.Capacity);
   if(!string.Equals(path.ToString(),target,StringComparison.OrdinalIgnoreCase)||args.Length!=0)
    throw new IOException("میان‌بر موجود به این برنامه اشاره نمی‌کند.");
  }finally{Marshal.FinalReleaseComObject(link);}
 }
 static void CreateLink(string desktop,string target){
  if(string.IsNullOrEmpty(desktop)||!Directory.Exists(desktop))throw new DirectoryNotFoundException();
  string name=Path.Combine(desktop,Shortcut);
  if(File.Exists(name)){VerifyLink(name,target);return;}
  var link=NewLink();
  try{
   link.SetPath(target);link.SetWorkingDirectory(Path.GetDirectoryName(target));
   ((IPersistFile)link).Save(name,true);
  }finally{Marshal.FinalReleaseComObject(link);}
  VerifyLink(name,target);
 }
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
 static void Register(RegistryKey classes,string target){
  string command="\""+target+"\" \"%1\"";
  using(var ext=classes.CreateSubKey(".hnjob"))
  using(var key=classes.CreateSubKey(CommandKey)){
   string previous=(string)ext.GetValue(""),handler=(string)key.GetValue("");
   if((!string.IsNullOrEmpty(previous)&&previous!=ProgId)||
      (!string.IsNullOrEmpty(handler)&&!string.Equals(handler,command,StringComparison.OrdinalIgnoreCase)))
    throw new IOException("برای این پسوند برنامهٔ دیگری ثبت شده است.");
   key.SetValue("",command);ext.SetValue("",ProgId);
   if((string)ext.GetValue("")!=ProgId||(string)key.GetValue("")!=command)throw new IOException();
  }
 }
 static string Install(string dir,string desktop,RegistryKey classes){
  stage="کپی برنامه";
  var target=Extract(dir);
  InstallTools(dir);
  stage="ساخت میان‌بر روی دسکتاپ";
  CreateLink(desktop,target);
  stage="ثبت پسوند .hnjob";
  Register(classes,target);
  return target;
 }
 static void CheckPackage(){
  string id=Guid.NewGuid().ToString("N"),root=Path.Combine(Path.GetTempPath(),id);
  string desktop=Path.Combine(root,"میز کار"),dir=Path.Combine(root,"برنامه");
  string sandbox=@"Software\HamNafasStationTest-"+id;
  Directory.CreateDirectory(desktop);
  try{
   using(var keys=Registry.CurrentUser.CreateSubKey(sandbox)){
    string target=Install(dir,desktop,keys);
    Install(dir,desktop,keys);
    if(offline){
     var start=new ProcessStartInfo(Path.Combine(dir,@"ST-2.24\bin\STM32_Programmer_CLI.exe"),"--version"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true};
     using(var p=Process.Start(start)){
      var version=p.StandardOutput.ReadToEnd();
      if(!p.WaitForExit(12000)||p.ExitCode!=0||!version.Contains("2.24.0"))throw new InvalidDataException("ST version");
     }
    }
    VerifyLink(Path.Combine(desktop,Shortcut),target);
    if(!File.ReadAllBytes(target).SequenceEqual(File.ReadAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,AppFile))))throw new InvalidDataException();
    using(var key=keys.OpenSubKey(CommandKey))
     if((string)key.GetValue("")!="\""+target+"\" \"%1\"")throw new InvalidDataException();
   }
  }finally{
   Registry.CurrentUser.DeleteSubKeyTree(sandbox,false);
   File.Delete(Path.Combine(desktop,Shortcut));File.Delete(Path.Combine(dir,AppFile));
   Directory.Delete(desktop);
   if(Directory.Exists(dir)&&Path.GetFullPath(dir)==Path.Combine(Path.GetFullPath(Path.GetTempPath()),id,"برنامه"))Directory.Delete(dir,true);
   Directory.Delete(root);
  }
 }
 [STAThread] static int Main(string[] args){
  try{
   if(args.Length==1&&args[0]=="--check"){CheckPackage();return 0;}
   if(args.Length!=0)return 1;
   if(MessageBox.Show("ایستگاه پروگرام هم‌نفس ۰٫۵ برای کاربر فعلی نصب و میان‌بر ساخته شود؟\n"+
    (offline?"ایستگاه قبلی را ببندید و کابل ST-LINK را جدا کنید. ابزار و درایور ST خودکار نصب می‌شوند. اگر ویندوز اجازهٔ مدیر خواست، تأیید کنید.":"ابزار و درایور ST جداگانه نصب می‌شوند.")+
    "\nبرنامه فقط اتصال را بررسی می‌کند. برای پروگرام به مجوز و فایل تأییدشدهٔ تولید نیاز دارید.","نصب ایستگاه برد",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return 0;
   string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"HamNafas","StationPreview");
   string target;
   using(var keys=Registry.CurrentUser.CreateSubKey(@"Software\Classes"))
    target=Install(dir,Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),keys);
   if(offline){
    stage="نصب و بررسی درایور ST-LINK";
    while(true){
     var driver=StationDriver.Install(Path.Combine(dir,@"ST-2.24\driver\stlink_dbg_winusb.inf"));
     if(driver.ok){
      MessageBox.Show(driver.text+"\nپس از اتصال، تأیید را بزنید تا ایستگاه ارتباط را بررسی کند.",stage,MessageBoxButtons.OK,MessageBoxIcon.Information);
      break;
     }
     if(driver.code==3010){
      MessageBox.Show(driver.text,stage,MessageBoxButtons.OK,MessageBoxIcon.Warning);
      return driver.code;
     }
     if(MessageBox.Show("برنامه نصب شد، اما راه‌اندازی درایور کامل نیست.\n"+driver.text+
        "\nبرای بررسی مجدد «تلاش دوباره» (Retry) را بزنید.","درایور ST-LINK",MessageBoxButtons.RetryCancel,MessageBoxIcon.Warning)!=DialogResult.Retry)
      return driver.code;
    }
   }
   stage="اجرای برنامه";
   Process.Start(target);
   return 0;
  }catch(Exception e){
   string detail=stage+" ("+e.GetType().Name+" 0x"+e.HResult.ToString("X8")+")";
   if(args.Length==0)MessageBox.Show("مرحلهٔ «"+stage+"» انجام نشد.\n"+e.Message+"\n"+detail,"ایستگاه برد هم‌نفس",MessageBoxButtons.OK,MessageBoxIcon.Error);
   else Console.Error.WriteLine(detail);
   return 2;
  }
 }
}
