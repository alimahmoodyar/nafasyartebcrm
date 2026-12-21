using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
[assembly:AssemblyVersion("1.0.0.0")]
class Setup{
 static string[] files={"WindowsSharing.dll","HamNafasSupport.exe"};
 [STAThread]static int Main(string[] args){
  try{
   var self=Assembly.GetExecutingAssembly();
   var check=args.Length==1&&args[0]=="--check";
   foreach(var f in files)using(var s=self.GetManifestResourceStream(f))if(s==null||s.Length<1024)return 2;
   if(check)return 0;
   if(args.Length>0||!Environment.Is64BitOperatingSystem)return 3;
   string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"HamNafasSupport");
   string start=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup),"HamNafasSupport.lnk");
   string exe=Path.Combine(root,files[1]);
   if(MessageBox.Show("واسط پشتیبانی هم‌نفس برای حساب ویندوز شما نصب و اجرا شود؟ کنترل رایانه به اجازهٔ شما در هر جلسه نیاز دارد.","پشتیبانی هم‌نفس",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return 0;
   bool auto=MessageBox.Show("هنگام ورود به ویندوز واسط با نماد کنار ساعت اجرا شود؟ برای لغو می‌توانید میانبر را از پوشهٔ Startup حذف کنید.","اجرای خودکار",MessageBoxButtons.YesNo,MessageBoxIcon.Question)==DialogResult.Yes;
   Directory.CreateDirectory(root);
   foreach(var f in files)using(var s=self.GetManifestResourceStream(f))using(var dst=File.Create(Path.Combine(root,f)))s.CopyTo(dst);
   dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
   dynamic link=shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"HamNafasSupport.lnk"));
   link.TargetPath=exe;link.WorkingDirectory=root;link.Save();
   if(auto){dynamic startup=shell.CreateShortcut(start);startup.TargetPath=exe;startup.WorkingDirectory=root;startup.Save();}
   else if(File.Exists(start))File.Delete(start);
   Process.Start(exe);return 0;
  }catch{MessageBox.Show("نصب کامل نشد. اگر واسط پشتیبانی باز است از کنار ساعت خارج شوید و دوباره نصب کنید.");return 1;}
 }
}
