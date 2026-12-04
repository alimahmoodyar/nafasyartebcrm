using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal static class StationDevice
{
    private const string Origin = "chrome-extension://kloniieifgpiopchnggjglmcdkbggkde/";
    private const string PlatformProvider = "Microsoft Platform Crypto Provider";
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 4096, RecursionLimit = 8 };

    private static int Main(string[] args)
    {
        try
        {
            if (args.Length == 2 && args[0] == "--inspect")
            {
                using (X509Certificate2 cert = FindCertificate(args[1]))
                using (RSACng key = OpenTpmKey(cert))
                    Console.WriteLine(Fingerprint(cert));
                return 0;
            }
            if (args.Length == 0 || args[0] != Origin) return 1;
            using (Stream input = Console.OpenStandardInput())
            using (Stream output = Console.OpenStandardOutput())
            {
                var request = Json.Deserialize<Dictionary<string, object>>(ReadMessage(input));
                if (request.Count != 1 || !request.ContainsKey("payload")) return 1;
                var payload = request["payload"] as string;
                if (request["payload"] != null && payload == null) return 1;
                string thumbprint = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "certificate.txt")).Trim();
                using (X509Certificate2 cert = FindCertificate(thumbprint))
                using (RSACng key = OpenTpmKey(cert))
                {
                    var reply = new Dictionary<string, string> { { "fingerprint", Fingerprint(cert) } };
                    if (payload != null)
                    {
                        bool enrollment = ValidatePayload(payload);
                        reply.Add("signature", Convert.ToBase64String(key.SignData(Encoding.UTF8.GetBytes(payload), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)));
                        if (enrollment) reply.Add("certificate", Convert.ToBase64String(cert.RawData));
                    }
                    WriteMessage(output, Json.Serialize(reply));
                }
            }
            return 0;
        }
        catch (Exception error)
        {
            if (args.Length > 0 && args[0] == "--inspect") Console.Error.WriteLine(error.Message);
            return 1;
        }
    }

    private static X509Certificate2 FindCertificate(string thumbprint)
    {
        if (!Regex.IsMatch(thumbprint, "^[a-fA-F0-9]{40}$")) throw new InvalidOperationException("Use the Windows certificate thumbprint.");
        using (var store = new X509Store(StoreName.My, StoreLocation.CurrentUser))
        {
            store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
            var matches = store.Certificates.Find(X509FindType.FindByThumbprint, thumbprint, false);
            if (matches.Count != 1) throw new InvalidOperationException("Certificate not found in Current User > Personal.");
            var certificate = matches[0];
            if (certificate.NotBefore.ToUniversalTime() <= DateTime.UtcNow && certificate.NotAfter.ToUniversalTime() > DateTime.UtcNow)
                return certificate;
            certificate.Dispose();
            throw new InvalidOperationException("Station certificate is expired or not yet valid.");
        }
    }

    private static RSACng OpenTpmKey(X509Certificate2 cert)
    {
        RSA candidate = cert.GetRSAPrivateKey();
        var key = candidate as RSACng;
        if (key != null && key.Key.Provider.Provider == PlatformProvider &&
            key.Key.ExportPolicy == CngExportPolicies.None && key.KeySize >= 2048 && key.KeySize <= 4096)
            return key;
        if (candidate != null) candidate.Dispose();
        throw new InvalidOperationException("A non-exportable TPM-backed RSA key is required.");
    }

    private static string Fingerprint(X509Certificate2 cert)
    {
        using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(cert.RawData)).Replace("-", "").ToLowerInvariant();
    }

    private static bool ValidatePayload(string payload)
    {
        if (payload.Length > 2048) throw new InvalidDataException();
        var parts = Json.Deserialize<string[]>(payload);
        if (parts == null || parts.Length == 0) throw new InvalidDataException();
        if (parts.Length == 2 && parts[0] == "hamnafas-tpm-link-v1" &&
            Regex.IsMatch(parts[1], "^[a-fA-F0-9-]{36}\\.[a-fA-F0-9]{64}$")) return true;
        if (parts.Length != 6 || !Regex.IsMatch(parts[1], "^station:[a-fA-F0-9-]{36}$"))
            throw new InvalidDataException();
        if (parts[0] == "hamnafas-tpm-punch-v1" && GuidText(parts[2]) &&
            !String.IsNullOrWhiteSpace(parts[3]) && parts[3].Length <= 220 &&
            Regex.IsMatch(parts[4], "^[0-9T:Z.\\-]{24}$") &&
            (parts[5] == "in" || parts[5] == "out" || parts[5] == "auto")) return false;
        if (parts[0] == "hamnafas-tpm-api-v1" && Regex.IsMatch(parts[4], "^[0-9]{13}$") &&
            ((parts[2] == "GET" && parts[5] == "" && Regex.IsMatch(parts[3], "^/api/personnel/stations/(link|faces|audio/sound)(\\?[^#]*)?$")) ||
             (parts[2] == "POST" && parts[3] == "/api/personnel/stations/faces" && Regex.IsMatch(parts[5], "^[A-Za-z0-9+/]{43}=$")))) return false;
        throw new InvalidDataException();
    }

    private static bool GuidText(string value)
    {
        Guid id;
        return Guid.TryParseExact(value, "D", out id);
    }

    private static string ReadMessage(Stream stream)
    {
        var reader = new BinaryReader(stream, Encoding.UTF8, true);
        int length = reader.ReadInt32();
        if (length <= 0 || length > 12288) throw new InvalidDataException();
        var bytes = reader.ReadBytes(length);
        if (bytes.Length != length) throw new EndOfStreamException();
        return new UTF8Encoding(false, true).GetString(bytes);
    }

    private static void WriteMessage(Stream stream, string message)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(message);
        var writer = new BinaryWriter(stream, Encoding.UTF8, true);
        writer.Write(bytes.Length);
        writer.Write(bytes);
        writer.Flush();
    }
}
