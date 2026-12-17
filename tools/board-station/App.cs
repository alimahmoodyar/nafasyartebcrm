using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media;
using System.Windows.Controls;
using System.Windows.Media.Imaging;
using System.Windows.Markup;
using Microsoft.Win32;
namespace HamNafas {
public class App {
 Window view;
 Session current;
 bool busy,demo;
 TextBlock[] steps=new TextBlock[5];
 T Get<T>(string n)where T:class{return view.FindName(n) as T;}
 Button Button(string n){return Get<Button>(n);}
 void Text(string n,string val){Get<TextBlock>(n).Text=val;}
 void Progress(int n,string label){
  view.Dispatcher.Invoke(new Action(delegate{
   Text("Status",label);
   for(int i=0;i<5;i++){
    var s=steps[i]; s.Text=(i<n?"✓   ":i==n?"◉   ":"○   ")+(string)s.Tag;
    s.Foreground=new SolidColorBrush(i<n?Color.FromRgb(14,115,78):i==n?Color.FromRgb(36,75,164):Color.FromRgb(88,105,126));
    s.FontWeight=i==n?FontWeights.Bold:FontWeights.Normal;
   }
   if(current!=null&&current.code!=null)Text("Code",current.code);
   if(n==5)Text("Title",demo?"پایان آزمایش":"نتیجه در هم‌نفس ثبت شد");
  }));
 }
 void Busy(bool flag){
  busy=flag;
  foreach(string key in new[]{"Open","Demo","Probe"})Button(key).IsEnabled=!busy;
  Button("Action").IsEnabled=!busy&&current!=null&&!current.done&&!demo&&Link.Approved(current.order.sha256);
  Button("Action").Content=current!=null&&current.awaiting?"ارسال دوبارهٔ نتیجه":"برنامه‌ریزی و ثبت برد";
 }
 void ShowOrder(Session s,bool isDemo){
  current=s;demo=isDemo;
  var o=s==null?new Order():s.order;
  foreach(var name in new[]{"Body","Model","Version","Board","Serial"}){
   string value=(string)typeof(Order).GetField(name.ToLowerInvariant()).GetValue(o);
   Text(name,value??"—");Get<TextBlock>(name).ToolTip=value;
  }
  Text("Code","----------");
  Text("Title",demo?"شبیه‌سازی سفارش تولید":s==null?"انتخاب سفارش تولید":"سفارش دریافت شد");
  Text("Intro",demo?"اطلاعات ساختگی است. برد و سرور تغییری نمی‌کنند.":s==null?"مجوز هم‌نفس را باز کنید یا آزمایش بدون برد را انجام دهید.":"مدل و سریال را با برچسب بدنه تطبیق دهید.");
  Text("LinkState",demo?"شبیه‌ساز محلی   •   بدون اتصال به دستگاه":File.Exists(Link.Cli)?"ابزار ST نصب است. اتصال را بررسی کنید.":"ابزار STM32CubeProgrammer نصب نیست.");
  Progress(-1,"برای آزمون بدون سخت‌افزار، «اجرای آزمایشی بدون برد» را بزنید.");
 }
 // Retry a lost receipt once. Session.awaiting is only set after both board reads
 // and the final chip check. A repeat sends the same completion without SWD I/O.
 internal static void Submit(Session work,Action<int,string> progress){
  try{work.Run(progress);}
  catch(InvalidDataException){
   if(!work.awaiting||work.done)throw;
   progress(4,"در انتظار تأیید ثبت کد از هم‌نفس…");
   Thread.Sleep(1200);
   work.Run(progress);
  }
 }
 async void Execute(string mode,string jobFile=null){
  if(busy)return;
  if(current!=null&&current.awaiting&&mode!="Action"){
   if(MessageBox.Show("ثبت کد هنوز تأیید نشده است. سفارش را عوض می‌کنید؟","هم‌نفس",MessageBoxButton.YesNo)!=MessageBoxResult.Yes)return;
  }
  bool report=false;
  Busy(true);
  try{
   if(mode=="Probe"){
    Text("Status","در حال بررسی اتصال…");
    string id=await Task.Run(()=>new Link().Identify());
    Text("LinkState","برد شناسایی شد   •   "+id.Substring(18));Text("Status","فقط شناسه خوانده شد. تغییری در برد ایجاد نشد.");return;
   }
   if(mode=="Open"){
    var pick=new OpenFileDialog{Filter="HamNafas | *.hnjob",CheckFileExists=true};
    if(jobFile==null&&pick.ShowDialog()!=true)return;
    ShowOrder(null,false);
    string file=jobFile??pick.FileName;
    Check.That(file.Length<1024&&Path.IsPathRooted(file)&&!file.StartsWith(@"\\")&&Path.GetExtension(file).Equals(".hnjob",StringComparison.OrdinalIgnoreCase),"فایل مجوز را از پوشهٔ محلی باز کنید.");
    Text("Status","در حال بررسی مجوز…");
    var host=new Server(file);
    Order order=await Task.Run(()=>host.Inspect());
    ShowOrder(new Session(order,host,new Link(order)),false);
    Text("Status",Link.Approved(order.sha256)?"برای ادامه، اطلاعات سفارش و اتصال را کنترل کنید.":"این نسخه در فهرست مجاز ایستگاه نیست. نصب‌کننده را بررسی کنید.");return;
   }
   if(mode=="Demo"){var sim=new Simulation();ShowOrder(new Session(sim,sim),true);}
   if(!demo&&!current.awaiting)Link.ConfirmRelease(current.order.sha256);
   if(!demo&&!current.awaiting&&MessageBox.Show("برد باید از دستگاه جدا باشد. سریال برد "+current.order.serial+" برای بدنهٔ "+current.order.body+" تأیید می‌شود؟","تأیید سفارش",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
   await Task.Run(()=>Submit(current,(i,t)=>{Progress(i,t);if(demo)Thread.Sleep(400);}));
   Text("Status",demo?"آزمون پنج مرحله موفق بود. کد نمونه است و در هم‌نفس ذخیره نشد.":"رسید این سفارش از هم‌نفس دریافت شد.");
   }catch(Exception e){
   if(mode=="Action"&&current!=null&&!current.awaiting&&!demo)
    report=true;
   Text("Status",e is InvalidDataException?e.Message:"عملیات کامل نشد. مجوز و اتصال را بررسی کنید.");}
  finally{if(!report)Busy(false);}
  if(report){try{await Task.Run(()=>current.ReportFailure());}finally{Busy(false);}}
 }
 public App(){
  var asm=Assembly.GetExecutingAssembly();
  using(var s=asm.GetManifestResourceStream("Window.xaml"))view=(Window)XamlReader.Load(s);
  var logo=new BitmapImage();logo.BeginInit();logo.StreamSource=asm.GetManifestResourceStream("logo.png");logo.CacheOption=BitmapCacheOption.OnLoad;logo.EndInit();
  Get<Image>("Logo").Source=logo;view.Icon=logo;
  string[] names={"شناسایی تراشه با ST-LINK/V2","دریافت و بررسی HEX","پروگرام و تطبیق حافظه","ثبت سریال و بازخوانی کد","دریافت رسید از هم‌نفس"};
  for(int i=0;i<5;i++){steps[i]=new TextBlock{Tag=names[i],Margin=new Thickness(0,6,0,6)}; Get<StackPanel>("Steps").Children.Add(steps[i]);}
  foreach(var id in new[]{"Open","Action","Probe","Demo"})Button(id).Click+=(a,b)=>Execute(((Button)a).Name);
  view.Closing+=(a,b)=>{if(busy)b.Cancel=true;else if(current!=null&&current.awaiting)b.Cancel=MessageBox.Show("نتیجه هنوز ثبت نشده است. برنامه بسته شود؟","هم‌نفس",MessageBoxButton.YesNo)!=MessageBoxResult.Yes;};
  ShowOrder(null,false);Busy(false);
 }
 public void Shot(string path,bool complete){
  if(complete){var sim=new Simulation();ShowOrder(new Session(sim,sim),true);current.Run(Progress);Text("Status","آزمون پنج مرحله موفق بود. کد نمونه است و در هم‌نفس ذخیره نشد.");}
  var el=(FrameworkElement)view.Content;el.Measure(new Size(858,645));el.Arrange(new Rect(0,0,858,645));el.UpdateLayout();
  var bmp=new RenderTargetBitmap(858,645,96,96,PixelFormats.Pbgra32);bmp.Render(el);
  var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(bmp));using(var f=File.Create(path))encoder.Save(f);
 }
 [STAThread] public static void Main(string[] args){
  bool first;
  using(var mutex=new Mutex(true,"Local\\HamNafasStationV1",out first)){
   if(!first){MessageBox.Show("ایستگاه باز است. از «باز کردن مجوز هم‌نفس» در همان پنجره استفاده کنید.");return;}
   var app=new Application();var screen=new App();if(args.Length==1)screen.view.Loaded+=(sender,e)=>screen.Execute("Open",args[0]);app.Run(screen.view);
  }
 }
}
}
