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
[assembly: AssemblyVersion("0.4.0.0")]
[assembly: AssemblyFileVersion("0.4.0.0")]
namespace HamNafas {
public class App {
 Window view;
 Session current;
 bool busy,demo;
 Connection connection=new Connection();
 int stage=-1;
 TextBlock[] steps=new TextBlock[6];
 void Status(string label,bool problem=false){
  Text("Status",label);
  Get<TextBlock>("Status").Foreground=problem?Brushes.DarkRed:Brushes.DarkSlateGray;
 }
 void PaintConnection(Connection c){
  foreach(var pair in new[]{Tuple.Create("ToolState",c.tool,c.toolReady),Tuple.Create("ProbeState",c.probe,c.probeReady),Tuple.Create("BoardState",c.board,c.uid!=null)}){
   Text(pair.Item1,(pair.Item3?"✓  ":"")+pair.Item2);
   Get<TextBlock>(pair.Item1).Foreground=pair.Item3?Brushes.SeaGreen:Brushes.SaddleBrown;
  }
  Get<WrapPanel>("Help").Visibility=c.advice!=null&&!c.probeReady?Visibility.Visible:Visibility.Collapsed;
  Button("Cube").Visibility=c.toolReady?Visibility.Collapsed:Visibility.Visible;
  Button("Driver").Content=File.Exists(Link.Driver)?"نصب درایور ST-LINK":"دریافت درایور ST-LINK از ST";
 }
 bool Ready(){return current!=null&&!demo&&!current.done&&
  (current.awaiting||(connection.uid!=null&&Link.Approved(current.order.sha256)));}
 void Guide(){
  if(current!=null&&current.awaiting){Status("کد از برد دریافت شد. برای ثبت آن فقط ارسال نتیجه را تکرار کنید.",true);return;}
  if(connection.advice!=null){Status(connection.advice,true);return;}
  if(connection.uid==null){Status("بررسی اتصال را انجام دهید.");return;}
  if(!Link.HasReleases){
   if(current==null){Text("Title","آزمون اتصال موفق بود");Text("Intro","تراشه پاسخ داد. مدل دستگاه باید با سفارش تولید تطبیق داده شود.");}
   Status("اتصال آماده است. برای شروع پروگرام، نسخهٔ تأییدشدهٔ نرم‌افزار برد باید در هم‌نفس و ایستگاه ثبت شود.");return;
  }
  if(current==null){Status("برد متصل است. مجوز این بدنه را از هم‌نفس باز کنید.");return;}
  if(current.done){Status("نتیجه ثبت شد. برای برد بعدی مجوز جدید باز کنید.");return;}
  if(!Link.Approved(current.order.sha256)){Status("فایل سفارش در این نسخه مجاز نیست. نسخهٔ ایستگاه را بررسی کنید.",true);return;}
  Status("مدل و سریال بدنه را تطبیق دهید و «پروگرام برد» را بزنید.");
 }
 async Task Connect(){
  if(!Link.HasReleases){Text("Title","بررسی اتصال برد");Text("Intro","برای این بررسی نیازی به سریال یا فایل مجوز ندارید.");}
  connection=new Connection();PaintConnection(connection);
  Status("در حال بررسی اتصال، بدون نوشتن روی برد…");
  connection=await Task.Run(()=>Link.Inspect(c=>view.Dispatcher.Invoke(new Action(()=>PaintConnection(c)))));
  PaintConnection(connection);Guide();
 }
 void Website(string page){
  try{System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("https://www.st.com/en/development-tools/"+page+".html"){UseShellExecute=true});}
  catch(Exception){Status("صفحهٔ دریافت ابزار در مرورگر باز نشد. سایت رسمی ST را بررسی کنید.",true);}
 }
 async void InstallDriver(){
  if(busy)return;
  if(!File.Exists(Link.Driver)){Website("stsw-link009");return;}
  if(MessageBox.Show("ابتدا ST-LINK را از USB جدا کنید. درایور ST برای ویندوز نصب شود؟ این کار تأیید مدیر ویندوز را لازم دارد.","نصب درایور",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
  Busy(true);
  try{
   Status("در انتظار تأیید ویندوز و نصب درایور…");
   var start=new System.Diagnostics.ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"pnputil.exe"),"/add-driver \""+Link.Driver+"\" /install"){
    UseShellExecute=true,Verb="runas",WorkingDirectory=Environment.SystemDirectory,WindowStyle=System.Diagnostics.ProcessWindowStyle.Hidden};
   int result=await Task.Run(()=>{using(var p=System.Diagnostics.Process.Start(start)){p.WaitForExit();return p.ExitCode;}});
   if(result==3010)Status("ویندوز برای تکمیل نصب درایور به راه‌اندازی دوباره نیاز دارد.");
   else if(result==0)Status("درایور آماده شد. ST-LINK را وصل کنید و «بررسی دوبارهٔ اتصال» را بزنید.");
   else Status("نصب درایور تأیید نشد. کد ویندوز "+result,true);
  }catch(Exception){Status("نصب درایور انجام نشد. تأیید مدیر ویندوز را بررسی کنید.",true);}
  finally{Busy(false);}
 }
 T Get<T>(string n)where T:class{return view.FindName(n) as T;}
 Button Button(string n){return Get<Button>(n);}
 void Text(string n,string val){Get<TextBlock>(n).Text=val;}
 void Progress(int n,string label){
  view.Dispatcher.Invoke(new Action(delegate{
   stage=n;Status(label);
   Get<ProgressBar>("Completed").Value=Math.Max(0,n);
   for(int i=0;i<steps.Length;i++){
    var s=steps[i]; s.Text=(i<n?"✓   ":i==n?"◉   ":"○   ")+(string)s.Tag;
    s.Foreground=new SolidColorBrush(i<n?Color.FromRgb(14,115,78):i==n?Color.FromRgb(36,75,164):Color.FromRgb(88,105,126));
    s.FontWeight=i==n?FontWeights.Bold:FontWeights.Normal;
   }
   if(current!=null&&current.code!=null)Text("Code",current.code);
   if(n==steps.Length)Text("Title",demo?"پایان آموزش بدون برد":"پروگرام و ثبت کد تأیید شد");
  }));
 }
 void Busy(bool flag){
  busy=flag;
  foreach(string key in new[]{"Open","Demo","Probe"})Button(key).IsEnabled=!busy;
  Button("Action").IsEnabled=!busy&&Ready();
  Button("Action").Content=current!=null&&current.awaiting?"ارسال دوبارهٔ نتیجه":"پروگرام برد";
  Button("Demo").IsEnabled=!busy&&(current==null||demo);
  Button("Probe").IsEnabled=!busy&&(current==null||!current.awaiting);
  Button("Probe").Content=demo?"بازگشت به اتصال واقعی":"بررسی دوبارهٔ اتصال";
  Button("Open").IsEnabled=!busy&&(current==null||!current.awaiting);
 }
 void ShowOrder(Session s,bool isDemo){
  current=s;demo=isDemo;
  var o=s==null?new Order():s.order;
  foreach(var name in new[]{"Body","Model","Version","Board","Serial"}){
   string value=(string)typeof(Order).GetField(name.ToLowerInvariant()).GetValue(o);
   Text(name,value??"—");Get<TextBlock>(name).ToolTip=value;
  }
  Text("Code","----------");
  Text("Badge",demo?"آموزش بدون برد":Link.HasReleases?"ایستگاه پروگرام    ۰٫۴":"بررسی اتصال    ۰٫۴");
  Text("Title",demo?"شبیه‌سازی سفارش":s==null?"دریافت سفارش از هم‌نفس":"سفارش دریافت شد");
  Text("Intro",demo?"همهٔ مقادیر نمونه‌اند. ارتباطی با برد یا سرور برقرار نمی‌شود.":s==null?"سریال بدنه را در «پروگرام برد» هم‌نفس اسکن کنید و فایل مجوز را اینجا باز کنید.":"مدل و سریال را با برچسب بدنه تطبیق دهید.");
  Text("LinkState",demo?"اطلاعات نمایشی":Link.HasReleases?"پایان کار پس از دریافت رسید هم‌نفس تأیید می‌شود.":"پروگرام تولیدی تا تأیید فایل برد غیرفعال است.");
  Progress(-1,"آمادهٔ بررسی اتصال");
 }
 // Retry a lost receipt once. Session.awaiting is only set after both board reads
 // and the final chip check. A repeat sends the same completion without SWD I/O.
 internal static void Submit(Session work,Action<int,string> progress){
  try{work.Run(progress);}
  catch(InvalidDataException){
   if(!work.awaiting||work.done)throw;
   progress(5,"در انتظار تأیید ثبت کد از هم‌نفس…");
   Thread.Sleep(1200);
   work.Run(progress);
  }
 }
 async void Execute(string mode,string jobFile=null){
  if(busy)return;
  if(current!=null&&current.awaiting&&mode!="Action")return;
  if(mode=="Action"&&!Ready())return;
  bool report=false;
  Busy(true);
  try{
   if(mode=="Probe"){if(demo)ShowOrder(null,false);await Connect();return;}
   if(mode=="Open"){
    var pick=new OpenFileDialog{Filter="HamNafas | *.hnjob",CheckFileExists=true};
    if(jobFile==null&&pick.ShowDialog()!=true)return;
    ShowOrder(null,false);
    await Connect();
    string file=jobFile??pick.FileName;
    Check.That(file.Length<1024&&Path.IsPathRooted(file)&&!file.StartsWith(@"\\")&&Path.GetExtension(file).Equals(".hnjob",StringComparison.OrdinalIgnoreCase),"فایل مجوز را از پوشهٔ محلی باز کنید.");
    Status("در حال بررسی مجوز…");
    var host=new Server(file);
    Order order=await Task.Run(()=>host.Inspect());
    ShowOrder(new Session(order,host,new Link(order)),false);
    Guide();return;
   }
   if(mode=="Demo"){
    var sim=new Simulation();ShowOrder(new Session(sim,sim),true);
    PaintConnection(new Connection{tool="آموزش",probe="شبیه‌سازی",board="شبیه‌سازی"});
   }
   if(!demo&&!current.awaiting)Link.ConfirmRelease(current.order.sha256);
   if(!demo&&!current.awaiting&&MessageBox.Show("برد باید از دستگاه جدا باشد. سریال برد "+current.order.serial+" برای بدنهٔ "+current.order.body+" تأیید می‌شود؟","تأیید سفارش",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
   if(!demo&&!current.awaiting)current.expectedUid=connection.uid;
   await Task.Run(()=>Submit(current,(i,t)=>{Progress(i,t);if(demo)Thread.Sleep(650);}));
   Status(demo?"آموزش تمام شد. کد نمونه است و در هم‌نفس ذخیره نشد.":"کد ده‌رقمی در هم‌نفس ثبت شد. برای برد بعدی، مجوز جدید را باز کنید.");
   }catch(Exception e){
   if(mode=="Action"&&current!=null&&!current.awaiting&&!demo)
    report=true;
   if(mode=="Action"&&stage>=0&&stage<steps.Length){
    steps[stage].Foreground=Brushes.DarkRed;steps[stage].Text="×   "+steps[stage].Tag;
    if(current.awaiting){Text("Title","برد تأیید شد؛ ثبت در هم‌نفس در انتظار رسید");}
    else {connection=new Connection{tool=connection.tool,toolReady=connection.toolReady,board="نیاز به بررسی دوباره"};PaintConnection(connection);}
   }
   Status((e is InvalidDataException?e.Message:"عملیات کامل نشد. مجوز و اتصال را بررسی کنید.")+
    (current!=null&&current.awaiting?" برنامه را نبندید. فقط ارسال نتیجه را تکرار کنید.":""),true);}
  finally{if(!report)Busy(false);}
  if(report){try{await Task.Run(()=>current.ReportFailure());}finally{Busy(false);}}
 }
 public App(){
  var asm=Assembly.GetExecutingAssembly();
  using(var s=asm.GetManifestResourceStream("Window.xaml"))view=(Window)XamlReader.Load(s);
  var logo=new BitmapImage();logo.BeginInit();logo.StreamSource=asm.GetManifestResourceStream("logo.png");logo.CacheOption=BitmapCacheOption.OnLoad;logo.EndInit();
  Get<Image>("Logo").Source=logo;view.Icon=logo;
  string[] names={"تطبیق تراشه با برد متصل","دریافت و بررسی فایل HEX","پروگرام و تطبیق حافظه","ثبت سریال پنج‌رقمی","بازخوانی و تأیید کد ده‌رقمی","ثبت کد و دریافت رسید هم‌نفس"};
  for(int i=0;i<steps.Length;i++){steps[i]=new TextBlock{Tag=names[i],Margin=new Thickness(0,5,0,5)}; Get<StackPanel>("Steps").Children.Add(steps[i]);}
  Button("Cube").Click+=(a,b)=>Website("stm32cubeprog");
  Button("Driver").Click+=(a,b)=>InstallDriver();
  foreach(var id in new[]{"Open","Action","Probe","Demo"})Button(id).Click+=(a,b)=>Execute(((Button)a).Name);
  view.Closing+=(a,b)=>{if(busy)b.Cancel=true;else if(current!=null&&current.awaiting)b.Cancel=MessageBox.Show("نتیجه هنوز ثبت نشده است. برنامه بسته شود؟","هم‌نفس",MessageBoxButton.YesNo)!=MessageBoxResult.Yes;};
  ShowOrder(null,false);PaintConnection(connection);Busy(false);
 }
#if STATION_TEST
 public void Shot(string path,bool complete,Connection sample=null){
  if(sample!=null){connection=sample;PaintConnection(sample);Text("Title","بررسی اتصال برد");Text("Intro","برای این بررسی نیازی به سریال یا فایل مجوز ندارید.");Guide();Busy(false);}
  if(complete){var sim=new Simulation();ShowOrder(new Session(sim,sim),true);PaintConnection(new Connection{tool="آموزش",probe="شبیه‌سازی",board="شبیه‌سازی"});current.Run(Progress);Status("آموزش تمام شد. کد نمونه است و در هم‌نفس ذخیره نشد.");Busy(false);}
  var el=(FrameworkElement)view.Content;el.Measure(new Size(898,745));el.Arrange(new Rect(0,0,898,745));el.UpdateLayout();
  var bmp=new RenderTargetBitmap(898,745,96,96,PixelFormats.Pbgra32);bmp.Render(el);
  var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(bmp));using(var f=File.Create(path))encoder.Save(f);
 }
#endif
 [STAThread] public static void Main(string[] args){
  bool first;
  using(var mutex=new Mutex(true,"Local\\HamNafasStationV1",out first)){
   if(!first){MessageBox.Show("ایستگاه باز است. از «باز کردن مجوز هم‌نفس» در همان پنجره استفاده کنید.");return;}
   var app=new Application();var screen=new App();screen.view.Loaded+=(sender,e)=>screen.Execute(args.Length==1?"Open":"Probe",args.Length==1?args[0]:null);app.Run(screen.view);
  }
 }
}
}
