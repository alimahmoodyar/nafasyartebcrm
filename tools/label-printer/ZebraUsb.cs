using System;
using System.Collections.Generic;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

// Only an unqueued GX430t on the Windows USB print stack can use this path.
// The client selects a display name. Device paths never cross the HTTP boundary.
internal static class ZebraUsb {
    const string Child = @"USBPRINT\ZEBRA_TECHNOLOGIESZTC_GX430T\";
    const string Parent = @"USB\VID_0A5F&PID_0088\";
    const string InterfaceId = "#{28D78FAD-5A12-11D1-AE5B-0000F803A8C2}";
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)]
    static extern uint CM_Locate_DevNodeW(out uint node,string id,uint flags);
    [DllImport("cfgmgr32.dll")]
    static extern uint CM_Get_Parent(out uint parent,uint node,uint flags);
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)]
    static extern uint CM_Get_Device_IDW(uint node,StringBuilder id,uint length,uint flags);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint attributes,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool WriteFile(SafeFileHandle h,byte[] buffer,int length,out int written,IntPtr overlapped);

    internal static Dictionary<string,string> Discover(HashSet<string> occupied) {
        var result=new Dictionary<string,string>();
        using(var root=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\"+Child.TrimEnd('\\'))) {
            if(root==null)return result;
            foreach(string instance in root.GetSubKeyNames()) {
                string id=Child+instance;
                string port=Convert.ToString(Registry.GetValue(@"HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Enum\"+id+@"\Device Parameters","PortName",null));
                if(!Regex.IsMatch(port,@"^USB[0-9]{3,5}$")||occupied.Contains(port))continue;
                uint node,parent;
                var name=new StringBuilder(256);
                if(CM_Locate_DevNodeW(out node,id,0)!=0||CM_Get_Parent(out parent,node,0)!=0||
                    CM_Get_Device_IDW(parent,name,256,0)!=0||!name.ToString().StartsWith(Parent,StringComparison.OrdinalIgnoreCase))continue;
                result["Zebra GX430t ("+port+")"]=@"\\?\"+name.ToString().Replace('\\','#')+InterfaceId;
            }
        }
        return result;
    }

    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool ReadFile(SafeFileHandle h,byte[] buffer,int length,out int read,IntPtr overlapped);

    internal static bool Ready(string status) {
        var rows=Regex.Matches(status,@"\x02([0-9A-Za-z,]+)\x03");
        if(rows.Count!=3)return false;
        string[] a=rows[0].Groups[1].Value.Split(','), b=rows[1].Groups[1].Value.Split(',');
        if(a.Length!=12||b.Length!=11)return false;
        foreach(int i in new[]{1,2,4,5,6,7,9,10,11})if(!Regex.IsMatch(a[i],"^0+$"))return false;
        foreach(int i in new[]{2,3,8})if(!Regex.IsMatch(b[i],"^0+$"))return false;
        return true;
    }
    // Status queries never resume, clear or replay any earlier job.
    static bool Check(SafeFileHandle usb) {
        byte[] query=Encoding.ASCII.GetBytes("~HS\r\n"),buf=new byte[1024];
        int n;
        if(!WriteFile(usb,query,query.Length,out n,IntPtr.Zero)||n!=query.Length)return false;
        string status="";
        for(int i=0;i<6;i++) {
            if(!ReadFile(usb,buf,buf.Length,out n,IntPtr.Zero)||n==0)return false;
            status+=Encoding.ASCII.GetString(buf,0,n);
            if(Regex.Matches(status,@"\x03").Count>=3)return Ready(status);
        }
        return false;
    }
    internal static void Send(string path,byte[] data,Action claim) {
        using(var usb=CreateFileW(path,0xC0000000,3,IntPtr.Zero,3,0,IntPtr.Zero)) {
            if(usb.IsInvalid)throw new IOException();
            var check=System.Threading.Tasks.Task.Factory.StartNew(()=>Check(usb));
            if(!check.Wait(4000)||!check.Result)throw new InvalidOperationException();
            claim();
            int written;
            if(!WriteFile(usb,data,data.Length,out written,IntPtr.Zero)||written!=data.Length)throw new IOException();
        }
    }
}
