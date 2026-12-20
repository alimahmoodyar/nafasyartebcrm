using System;
using System.Collections.Generic;
using System.Globalization;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.Drawing.Imaging;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Reflection;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

[assembly: AssemblyVersion("1.2.4.0")]
[assembly: AssemblyFileVersion("1.2.4.0")]

internal class LabelPrinter {
    const string Origin = "https://newcrm.nafasyar.com";
    const int Limit = 12 * 1024 * 1024;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 32*1024*1024 };
    static readonly string Claims = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HamnafasLabel", "jobs");

    public class Job {
        public string id, printer, model;
        public int width, height;
        public string[] pages;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    class DocInfo {
        public string name = "Hamnafas label", output = null, type = "RAW";
    }
    [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
    [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern int StartDocPrinter(IntPtr handle, int level, [In] DocInfo doc);
    [DllImport("winspool.drv", SetLastError=true)]
    static extern bool WritePrinter(IntPtr handle, byte[] data, int size, out int written);
    [DllImport("winspool.drv")] static extern bool EndDocPrinter(IntPtr handle);
    [DllImport("winspool.drv")] static extern bool AbortPrinter(IntPtr handle);
    [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr handle);

    const string Godex="g500", Zebra="gx430t", Delta="2120t";
    static string Model(string name,string driver) {
        string d=driver.ToLowerInvariant();
        if (d=="godex g500") return Godex;
        if (Regex.IsMatch(d,@"\bgx[\s-]*430t\b") && !d.Contains("epl") && !d.Contains("203")) return Zebra;
        // Some Delta drivers expose only the OEM model or a generic label driver.
        // A queue explicitly named Delta 2120T may use that driver through Windows.
        if (Regex.IsMatch(d,@"\b(?:(?:delta|gp|gprinter)[\s-]*)?2120t\b|\bdelta[\s-]*2120\b")
            || Regex.IsMatch(name.ToLowerInvariant(),@"\bdelta[\s-]*2120t\b")) return Delta;
        return null;
    }
    static bool Virtual(string identity) {
        return new[]{"pdf","xps","fax","onenote","portprompt:","file:","nul:","anydesk","dorsandesk"}.Any(identity.ToLowerInvariant().Contains);
    }
    static Dictionary<string,string> Printers(out Dictionary<string,string> usb) {
        var labels=new Dictionary<string,string>();
        var occupied=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var query = new ManagementObjectSearcher("SELECT Name, DriverName, PortName FROM Win32_Printer"))
        using (var result = query.Get()) {
            foreach(ManagementObject p in result) {
                string name=Convert.ToString(p["Name"]),driver=Convert.ToString(p["DriverName"]);
                foreach(string port in Convert.ToString(p["PortName"]).Split(','))occupied.Add(port.Trim());
                string model=Model(name,driver);
                if(model!=null && !Virtual(name+" "+driver+" "+p["PortName"]))labels[name]=model;
            }
        }
        usb=new Dictionary<string,string>();
        try {
            foreach(var pair in ZebraUsb.Discover(occupied)) {
                if(labels.ContainsKey(pair.Key))continue;
                labels.Add(pair.Key,Zebra);
                usb.Add(pair.Key,pair.Value);
            }
        } catch(ManagementException) {} catch(UnauthorizedAccessException) {}
        return labels;
    }
    static int Validate(Job j) {
        Guid id;
        if(j==null || (j.model!=Godex && j.model!=Zebra && j.model!=Delta))throw new ArgumentException();
        int maxWidth=j.model==Zebra?1248:j.model==Delta?448:864;
        if (j == null || !Guid.TryParseExact(j.id, "D", out id) || j.width < 1 || j.width > maxWidth || j.height < 32 || j.height > 4000 || j.pages == null || j.pages.Length < 1 || j.pages.Length > 500) throw new ArgumentException();
        int stride = (j.width + 7) / 8;
        int size = stride * j.height;
        foreach (string page in j.pages) {
            if (page == null || page.Length != 2 * size || page.Any(c => !(c >= '0' && c <= '9' || c >= 'A' && c <= 'F'))) throw new ArgumentException();
        }
        return stride;
    }
    internal static byte[] Encode(Job j) {
        int stride=Validate(j),size=stride*j.height;
        if(j.model==Delta)throw new ArgumentException();
        var commands = new StringBuilder();
        // GX430t: present the last label for manual removal. Backfeed only before
        // the next print. One volatile setup per job; leave the tear offset alone.
        if(j.model==Zebra)commands.Append("^XA^MMT^XZ\r\n~JSB\r\n");
        foreach (string page in j.pages) {
            commands.Append(j.model==Zebra?"^XA^MTD":"^XA^MNY");
            commands.AppendFormat(CultureInfo.InvariantCulture,"^PON^LH0,0^LT0^LS0^PW{0}^LL{1}^FO0,0^GFA,{2},{2},{3},{4}^FS^PQ1^XZ\r\n", j.width,j.height,size,stride,page);
        }
        return Encoding.ASCII.GetBytes(commands.ToString());
    }
    static void Claim(string id) {
        using (new FileStream(Path.Combine(Claims,Guid.Parse(id).ToString("D")),FileMode.CreateNew,FileAccess.Write,FileShare.None)) {}
    }
    static Bitmap Decode(string page,int width,int height) {
        var image=new Bitmap(width,height,PixelFormat.Format1bppIndexed);
        var palette=image.Palette;
        palette.Entries[0]=Color.White;palette.Entries[1]=Color.Black;image.Palette=palette;
        var bits=image.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,image.PixelFormat);
        try {
            int stride=(width+7)/8;
            var bytes=new byte[stride];
            for(int y=0;y<height;y++) {
                for(int i=0;i<stride;i++)bytes[i]=Convert.ToByte(page.Substring((stride*y+i)*2,2),16);
                Marshal.Copy(bytes,0,IntPtr.Add(bits.Scan0,y*bits.Stride),stride);
            }
        } finally {image.UnlockBits(bits);}
        return image;
    }
    // DrawImageUnscaled converts the bitmap's screen DPI to printer DPI.
    // Pin both rectangles to device pixels so that each dot maps to exactly one dot.
    static void DrawDelta(Graphics g, Bitmap bitmap, int left, int top) {
        g.PageUnit=GraphicsUnit.Pixel;
        g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
        g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.Half;
        g.DrawImage(bitmap,new Rectangle(left,top,bitmap.Width,bitmap.Height),
            0,0,bitmap.Width,bitmap.Height,GraphicsUnit.Pixel);
    }
    static bool CheckDeltaScale() {
        using(var target=new Bitmap(800,550))
        using(var bitmap=Decode(new string('F',21600),360,240)) {
            target.SetResolution(203,203);
            using(var g=Graphics.FromImage(target)) {
                g.Clear(Color.White);
                DrawDelta(g,bitmap,0,0);
            }
            return target.GetPixel(0,0).R==0 && target.GetPixel(359,239).R==0
                && target.GetPixel(360,239).R==255 && target.GetPixel(359,240).R==255;
        }
    }
    // The verified 2120T driver emits a TSPL header per label. Set Label Offset
    // absolutely (3.5 mm at 8 dots/mm), preserving feed OFFSET and raster bytes.
    static byte[] DeltaOffset(byte[] raw,int pages) {
        int position=0, printed=0;
        bool shifted=false, drawing=false;
        using(var output=new MemoryStream()) {
            while(position<raw.Length) {
                int start=position;
                if(raw.Length-start>=7 && Encoding.ASCII.GetString(raw,start,7)=="BITMAP ") {
                    if(!drawing)throw new InvalidDataException();
                    var match=Regex.Match(Encoding.ASCII.GetString(raw,start,Math.Min(96,raw.Length-start)),
                        @"^BITMAP \d+, *\d+, *(\d+), *(\d+), *[01],");
                    if(!match.Success)throw new InvalidDataException();
                    int bytes=checked(int.Parse(match.Groups[1].Value)*int.Parse(match.Groups[2].Value));
                    position=checked(start+match.Length+bytes);
                } else {
                    while(position<raw.Length && raw[position]!=13 && position-start<1024)position++;
                }
                if(position>=raw.Length-1 || raw[position]!=13 || raw[position+1]!=10)throw new InvalidDataException();
                string line=Encoding.ASCII.GetString(raw,start,Math.Min(64,position-start));
                position+=2;
                if(line.StartsWith("SHIFT ",StringComparison.Ordinal)) {
                    if(shifted || drawing || !Regex.IsMatch(line,@"^SHIFT -?\d+$"))throw new InvalidDataException();
                    byte[] command=Encoding.ASCII.GetBytes("SHIFT 28\r\n");
                    output.Write(command,0,command.Length);
                    shifted=true;
                    continue;
                }
                if(line=="CLS") {
                    if(!shifted)throw new InvalidDataException();
                    drawing=true;
                }
                if(line.StartsWith("PRINT ",StringComparison.Ordinal)) {
                    if(!drawing || line!="PRINT 1,1")throw new InvalidDataException();
                    printed++;
                    drawing=shifted=false;
                }
                output.Write(raw,start,position-start);
            }
            if(printed!=pages || shifted || drawing)throw new InvalidDataException();
            return output.ToArray();
        }
    }
    static bool CheckDeltaOffset() {
        const string page="SIZE 45 mm,30 mm\r\nSHIFT 0\r\nOFFSET 0 mm\r\nCLS\r\nBITMAP 0, 0, 9, 1, 1,SHIFT 0\r\n\r\nPRINT 1,1\r\n";
        string expected=page.Replace("\r\nSHIFT 0\r\n","\r\nSHIFT 28\r\n");
        var ascii=Encoding.ASCII;
        if(ascii.GetString(DeltaOffset(ascii.GetBytes(page+expected),2))!=expected+expected)return false;
        try {DeltaOffset(ascii.GetBytes(page.Replace("9, 1,","90, 1,")),1);return false;}catch(InvalidDataException){}
        try {DeltaOffset(ascii.GetBytes(page),2);return false;}catch(InvalidDataException){}
        return true;
    }
    // Render through the same driver to preserve paper, gap and density settings.
    // No claim or physical submission until the complete stream has been checked.
    static byte[] RenderDelta(Job job) {
        string path=Path.Combine(Path.GetTempPath(),"hn-"+Guid.NewGuid().ToString("N")+".prn");
        try {
            DrawDeltaJob(job,path);
            return DeltaOffset(File.ReadAllBytes(path),job.pages.Length);
        } finally {File.Delete(path);}
    }
    static void DrawDeltaJob(Job job,string path) {
        int width=(int)Math.Round(job.width*100/203.2),height=(int)Math.Round(job.height*100/203.2);
        using(var doc=new PrintDocument()) {
            doc.PrintController=new StandardPrintController();
            doc.PrinterSettings.PrinterName=job.printer;
            if(!doc.PrinterSettings.IsValid)throw new ArgumentException();
            doc.DocumentName="Hamnafas label";
            doc.PrinterSettings.Copies=1;
            var settings=doc.DefaultPageSettings;
            settings.Landscape=false;
            settings.Margins=new Margins(0,0,0,0);
            settings.PaperSize=doc.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(p=>p.Width==width&&p.Height==height)
                ??new PaperSize("Hamnafas",width,height);
            int i=0;
            doc.PrintPage+=(sender,e)=>{
                var g=e.Graphics;
                if(Math.Abs(e.PageBounds.Width-width)>1||Math.Abs(e.PageBounds.Height-height)>1||
                   Math.Abs(g.DpiX-203)>2||Math.Abs(g.DpiY-203)>2)throw new NotSupportedException();
                using(var bitmap=Decode(job.pages[i],job.width,job.height)) {
                    DrawDelta(g,bitmap,-(int)Math.Round(e.PageSettings.HardMarginX*g.DpiX/100),
                        -(int)Math.Round(e.PageSettings.HardMarginY*g.DpiY/100));
                }
                e.HasMorePages=++i<job.pages.Length;
            };
            if(path==null)Claim(job.id);
            else {
                doc.PrinterSettings.PrintFileName=path;
                doc.PrinterSettings.PrintToFile=true;
            }
            doc.Print();
        }
    }
    static void Submit(Job job) {
        string model;
        Dictionary<string,string> usb;
        if(job==null||!Printers(out usb).TryGetValue(job.printer,out model)||model!=job.model)throw new ArgumentException();
        if(model==Delta) {
            Validate(job);
            if(DeltaUsb.BeforePrint(job.printer))Spool(job,RenderDelta(job));
            else DrawDeltaJob(job,null);
            return;
        }
        var data=Encode(job);
        string path;
        if(usb.TryGetValue(job.printer,out path)) {
            ZebraUsb.Send(path,data,()=>Claim(job.id));
            return;
        }
        Spool(job,data);
    }
    static void Spool(Job job,byte[] data) {
        IntPtr h;
        if (!OpenPrinter(job.printer,out h,IntPtr.Zero)) throw new IOException();
        try {
            // Claim before spooling. A lost response must never enqueue a second copy.
            Claim(job.id);
            if (StartDocPrinter(h,1,new DocInfo()) == 0) throw new IOException();
            int written;
            if (!WritePrinter(h,data,data.Length,out written) || written != data.Length) { AbortPrinter(h); throw new IOException(); }
            if (!EndDocPrinter(h)) throw new IOException();
        } finally { ClosePrinter(h); }
    }
    public class DocumentJob {
        public string id, printer, html, mode;
        public double width,height;
    }
    static string[] OfficePrinters() {
        using(var query=new ManagementObjectSearcher("SELECT Name,DriverName,PortName FROM Win32_Printer"))
        using(var result=query.Get()){
            return result.Cast<ManagementObject>().Where(p=>{
                string identity=(p["Name"]+" "+p["DriverName"]+" "+p["PortName"]).ToLowerInvariant();
                return !Virtual(identity) && Model(Convert.ToString(p["Name"]),Convert.ToString(p["DriverName"]))==null
                    && !identity.Contains("gx430t") && !identity.Contains("godex g500");
            }).Select(p=>Convert.ToString(p["Name"])).ToArray();
        }
    }
    static object PrintDocument(string input){
        var j=Json.Deserialize<DocumentJob>(input);
        Guid id;
        if(j==null || !Guid.TryParseExact(j.id,"D",out id) || string.IsNullOrEmpty(j.html)
            || !(j.width>=10 && j.width<=600 && j.height>=10 && j.height<=1200)
            || (j.mode!="print" && j.mode!="pdf") || (j.mode=="print"&&!OfficePrinters().Contains(j.printer)))throw new ArgumentException();
        string worker=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"DocumentWorker.exe");
        if(!File.Exists(worker))throw new IOException();
        if(j.mode=="print"){
            using(new FileStream(Path.Combine(Claims,id.ToString("D")),FileMode.CreateNew,FileAccess.Write,FileShare.None)){}
        }
        var info=new ProcessStartInfo(worker){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true};
        using(var process=Process.Start(info)){
            var output=process.StandardOutput.ReadToEndAsync();
            byte[] inputBytes=Encoding.UTF8.GetBytes(input);
            process.StandardInput.BaseStream.Write(inputBytes,0,inputBytes.Length);
            process.StandardInput.Close();
            if(!process.WaitForExit(90000)){process.Kill();throw new IOException();}
            if(process.ExitCode==3)throw new NotSupportedException();
            if(process.ExitCode!=0)throw new IOException();
            if(j.mode=="pdf")return new { pdf=output.Result };
            return new { queued=true };
        }
    }
    static void Reply(HttpListenerResponse r,int status,object value) {
        byte[] bytes=Encoding.UTF8.GetBytes(Json.Serialize(value));
        r.StatusCode=status; r.ContentType="application/json"; r.ContentLength64=bytes.Length;
        r.OutputStream.Write(bytes,0,bytes.Length);
    }
    static void Handle(HttpListenerContext c) {
        var r=c.Response; var q=c.Request;
        if(q.Headers["Origin"] != Origin || q.UserHostName != "127.0.0.1:18743") { Reply(r,403,false);return; }
        r.Headers["Access-Control-Allow-Origin"]=Origin;
        r.Headers["Cache-Control"]="no-store";
        if(q.HttpMethod=="OPTIONS") {
            r.Headers["Access-Control-Allow-Methods"]="POST";
            r.Headers["Access-Control-Allow-Headers"]="Content-Type";
            r.Headers["Access-Control-Allow-Private-Network"]="true";
            r.StatusCode=204;return;
        }
        if(q.HttpMethod!="POST" || q.ContentType!="application/json") { Reply(r,415,false);return; }
        if(q.Url.AbsolutePath=="/printers") {
            Dictionary<string,string> usb;
            var labels=Printers(out usb);
            Reply(r,200,new { printers=labels.Keys.ToArray(), labels=labels.Select(pair=>new {name=pair.Key,model=pair.Value}).ToArray(), version=Version, office=OfficePrinters() });return;
        }
        if(q.Url.AbsolutePath!="/jobs" && q.Url.AbsolutePath!="/documents") { Reply(r,404,false);return; }
        if(q.ContentLength64<1 || q.ContentLength64>Limit) { Reply(r,413,false);return; }
        using(var reader=new StreamReader(q.InputStream, Encoding.UTF8)) {
            string input=reader.ReadToEnd();
            if(q.Url.AbsolutePath=="/documents"){Reply(r,200,PrintDocument(input));return;}
            var job=Json.Deserialize<Job>(input);
            Submit(job);
        }
        Reply(r,200,new { queued=true });
    }
    const string Version = "1.2.4";
    static bool Install() {
        string folder=Path.GetDirectoryName(Claims);
        Directory.CreateDirectory(folder);
        folder=Path.Combine(folder,Version);
        Directory.CreateDirectory(folder);
        string target=Path.Combine(folder,"HamnafasLabel-"+Version+".exe");
        string source=Assembly.GetExecutingAssembly().Location;
        bool running=Process.GetProcessesByName(Path.GetFileNameWithoutExtension(target))
            .Any(p=>String.Equals(p.MainModule.FileName,target,StringComparison.OrdinalIgnoreCase));
        if(!running) {
            foreach(string file in new[]{"DocumentWorker.exe","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","WebView2Loader.dll","LICENSE.txt","NOTICE.txt"}) {
                using(var resource=Assembly.GetExecutingAssembly().GetManifestResourceStream(file)){
                    if(resource==null)throw new IOException("فایل نصب ناقص است.");
                    using(var output=File.Create(Path.Combine(folder,file)))resource.CopyTo(output);
                }
            }
            if(!String.Equals(source,target,StringComparison.OrdinalIgnoreCase))File.Copy(source,target,true);
        }
        using(var run=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
            run.SetValue("HamnafasLabel","\""+target+"\" --serve");
        if(!running) Process.Start(new ProcessStartInfo(target,"--serve"){UseShellExecute=false,CreateNoWindow=true});
        for(int attempt=0;attempt<20;attempt++){
            try {
                var request=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:18743/printers");
                request.Proxy=null; request.Method="POST";request.ContentType="application/json";
                request.Headers["Origin"]=Origin;request.ContentLength=0;request.Timeout=3000;
                using(var response=request.GetResponse())
                using(var reader=new StreamReader(response.GetResponseStream())){
                    var status=Json.Deserialize<Dictionary<string,object>>(reader.ReadToEnd());
                    if(status.ContainsKey("version") && String.Equals(status["version"],Version))return true;
                    if(status.ContainsKey("version") && (String.Equals(status["version"],"1.1.0")||String.Equals(status["version"],"1.2.0")||String.Equals(status["version"],"1.2.1")||String.Equals(status["version"],"1.2.2")||String.Equals(status["version"],"1.2.3")))return false;
                }
            } catch(WebException) {}
            System.Threading.Thread.Sleep(250);
        }
        throw new IOException("رابط چاپ روی این کامپیوتر پاسخ نداد.");
    }
    [STAThread]
    static int Main(string[] args) {
        if(args.Length==1 && args[0]=="--install-current-user"){
            try{return Install()?0:3;}catch(Exception){return 1;}
        }
        if(args.Contains("--self-test")) {
            if(!DeltaUsb.Test() || !CheckDeltaScale() || !CheckDeltaOffset())return 1;
            string hs="\u0002030,0,0,0366,000,0,0,0,000,0,0,0\u0003\u0002000,0,0,0,0,3,2,0,00000000,1,000\u0003\u0002000,0\u0003";
            if(!ZebraUsb.Ready(hs)||ZebraUsb.Ready(hs.Replace("0366,000","0366,001"))||
                ZebraUsb.Ready(hs.Replace("030,0,0","030,0,1"))||ZebraUsb.Ready(hs.Replace("00000000","00000001"))||
                ZebraUsb.Ready(hs.Replace("000,0,0,0,0,3","000,0,1,0,0,3"))||ZebraUsb.Ready(""))return 1;
            if(Model("office","ZDesigner GX430t")!=Zebra || Model("office","ZDesigner GX430t (EPL)")!=null ||
                Model("office","Godex G500")!=Godex || Model("A","GP-2120T")!=Delta ||
                Model("Delta 2120T","Label Printer")!=Delta || Model("A","Office")!=null)return 1;
            using(var bmp=Decode("80004000",9,2))if(bmp.GetPixel(0,0).R!=0||bmp.GetPixel(1,0).R!=255||bmp.GetPixel(1,1).R!=0)return 1;
            var job=new Job {model=Godex,id=Guid.NewGuid().ToString(),width=8,height=32,pages=new[]{new string('0',64)}};
            string godex=Encoding.ASCII.GetString(Encode(job));
            if(!godex.StartsWith("^XA^MNY")||!godex.Contains("^GFA,32,32,1,")||godex.Contains("^MM")||godex.Contains("~JS"))return 1;
            job.model=Zebra;job.width=1248;job.pages[0]=new string('0',156*32*2);
            if(!Encoding.ASCII.GetString(Encode(job)).Contains("^PW1248^LL32"))return 1;
            job.width=540;job.height=360;job.pages[0]=new string('F',68*360*2);
            string zpl=Encoding.ASCII.GetString(Encode(job));
            const string setup="^XA^MMT^XZ\r\n~JSB\r\n";
            string label="^XA^MTD^PON^LH0,0^LT0^LS0^PW540^LL360^FO0,0^GFA,24480,24480,68,"+job.pages[0]+"^FS^PQ1^XZ\r\n";
            if(zpl!=setup+label)return 1;
            var pair=new Job {model=Zebra,id=job.id,width=540,height=360,pages=new[]{job.pages[0],job.pages[0]}};
            if(Encoding.ASCII.GetString(Encode(pair))!=setup+label+label)return 1;
            job.model=Delta;try{Validate(job);return 1;}catch(ArgumentException){}
            job.model=Zebra;
            job.pages[0]=new string('^',156*32*2);
            try { Encode(job);return 1; } catch(ArgumentException) { return 0; }
        }
        if(!args.Contains("--serve")) {
            if(MessageBox.Show("رابط چاپ هم‌نفس برای کاربر فعلی نصب شود و هنگام ورود به ویندوز اجرا شود؟","نصب رابط چاپ هم‌نفس",MessageBoxButtons.YesNo) != DialogResult.Yes)return 0;
            try {
                bool ready=Install();
                MessageBox.Show(ready?"رابط چاپ هم‌نفس نصب شد. در صفحهٔ چاپ لیبل، مدل و چاپگر را انتخاب کنید.":"نسخهٔ جدید نصب شد. نسخهٔ قبلی هنوز در حال اجراست. کارها را ذخیره کنید و یک بار از حساب ویندوز خارج و دوباره وارد شوید.","هم‌نفس");
                return 0;
            } catch(Exception e) {
                MessageBox.Show("نصب انجام نشد. "+e.Message,"هم‌نفس");
                return 1;
            }
        }
        Directory.CreateDirectory(Claims);
        foreach (string file in Directory.GetFiles(Claims)) if(File.GetCreationTimeUtc(file)<DateTime.UtcNow.AddDays(-30)) File.Delete(file);
        using(var server=new HttpListener()) {
            server.Prefixes.Add("http://127.0.0.1:18743/");
            try { server.Start(); } catch(HttpListenerException){ return 2; }
            DeltaUsb.Startup();
            while(true) {
                var c=server.GetContext();
                try { Handle(c); }
                catch(DeltaUsb.Unavailable) { Reply(c.Response,412,new { code="delta_usb" }); }
                catch(InvalidOperationException) { Reply(c.Response,409,new { code="not_ready" }); }
                catch(NotSupportedException) { Reply(c.Response,422,new { code="paper_size" }); }
                catch(ArgumentException) { Reply(c.Response,400,false); }
                catch(Exception) { try { Reply(c.Response,503,false); } catch(IOException) {} catch(HttpListenerException) {} }
                finally { c.Response.Close(); }
            }
        }
    }
}
