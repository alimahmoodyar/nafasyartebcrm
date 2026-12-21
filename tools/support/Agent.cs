// Attended support using the Windows Desktop Sharing UI and COM library.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Rdp;
[assembly:System.Reflection.AssemblyVersion("1.0.0.0")]
class Display : AxHost {
 public Display():base("32be5ed2-5c86-480f-a914-0ff8885a1b3f"){}
 public RDPViewer Viewer {get{return (RDPViewer)GetOcx();}}
}
class Agent:Form {
 const string Origin="https://newcrm.nafasyar.com",VersionTag="1.0.0";
 const int Port=18748;
 static readonly Semaphore Slots=new Semaphore(6,6);
 static JavaScriptSerializer Json(){return new JavaScriptSerializer{MaxJsonLength=32000,RecursionLimit=6};}
 static bool Valid(string s){Guid g;return Guid.TryParseExact(s,"D",out g);}
 static string Field(Dictionary<string,string> data,string k){return data.ContainsKey(k)?data[k]:"";}
 static bool Allow(string origin,string host,string method,string flag){
  return origin==Origin && host=="127.0.0.1:"+Port && (method=="OPTIONS / HTTP/1.1"||method=="POST / HTTP/1.1"&&flag=="1");
 }
 static bool Matches(string current,string candidate){return Valid(candidate)&&current==candidate;}
 static bool Expired(long elapsed,long silence,bool live){return elapsed>3600000||silence>24000||(!live&&elapsed>90000);}
 static string Verify(string id,string ticket,bool host,out string password){
  if(!Valid(id)||!Valid(ticket))throw new InvalidDataException();
  var req=(HttpWebRequest)WebRequest.Create(Origin+"/api/online-support?side="+(host?"host":"viewer")+"&id="+id);
  req.Method="POST";req.Timeout=8500;req.ReadWriteTimeout=8500;req.AllowAutoRedirect=false;
  req.Headers.Add("X-HN-Support-Pair",ticket);req.ContentLength=0;
  using(var res=(HttpWebResponse)req.GetResponse())using(var reader=new StreamReader(res.GetResponseStream())){
   if(res.StatusCode!=HttpStatusCode.OK)throw new InvalidDataException();
   var data=Json().Deserialize<Dictionary<string,string>>(reader.ReadToEnd());
   if(data["id"]!=id)throw new InvalidDataException();
   string name=data[host?"helper_name":"member_name"];
   if(String.IsNullOrWhiteSpace(name))throw new InvalidDataException();
   password=data["pairing_secret"];if(password.Length!=32)throw new InvalidDataException();
   return name;
  }
 }
 RDPSessionClass sharing;
 RDPViewer viewer;
 Form banner;
 NotifyIcon tray;
 string key="";
 bool live,stopping;
 readonly Stopwatch elapsed=new Stopwatch(),silence=new Stopwatch();
 readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=1000};
 TcpListener listener;
 Agent(){
  var handle=Handle;
  listener=new TcpListener(IPAddress.Loopback,Port);
  listener.ExclusiveAddressUse=true;listener.Start(6);
  tray=new NotifyIcon{Visible=true,Icon=SystemIcons.Information,Text="پشتیبانی هم‌نفس"};
  var menu=new ContextMenuStrip();
  menu.Items.Add("قطع جلسه",null,delegate{Stop();});
  menu.Items.Add("خروج از پشتیبانی",null,delegate{Stop();listener.Stop();tray.Dispose();Application.ExitThread();});
  tray.ContextMenuStrip=menu;
  tray.DoubleClick+=delegate{if(banner!=null)banner.Activate();else tray.ShowBalloonTip(2200,"هم‌نفس","برای شروع جلسه از منوی نام خود در هم‌نفس اقدام کنید.",ToolTipIcon.Info);};
  timer.Tick+=delegate{if(key!=""&&Expired(elapsed.ElapsedMilliseconds,silence.ElapsedMilliseconds,live))Stop();};
  timer.Start();
  ThreadPool.QueueUserWorkItem(delegate{
   while(true){
    try{var client=listener.AcceptTcpClient();if(!Slots.WaitOne(0)){client.Close();continue;}
     ThreadPool.QueueUserWorkItem(delegate{try{Serve(client);}catch{}finally{client.Close();Slots.Release();}});
    }catch{return;}
   }
  });
 }
 void Serve(TcpClient c){
  c.SendTimeout=c.ReceiveTimeout=4500;
  using(var s=c.GetStream()){
   var raw=new StringBuilder();var time=Stopwatch.StartNew();
   while(raw.Length<8192&&time.ElapsedMilliseconds<5000){
    int n=s.ReadByte();if(n<0)return;raw.Append((char)n);
    if(n==10&&raw.ToString().EndsWith("\r\n\r\n"))break;
   }
   if(!raw.ToString().EndsWith("\r\n\r\n"))return;
   var lines=raw.ToString().Split(new[]{"\r\n"},StringSplitOptions.RemoveEmptyEntries);
   var h=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
   for(int i=1;i<lines.Length;i++){var p=lines[i].IndexOf(':');if(p<=0)return;h.Add(lines[i].Substring(0,p),lines[i].Substring(p+1).Trim());}
   if(!Allow(Field(h,"origin"),Field(h,"host"),lines[0],Field(h,"X-HamNafas"))||h.ContainsKey("transfer-encoding"))return;
   object reply=new {ok=true};
   if(lines[0].StartsWith("POST")){
    int size;if(!Int32.TryParse(Field(h,"content-length"),out size)||size<2||size>32000||Field(h,"content-type")!="application/json")return;
    var buf=new byte[size];for(int i=0;i<size;){if(time.ElapsedMilliseconds>5500)return;int n=s.Read(buf,i,size-i);if(n==0)return;i+=n;}
    var b=Json().Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(buf));
    var action=Field(b,"action");
    if(action=="status")reply=new {version=VersionTag};
    else try{
     bool host=action=="share";
     string password="";
     string name=host||action=="viewer"?Verify(b["id"],b["ticket"],host,out password):"";
     reply=Invoke(new Func<object>(()=>HandleAction(b,name,password)));
    }catch{reply=new {error="اعتبار جلسه در هم‌نفس تأیید نشد."};}
   }
   var body=Encoding.UTF8.GetBytes(Json().Serialize(reply));
   var header=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: "+Origin+"\r\nAccess-Control-Allow-Headers: Content-Type,X-HamNafas\r\nAccess-Control-Allow-Methods: POST,OPTIONS\r\nAccess-Control-Allow-Private-Network: true\r\nContent-Length: "+body.Length+"\r\n\r\n");
   s.Write(header,0,header.Length);s.Write(body,0,body.Length);
  }
 }
 void Stop(){
  if(stopping)return;stopping=true;key="";live=false;
  try{if(sharing!=null)sharing.Close();}catch{}sharing=null;
  try{if(viewer!=null)viewer.Disconnect();}catch{}viewer=null;
  var f=banner;banner=null;if(f!=null&&!f.IsDisposed)f.Dispose();
  stopping=false;
 }
 void Finish(string expected){BeginInvoke(new Action(()=>{if(Matches(key,expected))Stop();}));}
 object HandleAction(Dictionary<string,string> b,string name,string password){
  var k=Field(b,"key");var act=b["action"];bool host=act=="share";
  if(!Valid(k))return new {error="شناسه معتبر نیست."};
  if(act=="end"||act=="beat"){
   if(!Matches(key,k))return new {state="ended"};
   if(act=="end"){Stop();return new {state="ended"};}
   silence.Restart();return new {state=live?"live":"waiting"};
  }
  if(key!=""||stopping||name==""||(!host&&act!="viewer"))return new {error="شروع جلسه ممکن نیست. وضعیت واسط را بررسی کنید."};
  key=k;live=false;elapsed.Restart();silence.Restart();
  try{
   if(host){
    var who=name=="مدیر سامانه"?name:name+" · مدیر سامانه";
    using(var consent=new Form{Text="درخواست کنترل رایانه",TopMost=true,RightToLeft=RightToLeft.Yes,StartPosition=FormStartPosition.CenterScreen,ClientSize=new Size(500,210),Font=new Font("Tahoma",11),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
     var no=new Button{Text="رد درخواست",Bounds=new Rectangle(25,145,150,44),DialogResult=DialogResult.Cancel};
     var yes=new Button{Text="اجازه برای همین جلسه",Bounds=new Rectangle(235,145,240,44),DialogResult=DialogResult.OK};
     consent.Controls.Add(new Label{Text=who+"\n\nتمام صفحه‌های رایانه را می‌بیند و می‌تواند با ماوس و صفحه‌کلید کار کند. پنجره‌های خصوصی را ببندید. هر زمان می‌توانید جلسه را قطع کنید.",Bounds=new Rectangle(22,14,450,125)});
     consent.Controls.AddRange(new Control[]{no,yes});consent.CancelButton=no;consent.AcceptButton=no;consent.ActiveControl=no;
     banner=consent;
     bool ok=consent.ShowDialog()==DialogResult.OK;
     if(!Matches(key,k))return new {error="جلسه لغو شد."};
     banner=null;
     if(!ok){Stop();return new {error="درخواست کنترل رد شد."};}
    }
    banner=Window(who+" · کنترل رایانه",true,k);banner.Show();
    sharing=new RDPSessionClass();var active=sharing;
    sharing.OnAttendeeConnected+=(object p)=>{
     if(sharing!=active||!Matches(key,k)||live){Finish(k);return;}
     try{((IRDPSRAPIAttendee)p).ControlLevel=CTRL_LEVEL.CTRL_LEVEL_INTERACTIVE;live=true;}
     catch{Finish(k);}
    };
    sharing.OnAttendeeDisconnected+=delegate{Finish(k);};
    sharing.Open();
    var connection=sharing.Invitations.CreateInvitation("HamNafas","Support",password,1).ConnectionString;
    return new {invite=connection};
   }
   banner=Window("پشتیبانی از "+name,false,k);
   var display=new Display{Dock=DockStyle.Fill};banner.Controls.Add(display);banner.Show();
   viewer=display.Viewer;viewer.SmartSizing=true;
   viewer.OnConnectionEstablished+=delegate{if(Matches(key,k))live=true;};
   viewer.OnConnectionFailed+=delegate{Finish(k);};
   viewer.OnConnectionTerminated+=delegate{Finish(k);};
   viewer.Connect(b["invite"],"HamNafas",password);
   return new {state="waiting"};
  }catch{Stop();return new {error="اشتراک دسکتاپ ویندوز در این رایانه برقرار نشد."};}
 }
 Form Window(string title,bool host,string k){
  var f=new Form{Text=title,TopMost=host,Width=host?440:1100,Height=host?108:720,MinimizeBox=!host,MaximizeBox=!host,FormBorderStyle=host?FormBorderStyle.FixedSingle:FormBorderStyle.Sizable,StartPosition=host?FormStartPosition.Manual:FormStartPosition.CenterScreen};
  if(host)f.Location=new Point(Screen.PrimaryScreen.WorkingArea.Right-f.Width-10,15);
  var stop=new Button{Text="قطع فوری جلسه",Dock=host?DockStyle.Fill:DockStyle.Bottom,Height=46,BackColor=Color.Firebrick,ForeColor=Color.White,Font=new Font("Tahoma",12)};
  stop.Click+=delegate{Stop();};f.Controls.Add(stop);f.FormClosed+=delegate{Finish(k);};return f;
 }
 [STAThread]static int Main(string[] args){
  if(args.Length>0){
   string g=Guid.NewGuid().ToString();
   return args[0]=="--check"&&Allow(Origin,"127.0.0.1:18748","POST / HTTP/1.1","1")
    &&!Allow("null","127.0.0.1:18748","POST / HTTP/1.1","1")&&!Allow(Origin,"other","POST / HTTP/1.1","1")
    &&!Allow(Origin,"127.0.0.1:18748","POST / HTTP/1.1","")&&Matches(g,g)&&!Matches(g,Guid.NewGuid().ToString())
    &&Expired(3600001,0,true)&&Expired(1000,25000,true)&&Expired(91000,0,false)&&!Expired(50000,5000,true)
    &&typeof(RDPViewerClass).GUID==new Guid("32be5ed2-5c86-480f-a914-0ff8885a1b3f")?0:1;
  }
  Application.EnableVisualStyles();ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
  try{using(var a=new Agent()){Application.Run();a.Stop();}return 0;}
  catch{MessageBox.Show("واسط پشتیبانی باز است یا درگاه محلی در دسترس نیست.");return 1;}
 }
}
