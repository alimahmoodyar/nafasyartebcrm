using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

// The 2120T on this USB interface reports "UnknownPrinter" and has no serial.
// Never select by that description alone or by the highest USB port number.
internal static class DeltaUsb {
    const string Driver="2120T(Label)";
    const string EnumRoot=@"SYSTEM\CurrentControlSet\Enum\";
    const string Interface=@"USB\VID_6868&PID_0500&MI_00";
    const string Model=@"USBPRINT\UNKNOWNPRINTER";
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)]
    static extern uint CM_Locate_DevNodeW(out uint node,string id,uint flags);
    [DllImport("cfgmgr32.dll")]
    static extern uint CM_Get_DevNode_Status(out uint status,out uint problem,uint node,uint flags);
    internal sealed class Unavailable : Exception {}
    static bool Usb(string port) {return Regex.IsMatch(port,@"^USB[0-9]{3,5}$");}

    sealed class State {
        internal string Name,Port;
        internal bool Offline,Blocked,Known;
        internal int Queues;
        internal HashSet<string> Live=new HashSet<string>();
        internal HashSet<string> Delta=new HashSet<string>();
        internal HashSet<string> Used=new HashSet<string>();
        internal string[] Choices() {
            if(!Known)return null; // Another driver/connection remains under Windows control.
            if(Blocked || Used.Contains(Port))throw new Unavailable();
            if(Delta.Contains(Port))return new[]{Port};
            if(Queues!=1 || Live.Contains(Port) || Delta.Count==0 || Delta.Overlaps(Used))throw new Unavailable();
            return Delta.OrderBy(p=>p).ToArray();
        }
    }

    static void Devices(State s) {
        var ids=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        using(var parents=Registry.LocalMachine.OpenSubKey(EnumRoot+Interface)) {
            if(parents==null)return;
            foreach(string key in parents.GetSubKeyNames())using(var parent=parents.OpenSubKey(key)) {
                if(parent==null)throw new Unavailable();
                string prefix=Convert.ToString(parent.GetValue("ParentIdPrefix"));
                string container=Convert.ToString(parent.GetValue("ContainerID"));
                if(prefix.Length>0 && container.Length>0)ids.Add(prefix,container);
            }
        }
        using(var root=Registry.LocalMachine.OpenSubKey(EnumRoot+"USBPRINT")) {
            if(root==null)throw new Unavailable();
            foreach(string model in root.GetSubKeyNames())using(var group=root.OpenSubKey(model)) {
                if(group==null)throw new Unavailable();
                foreach(string child in group.GetSubKeyNames())using(var key=group.OpenSubKey(child)) {
                    if(key==null)throw new Unavailable();
                    string id=@"USBPRINT\"+model+@"\"+child;
                    uint node,status,problem;
                    uint cr=CM_Locate_DevNodeW(out node,id,0);
                    if(cr!=0 && cr!=13)throw new Unavailable(); // CR_NO_SUCH_DEVNODE
                    string port;
                    using(var parameters=key.OpenSubKey("Device Parameters"))
                        port=parameters==null?"":Convert.ToString(parameters.GetValue("PortName")).ToUpperInvariant();
                    if(!Usb(port))continue;
                    string container;
                    bool match=id.StartsWith(Model+@"\",StringComparison.OrdinalIgnoreCase)
                        && child.EndsWith("&"+port,StringComparison.OrdinalIgnoreCase)
                        && ids.TryGetValue(child.Substring(0,child.Length-port.Length-1),out container)
                        && String.Equals(container,Convert.ToString(key.GetValue("ContainerID")),StringComparison.OrdinalIgnoreCase);
                    if(match && port==s.Port)s.Known=true;
                    if(cr!=0)continue;
                    if(!s.Live.Add(port))throw new Unavailable();
                    if(match && CM_Get_DevNode_Status(out status,out problem,node,0)==0 && (status&8)!=0 && problem==0)
                        s.Delta.Add(port);
                }
            }
        }
    }

    static State Read(string requested) {
        var s=new State();
        using(var query=new ManagementObjectSearcher("SELECT Name,DriverName,PortName,Local,Network,Shared,WorkOffline,PrinterState FROM Win32_Printer"))
        using(var result=query.Get())foreach(ManagementObject q in result) {
            string name=Convert.ToString(q["Name"]), port=Convert.ToString(q["PortName"]).ToUpperInvariant();
            if(String.Equals(Convert.ToString(q["DriverName"]),Driver,StringComparison.OrdinalIgnoreCase) && Usb(port)) {
                s.Queues++;
                if((requested==null && s.Name==null) || requested==name) {
                    s.Name=name;s.Port=port;
                    s.Offline=Convert.ToBoolean(q["WorkOffline"]);
                    s.Blocked=!Convert.ToBoolean(q["Local"]) || Convert.ToBoolean(q["Network"]) ||
                        Convert.ToBoolean(q["Shared"]) || (Convert.ToUInt32(q["PrinterState"])&1)!=0;
                    continue;
                }
            }
            foreach(string p in port.Split(','))s.Used.Add(p.Trim());
        }
        if(s.Name!=null)Devices(s);
        return s;
    }

    static Form Picker(string name,string[] choices) {
        var form=new Form { Text="هم‌نفس | اتصال دلتا", ClientSize=new Size(410,155),StartPosition=FormStartPosition.CenterScreen,
            MaximizeBox=false,MinimizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog,TopMost=true,
            Font=new Font("Tahoma",10),RightToLeft=RightToLeft.Yes };
        var label=new Label {Text="چند چاپگر مشابه پیدا شد. پورت "+name+" را انتخاب کنید.",Left=16,Top=15,Width=378,Height=44};
        var ports=new ComboBox {Left=16,Top=62,Width=378,RightToLeft=RightToLeft.No,DropDownStyle=ComboBoxStyle.DropDownList};
        ports.Items.AddRange(choices);
        var ok=new Button {Text="اتصال و چاپ",Enabled=false,Left=245,Top=106,Width=149,Height=35,DialogResult=DialogResult.OK};
        var cancel=new Button {Text="انصراف",Left=16,Top=106,Width=100,Height=35,DialogResult=DialogResult.Cancel};
        ports.SelectedIndexChanged+=(a,b)=>{form.Tag=ports.SelectedItem;ok.Enabled=form.Tag!=null;};
        form.CancelButton=cancel;
        form.Controls.AddRange(new Control[]{label,ports,ok,cancel});
        return form;
    }
    static string Choose(string name,string[] choices) {
        using(var dialog=Picker(name,choices))
        using(var timer=new Timer {Interval=25000}) {
            timer.Tick+=(a,b)=>dialog.Close();
            timer.Start();
            if(dialog.ShowDialog()!=DialogResult.OK)throw new Unavailable();
            return (string)dialog.Tag;
        }
    }

    static void RequireEmpty(string queue,string job) {
        if(String.IsNullOrEmpty(job) || job.StartsWith(queue+",",StringComparison.OrdinalIgnoreCase))
            throw new Unavailable();
    }

    static void Apply(State first,string target) {
        var now=Read(first.Name);
        var choices=now.Choices();
        if(choices==null || now.Port!=first.Port || !choices.SequenceEqual(first.Choices()) || !choices.Contains(target))
            throw new Unavailable();
        using(var query=new ManagementObjectSearcher("SELECT * FROM Win32_Printer"))
        using(var result=query.Get())foreach(ManagementObject q in result) {
            if(Convert.ToString(q["Name"])!=now.Name)continue;
            if(Convert.ToString(q["DriverName"])!=Driver || Convert.ToString(q["PortName"])!=now.Port ||
                Convert.ToBoolean(q["Shared"]) || Convert.ToBoolean(q["Network"]) || !Convert.ToBoolean(q["Local"]) ||
                (Convert.ToUInt32(q["PrinterState"])&1)!=0)throw new Unavailable();
            using(var jobs=new ManagementObjectSearcher("SELECT Name FROM Win32_PrintJob"))
            using(var list=jobs.Get())foreach(ManagementObject job in list)
                RequireEmpty(now.Name,Convert.ToString(job["Name"]));
            q["PortName"]=target;
            q["WorkOffline"]=false;
            q.Put(new PutOptions {Type=PutType.UpdateOnly});
            var check=Read(now.Name);
            if(check.Port!=target || check.Offline || !check.Known || !check.Choices().Contains(target))throw new Unavailable();
            return;
        }
        throw new Unavailable();
    }

    static void Connect(State s,bool startup,Func<string,string[],string> choose,Action<State,string> apply) {
        if(s.Name==null || (startup && s.Queues!=1))return;
        var choices=s.Choices();
        if(choices==null)return;
        if(choices.Length>1 && startup)return;
        string target=choices.Length==1?choices[0]:choose(s.Name,choices);
        if(!choices.Contains(target))throw new Unavailable();
        // Leave an intentionally offline queue alone at startup if its port hasn't moved.
        if(target!=s.Port || (!startup && s.Offline))apply(s,target);
    }
    internal static void Startup() {
        try {Connect(Read(null),true,Choose,Apply);} catch(Exception) { /* Recheck when Delta is selected. */ }
    }
    internal static bool BeforePrint(string name) {
        try {
            var state=Read(name);
            Connect(state,false,Choose,Apply);
            // Only the local USB queue with the verified 2120T(Label) driver emits this dialect.
            return state.Name!=null && !state.Blocked;
        } catch(Exception) {throw new Unavailable();}
    }

    internal static bool Test() {
        RequireEmpty(Driver,"GoDEX G500, 12");
        try {RequireEmpty(Driver,"2120T(Label), 2");return false;}catch(Unavailable){}
        var s=new State {Name=Driver,Known=true,Queues=1,Port="USB006"};
        string result=null;
        Action<State,string> set=(queue,target)=>result=target;
        Func<string,string[],string> pick=(name,ports)=>"USB009";
        Func<bool> blocked=()=>{try{Connect(s,false,pick,set);return false;}catch(Unavailable){return true;}};
        s.Live.Add("USB007");
        if(!blocked())return false;
        s.Delta.Add("USB008");s.Live.Add("USB008");
        Connect(s,true,pick,set);if(result!="USB008")return false;
        result=null;s.Used.Add("USB008");if(!blocked())return false;
        s.Used.Clear();s.Live.Add(s.Port);if(!blocked())return false;
        s.Live.Remove(s.Port);s.Queues=2;if(!blocked())return false;
        s.Queues=1;s.Blocked=true;if(!blocked())return false;
        s.Blocked=false;s.Delta.Add("USB009");s.Live.Add("USB009");
        Connect(s,true,pick,set);if(result!=null)return false;
        try {Connect(s,false,(name,ports)=>null,set);return false;}catch(Unavailable){}
        Connect(s,false,pick,set);if(result!="USB009")return false;
        result=null;s.Port="USB008";Connect(s,false,pick,set);if(result!=null)return false;
        s.Offline=true;Connect(s,true,pick,set);if(result!=null)return false;
        Connect(s,false,pick,set);if(result!=s.Port)return false;
        result=null;s.Known=false;Connect(s,false,pick,set);
        return result==null;
    }
}
