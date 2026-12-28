using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace HamNafas {
// R2 consumes a capture only for the current sample. Keep one V2 connection
// across snapshot, RAM payload, request and acknowledgement. No flash commands.
// Reference: https://github.com/stlink-org/stlink/blob/develop/inc/stlink_cmd.h
internal interface IOxygenPort:IDisposable {
 byte[] Read(uint address,int length);
 void Request(uint[] fields,uint token);
}
internal sealed class OxygenFault:IOException {
 internal readonly string kind;
 internal OxygenFault(string category,string message):base(message){kind=category;}
}
internal sealed class OxygenPort:IOxygenPort {
 internal int Speed{get;private set;}
 // ST-LINK/V2 debug API from J22. Select the nearest supported rate at
 // or below the successful CLI request. Never report this as measured.
 internal static int Clock(int requested,out byte divisor){
  int[] rates={4000,1800,1200,950,480,240,125,100};
  byte[] codes={0,1,2,3,7,15,31,40};
  for(int i=0;i<rates.Length;i++)if(requested>=rates[i]){divisor=codes[i];return rates[i];}
  divisor=0;return 0;
 }
 void SelectClock(int requested){
  byte div;int rate=Clock(requested,out div);
  if(rate==0)return;
  var cmd=new byte[16];cmd[0]=0xf1;Send(cmd);
  byte[] version=Receive(6);int v=(version[0]<<8)|version[1];
  if(v>>12!=2||((v>>6)&63)<22)return;
  cmd[0]=0xf2;cmd[1]=0x43;cmd[2]=div;Send(cmd);
  if(Receive(2)[0]==0x80)Speed=rate;
 }
 const uint RequestBase=0x20000fc0;
 const string Error="ارتباط مستقیم با ST-LINK/V2 برقرار نشد. درایور و اتصال را بررسی کنید.";
 SafeFileHandle file=null;
 IntPtr usb;
 bool entered=false;
 [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
 static extern uint CM_Get_Device_Interface_ListW(ref Guid id,string device,[Out] char[] paths,uint length,uint flags);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
 static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint mode,uint flags,IntPtr template);
 [DllImport("winusb.dll")] static extern bool WinUsb_Initialize(SafeFileHandle file,out IntPtr usb);
 [DllImport("winusb.dll")] static extern bool WinUsb_Free(IntPtr usb);
 [DllImport("winusb.dll")] static extern bool WinUsb_SetPipePolicy(IntPtr usb,byte pipe,uint policy,uint length,ref uint value);
 [DllImport("winusb.dll")] static extern bool WinUsb_WritePipe(IntPtr usb,byte pipe,byte[] buffer,uint length,out uint done,IntPtr asyncOp);
 [DllImport("winusb.dll")] static extern bool WinUsb_ReadPipe(IntPtr usb,byte pipe,[Out] byte[] buffer,uint length,out uint done,IntPtr asyncOp);

#if STATION_TEST
 internal OxygenPort(bool simulation){Check.That(simulation,"No USB");}
#endif
 readonly bool managed;
 internal OxygenPort(int requested=0){
  managed=requested>0;
#if STATION_TEST
  throw new InvalidOperationException("Hardware disabled in tests");
#else
  // Interface GUID from the bundled ST driver. Only the dedicated V2 debug device.
  Guid id=new Guid("DBCE1CD9-A320-4b51-A365-A0C3F3C5FB29");
  var paths=new char[32768];
  Check.That(CM_Get_Device_Interface_ListW(ref id,null,paths,(uint)paths.Length,0)==0,Error);
  var v2=new string(paths).Split('\0').Where(p=>p.StartsWith(@"\\?\usb#vid_0483&pid_3748#",StringComparison.OrdinalIgnoreCase)).ToArray();
  Check.That(v2.Length==1,"برای کالیبراسیون فقط یک ST-LINK/V2 متصل کنید.");
  try{
   file=CreateFileW(v2[0],0xc0000000,0,IntPtr.Zero,3,0x40000000,IntPtr.Zero);
   Check.That(!file.IsInvalid&&WinUsb_Initialize(file,out usb),Error);
   uint timeout=1500;
   foreach(byte pipe in new byte[]{2,0x81})Check.That(WinUsb_SetPipePolicy(usb,pipe,3,4,ref timeout),Error);
   if(requested>0)SelectClock(requested);
   var enter=new byte[16];enter[0]=0xf2;enter[1]=0x30;enter[2]=0xa3;
   Send(enter);
   if(Receive(2)[0]!=0x80){Check.That(managed,Error);throw new OxygenFault("swd","پروگرامر متصل است ولی ارتباط SWD با تراشه برقرار نشد.");}
   entered=true;
  }catch{Dispose();throw;}
#endif
 }
 void Send(byte[] packet){
#if STATION_TEST
  Console.WriteLine("TX "+Convert.ToBase64String(packet));
  Check.That(Console.ReadLine()=="OK",Error);
#else
  uint n;Check.That(WinUsb_WritePipe(usb,2,packet,(uint)packet.Length,out n,IntPtr.Zero)&&n==packet.Length,Error);
#endif
 }
 byte[] Receive(int size){
#if STATION_TEST
  Console.WriteLine("RX "+size);
  var data=Convert.FromBase64String(Console.ReadLine());
  Check.That(data.Length==size,Error);return data;
#else
  uint n;var bytes=new byte[size];
  Check.That(WinUsb_ReadPipe(usb,0x81,bytes,(uint)size,out n,IntPtr.Zero)&&n==size,Error);
  return bytes;
#endif
 }
 void Transfer(byte operation,uint address,int size){
  var cmd=new byte[16];cmd[0]=0xf2;cmd[1]=operation;
  BitConverter.GetBytes(address).CopyTo(cmd,2);BitConverter.GetBytes((ushort)size).CopyTo(cmd,6);
  Send(cmd);
 }
 void Verify(){
  var status=new byte[16];status[0]=0xf2;status[1]=0x3b;
  Send(status);if(Receive(2)[0]!=0x80){Check.That(managed,Error);throw new OxygenFault("swd","پاسخ تراشه روی SWD تأیید نشد. تغذیه و سیم‌های برد را بررسی کنید.");}
 }
 public byte[] Read(uint address,int size){
  Check.That((address&3)==0&&size>0&&size<=1024&&size%4==0,Error);
  Transfer(7,address,size);var result=Receive(size);Verify();return result;
 }
 public void Request(uint[] fields,uint token){
  Check.That(fields.Length==10&&token!=0,Error);
  var payload=new byte[40];Buffer.BlockCopy(fields,0,payload,0,40);
  Transfer(8,RequestBase,40);Send(payload);Verify();
  Check.That(Read(RequestBase,40).SequenceEqual(payload),"دادهٔ درخواست سنسور تطبیق نشد.");
  Transfer(8,RequestBase+40,4);Send(BitConverter.GetBytes(token));Verify();
 }
 public void Dispose(){
  if(usb!=IntPtr.Zero){
   if(entered)try{var exit=new byte[16];exit[0]=0xf2;exit[1]=0x21;Send(exit);}catch(InvalidDataException){}
   WinUsb_Free(usb);usb=IntPtr.Zero;
  }
  if(file!=null)file.Dispose();
 }
}
}
