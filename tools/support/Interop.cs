// Build-time import of the installed Windows Desktop Sharing type library.
using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
class Interop : ITypeLibImporterNotifySink {
 [DllImport("oleaut32.dll")] static extern int LoadRegTypeLib(ref Guid g, short major, short minor, int lcid, out ITypeLib lib);
 public Assembly ResolveRef(object o){throw new InvalidOperationException("Unexpected external reference");}
 public void ReportEvent(ImporterEventKind kind,int code,string text){if(kind!=ImporterEventKind.NOTIF_TYPECONVERTED)Console.WriteLine(text);}
 static void Main(){
  var id=new Guid("CC802D05-AE07-4C15-B496-DB9D22AA0A84");ITypeLib lib;
  Marshal.ThrowExceptionForHR(LoadRegTypeLib(ref id,1,0,0,out lib));
  var a=new TypeLibConverter().ConvertTypeLibToAssembly(lib,"WindowsSharing.dll",TypeLibImporterFlags.ImportAsX64,new Interop(),null,null,"Rdp",null);
  a.Save("WindowsSharing.dll");
 }
}
