using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Philia Reader Discord Companion")]
[assembly: AssemblyDescription("Local tray bridge for Philia Reader Discord Rich Presence (no user token).")]
[assembly: AssemblyProduct("Philia Tracker")]
[assembly: AssemblyVersion("1.0.4.0")]
[assembly: AssemblyFileVersion("1.0.4.0")]

namespace PhiliaDiscordCompanion
{
    internal static class Constants
    {
        public const string AppId = "philia-companion";
        public const int ProtocolVersion = 1;
        public const string Version = "1.0.4";
        public const string TrackerClientId = "1577000048607105204";
        public const string ReaderClientId = "1586982843488141324";
        public const string TrackerLogoUrl = "https://philiatracker.my.id/philia-tracker-logo.png";
        public const string ReaderLogoUrl = "https://philiatracker.my.id/philia-reader-icon.png";
        public const string LegacyLogoUrl = "https://philiatracker.my.id/philia-reader-logo.png";

        public static string LogoUrlForMode(string appMode)
        {
            return appMode == "tracker" ? TrackerLogoUrl : ReaderLogoUrl;
        }
        public const int ModeSwitchDebounceMs = 1500;
        public const int ClientSwitchCooldownMs = 500;
        public const string PhiliaUrl = "https://philiatracker.my.id/dashboard?tab=library";
        public const string RunRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public const string RunRegistryName = "PhiliaDiscordCompanion";
        public const int StaleActivitySeconds = 300;
        public const int MaxBodyBytes = 32 * 1024;
        public static readonly int[] CandidatePorts = new[] { 8766, 8767, 8768, 8769, 8770 };
    }

    internal sealed class PresenceSnapshot
    {
        public bool Active;
        public string SessionId;
        public string AppMode;
        public int ActivityType;
        public string TargetClientId;
        public string Title;
        public string Details;
        public string State;
        public string CoverUrl;
        public string LargeText;
        public string SmallImage;
        public string SmallText;
        public bool Paused;
        public long? StartTimestampSec;
        public long UpdatedAtUnix;
    }

    internal sealed class DiscordIpcClient : IDisposable
    {
        private string _clientId;
        private string _activeClientId;
        private readonly object _lock = new object();
        private NamedPipeClientStream _pipe;
        private string _state = "discord_not_running";
        private string _lastError = null;
        private DateTime _lastConnectAttempt = DateTime.MinValue;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();

        public DiscordIpcClient(string clientId)
        {
            _clientId = clientId;
        }

        public Dictionary<string, object> GetStatus()
        {
            lock (_lock)
            {
                return new Dictionary<string, object>
                {
                    { "state", _state },
                    { "activeClientId", _activeClientId },
                    { "lastError", _lastError }
                };
            }
        }

        public string ActiveClientId
        {
            get { lock (_lock) { return _activeClientId; } }
        }

        public bool IsConnected
        {
            get { lock (_lock) { return _pipe != null && _pipe.IsConnected; } }
        }

        public string CurrentState
        {
            get { lock (_lock) { return _state; } }
        }

        private void CloseUnlocked()
        {
            if (_pipe != null)
            {
                try { _pipe.Dispose(); } catch { }
                _pipe = null;
            }
            _activeClientId = null;
        }

        private void SendPacketUnlocked(int op, object payload)
        {
            if (_pipe == null || !_pipe.IsConnected)
                throw new IOException("Discord IPC not connected");
            byte[] body = Encoding.UTF8.GetBytes(_json.Serialize(payload));
            byte[] header = new byte[8];
            Buffer.BlockCopy(BitConverter.GetBytes(op), 0, header, 0, 4);
            Buffer.BlockCopy(BitConverter.GetBytes(body.Length), 0, header, 4, 4);
            _pipe.Write(header, 0, 8);
            _pipe.Write(body, 0, body.Length);
            _pipe.Flush();
        }

        private Dictionary<string, object> ReadPacketUnlocked()
        {
            byte[] header = ReadExactUnlocked(8);
            int length = BitConverter.ToInt32(header, 4);
            if (length < 0 || length > 1024 * 1024)
                throw new IOException("Invalid Discord IPC frame length");
            byte[] body = ReadExactUnlocked(length);
            string text = Encoding.UTF8.GetString(body);
            try
            {
                var parsed = _json.Deserialize<Dictionary<string, object>>(text);
                return parsed ?? new Dictionary<string, object>();
            }
            catch
            {
                return new Dictionary<string, object>();
            }
        }

        private byte[] ReadExactUnlocked(int count)
        {
            byte[] buffer = new byte[count];
            int offset = 0;
            while (offset < count)
            {
                int read = _pipe.Read(buffer, offset, count - offset);
                if (read <= 0) throw new EndOfStreamException("Discord IPC closed");
                offset += read;
            }
            return buffer;
        }

        private bool TryConnectUnlocked()
        {
            for (int i = 0; i < 10; i++)
            {
                NamedPipeClientStream candidate = null;
                try
                {
                    candidate = new NamedPipeClientStream(".", "discord-ipc-" + i, PipeDirection.InOut);
                    candidate.Connect(150);
                    _pipe = candidate;
                    SendPacketUnlocked(0, new Dictionary<string, object>
                    {
                        { "v", 1 },
                        { "client_id", _clientId }
                    });
                    var resp = ReadPacketUnlocked();
                    object evtObj;
                    if (resp.TryGetValue("evt", out evtObj) && string.Equals(Convert.ToString(evtObj), "ERROR", StringComparison.OrdinalIgnoreCase))
                    {
                        CloseUnlocked();
                        _state = "rpc_error";
                        _lastError = "Discord handshake rejected";
                        return false;
                    }
                    _state = "ready";
                    _activeClientId = _clientId;
                    _lastError = null;
                    return true;
                }
                catch
                {
                    if (_pipe != null) CloseUnlocked();
                    else if (candidate != null) { try { candidate.Dispose(); } catch { } }
                }
            }
            _state = "discord_not_running";
            _lastError = null;
            return false;
        }

        public bool EnsureConnected(bool force)
        {
            lock (_lock)
            {
                if (_pipe != null && _pipe.IsConnected) return true;
                if (!force && (DateTime.UtcNow - _lastConnectAttempt).TotalSeconds < 3.0)
                    return false;
                _lastConnectAttempt = DateTime.UtcNow;
                return TryConnectUnlocked();
            }
        }

        private bool SetActivityUnlocked(Dictionary<string, object> activity)
        {
            try
            {
                var args = new Dictionary<string, object>
                {
                    { "pid", Process.GetCurrentProcess().Id },
                    { "activity", activity }
                };
                var payload = new Dictionary<string, object>
                {
                    { "cmd", "SET_ACTIVITY" },
                    { "args", args },
                    { "nonce", Guid.NewGuid().ToString() }
                };
                SendPacketUnlocked(1, payload);
                var resp = ReadPacketUnlocked();
                object evtObj;
                if (resp.TryGetValue("evt", out evtObj) && string.Equals(Convert.ToString(evtObj), "ERROR", StringComparison.OrdinalIgnoreCase))
                {
                    _state = "rpc_error";
                    _lastError = "Discord rejected activity update";
                    return false;
                }
                _state = "ready";
                _lastError = null;
                return true;
            }
            catch (Exception ex)
            {
                CloseUnlocked();
                _state = "discord_not_running";
                _lastError = ex.Message;
                return false;
            }
        }

        public bool SetActivity(Dictionary<string, object> activity)
        {
            lock (_lock)
            {
                if ((_pipe == null || !_pipe.IsConnected) && !EnsureConnected(true))
                    return false;
                return SetActivityUnlocked(activity);
            }
        }

        public bool SwitchAndSetActivity(string targetClientId, Dictionary<string, object> activity)
        {
            lock (_lock)
            {
                bool connected = _pipe != null && _pipe.IsConnected;
                if (connected && _activeClientId != targetClientId)
                {
                    try { SetActivityUnlocked(null); } catch { }
                    CloseUnlocked();
                    Thread.Sleep(Constants.ClientSwitchCooldownMs);
                    _clientId = targetClientId;
                    _lastConnectAttempt = DateTime.UtcNow;
                    if (!TryConnectUnlocked()) return false;
                }
                else if (!connected)
                {
                    _clientId = targetClientId;
                    _lastConnectAttempt = DateTime.UtcNow;
                    if (!TryConnectUnlocked()) return false;
                }
                return SetActivityUnlocked(activity);
            }
        }

        public void Dispose()
        {
            lock (_lock)
            {
                CloseUnlocked();
                _state = "discord_not_running";
            }
        }
    }

    internal sealed class CompanionServer : IDisposable
    {
        private readonly DiscordIpcClient _ipc;
        private readonly object _lock = new object();
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private TcpListener _listener;
        private Thread _acceptThread;
        private volatile bool _running;
        private PresenceSnapshot _current;
        private DateTime _lastHeartbeatUtc = DateTime.MinValue;
        private System.Threading.Timer _switchTimer;
        private int _switchGen = 0;
        private bool _switching = false;
        public int Port { get; private set; }
        public event Action StatusChanged;

        public CompanionServer(DiscordIpcClient ipc)
        {
            _ipc = ipc;
        }

        public bool Start()
        {
            foreach (int port in Constants.CandidatePorts)
            {
                try
                {
                    var listener = new TcpListener(IPAddress.Loopback, port);
                    listener.Start();
                    _listener = listener;
                    Port = port;
                    _running = true;
                    _acceptThread = new Thread(AcceptLoop) { IsBackground = true, Name = "PhiliaHttpAccept" };
                    _acceptThread.Start();
                    return true;
                }
                catch
                {
                    // try next candidate port
                }
            }
            return false;
        }

        private static string ComputeMd5Hex(byte[] bytes)
        {
            using (var md5 = System.Security.Cryptography.MD5.Create())
            {
                byte[] hash = md5.ComputeHash(bytes);
                var sb = new StringBuilder(32);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        private static Dictionary<string, string> ParseQueryString(string rawTarget)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            int qIdx = rawTarget.IndexOf('?');
            if (qIdx < 0 || qIdx + 1 >= rawTarget.Length) return dict;
            string qs = rawTarget.Substring(qIdx + 1);
            foreach (string part in qs.Split('&'))
            {
                if (string.IsNullOrEmpty(part)) continue;
                int eq = part.IndexOf('=');
                if (eq < 0) dict[Uri.UnescapeDataString(part.Replace('+', ' '))] = "";
                else
                {
                    string k = Uri.UnescapeDataString(part.Substring(0, eq).Replace('+', ' '));
                    string v = Uri.UnescapeDataString(part.Substring(eq + 1).Replace('+', ' '));
                    dict[k] = v;
                }
            }
            return dict;
        }

        private Dictionary<string, object> FetchAudioPayload(string rawTarget)
        {
            var qs = ParseQueryString(rawTarget);
            string mode = qs.ContainsKey("mode") ? qs["mode"].Trim().ToLowerInvariant() : "word";
            string kanji = qs.ContainsKey("kanji") ? qs["kanji"].Trim() : "";
            string kana = qs.ContainsKey("kana") ? qs["kana"].Trim() : kanji;
            string text = qs.ContainsKey("text") ? qs["text"].Trim() : (string.IsNullOrEmpty(kana) ? kanji : kana);
            if (text.Length > 200) text = text.Substring(0, 200);

            var candidates = new List<Tuple<string, string, bool>>();
            if (mode == "sentence")
            {
                if (string.IsNullOrEmpty(text)) return new Dictionary<string, object> { { "ok", false }, { "error", "Teks kalimat kosong" } };
                string qt = Uri.EscapeDataString(text);
                candidates.Add(Tuple.Create("google-tts", "https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=" + qt, false));
                candidates.Add(Tuple.Create("philia-tts", "https://audio.philiaspace.my.id/audio?text=" + qt + "&speed=1.0", false));
            }
            else
            {
                if (string.IsNullOrEmpty(kanji) && string.IsNullOrEmpty(kana)) return new Dictionary<string, object> { { "ok", false }, { "error", "Kata kosong" } };
                string qk = Uri.EscapeDataString(string.IsNullOrEmpty(kanji) ? kana : kanji);
                string qr = Uri.EscapeDataString(string.IsNullOrEmpty(kana) ? kanji : kana);
                candidates.Add(Tuple.Create("jpod101", "https://assets.languagepod101.com/dictionary/japanese/audiomp3.php?kanji=" + qk + "&kana=" + qr, true));
                candidates.Add(Tuple.Create("google-tts", "https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=" + qr, false));
            }

            try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; } catch { }
            string lastErr = "Audio tidak tersedia";
            foreach (var c in candidates)
            {
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(c.Item2);
                    req.Timeout = 6000;
                    req.ReadWriteTimeout = 6000;
                    req.AllowAutoRedirect = true;
                    req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var rs = resp.GetResponseStream())
                    using (var ms = new MemoryStream())
                    {
                        if (rs == null) continue;
                        rs.CopyTo(ms);
                        byte[] bytes = ms.ToArray();
                        if (bytes.Length < 256 || bytes.Length > 4000000) { lastErr = c.Item1 + ": invalid size"; continue; }
                        if (bytes[0] == (byte)'<' || bytes[0] == (byte)'{') { lastErr = c.Item1 + ": markup response"; continue; }
                        string md5 = ComputeMd5Hex(bytes);
                        if (c.Item3 && (bytes.Length == 52288 || md5 == "7e2c2f954ef6051373ba916f000168dc"))
                        {
                            lastErr = "jpod101: placeholder skipped";
                            continue;
                        }
                        return new Dictionary<string, object>
                        {
                            { "ok", true },
                            { "source", c.Item1 },
                            { "mimeType", "audio/mpeg" },
                            { "byteLength", bytes.Length },
                            { "md5", md5 },
                            { "data", Convert.ToBase64String(bytes) }
                        };
                    }
                }
                catch (Exception ex) { lastErr = c.Item1 + ": " + ex.Message; }
            }
            return new Dictionary<string, object> { { "ok", false }, { "error", lastErr } };
        }

        private void RaiseStatusChanged()
        {
            var handler = StatusChanged;
            if (handler != null) handler();
        }

        private void CancelSwitchUnlocked()
        {
            if (_switchTimer != null)
            {
                try { _switchTimer.Dispose(); } catch { }
                _switchTimer = null;
            }
            _switchGen++;
            _switching = false;
        }

        private static string NormalizeAppMode(Dictionary<string, object> body, Dictionary<string, object> raw)
        {
            object modeObj = null;
            if (!body.TryGetValue("appMode", out modeObj) || modeObj == null)
                raw.TryGetValue("appMode", out modeObj);
            string s = modeObj as string;
            if (!string.IsNullOrWhiteSpace(s) && s.Trim().Equals("tracker", StringComparison.OrdinalIgnoreCase))
                return "tracker";
            return "reader";
        }

        private static string ClientIdForMode(string appMode)
        {
            return appMode == "tracker" ? Constants.TrackerClientId : Constants.ReaderClientId;
        }

        private static int NormalizeActivityType(object raw)
        {
            if (raw == null || raw is bool) return 0;
            int v;
            try { v = Convert.ToInt32(raw); } catch { return 0; }
            return (v == 0 || v == 2 || v == 3 || v == 5) ? v : 0;
        }

        private static bool IsModeLogoUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return false;
            return url == Constants.TrackerLogoUrl || url == Constants.ReaderLogoUrl || url == Constants.LegacyLogoUrl;
        }

        public PresenceSnapshot GetSnapshot()
        {
            lock (_lock)
            {
                if (_current == null) return null;
                return new PresenceSnapshot
                {
                    Active = _current.Active,
                    SessionId = _current.SessionId,
                    AppMode = _current.AppMode,
                    ActivityType = _current.ActivityType,
                    TargetClientId = _current.TargetClientId,
                    Title = _current.Title,
                    Details = _current.Details,
                    State = _current.State,
                    CoverUrl = _current.CoverUrl,
                    LargeText = _current.LargeText,
                    SmallImage = _current.SmallImage,
                    SmallText = _current.SmallText,
                    Paused = _current.Paused,
                    StartTimestampSec = _current.StartTimestampSec,
                    UpdatedAtUnix = _current.UpdatedAtUnix
                };
            }
        }

        private static string Clamp(object raw, string fallback, int maxLen = 128)
        {
            string s = raw as string;
            if (string.IsNullOrWhiteSpace(s)) return fallback;
            s = s.Trim();
            return s.Length > maxLen ? s.Substring(0, maxLen - 1) + "…" : s;
        }

        private static string SanitizeCover(object raw)
        {
            string s = raw as string;
            if (string.IsNullOrWhiteSpace(s)) return null;
            s = s.Trim();
            if (s.Length > 256 || s.IndexOf(' ') >= 0) return null;
            if (!s.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return null;
            Uri uri;
            if (!Uri.TryCreate(s, UriKind.Absolute, out uri)) return null;
            if (!string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase)) return null;
            string host = (uri.Host ?? "").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(host) || host == "localhost" || host == "127.0.0.1" || host == "0.0.0.0" || host == "::1" || host.EndsWith(".local"))
                return null;
            return s;
        }

        private static long? NormalizeUnixSeconds(object raw)
        {
            if (raw == null) return null;
            double v;
            try { v = Convert.ToDouble(raw); } catch { return null; }
            if (double.IsNaN(v) || double.IsInfinity(v) || v <= 0) return null;
            if (v > 1e12) return (long)(v / 1000.0);
            return (long)v;
        }

        private static long UnixNow()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
        }

        private static bool IsAllowedOrigin(string origin)
        {
            if (string.IsNullOrEmpty(origin)) return true;
            string norm = origin.Trim().ToLowerInvariant();
            if (norm == "https://philiatracker.my.id" || norm == "https://www.philiatracker.my.id")
                return true;
            Uri uri;
            if (!Uri.TryCreate(norm, UriKind.Absolute, out uri)) return false;
            if (uri.Scheme != "http" && uri.Scheme != "https") return false;
            return uri.Host == "localhost" || uri.Host == "127.0.0.1";
        }

        private Dictionary<string, object> BuildDiscordActivity(PresenceSnapshot snap)
        {
            string brand = snap.AppMode == "tracker" ? "Philia Tracker" : "Philia Reader";
            string logoUrl = Constants.LogoUrlForMode(snap.AppMode);
            string largeText = !string.IsNullOrEmpty(snap.LargeText) ? snap.LargeText : (!string.IsNullOrEmpty(snap.CoverUrl) ? snap.Details : brand);
            string smallUrl = (!string.IsNullOrEmpty(snap.SmallImage) && snap.SmallImage != Constants.LegacyLogoUrl) ? snap.SmallImage : logoUrl;
            string smallText = !string.IsNullOrEmpty(snap.SmallText) ? snap.SmallText : brand;
            var assets = new Dictionary<string, object>
            {
                { "large_image", snap.CoverUrl ?? logoUrl },
                { "large_text", largeText }
            };
            if (!string.IsNullOrEmpty(snap.CoverUrl) || snap.ActivityType == 3)
            {
                assets["small_image"] = smallUrl;
                assets["small_text"] = smallText;
            }
            var act = new Dictionary<string, object>
            {
                { "type", snap.ActivityType },
                { "details", snap.Details },
                { "state", snap.State },
                { "assets", assets }
            };
            if (!snap.Paused && snap.StartTimestampSec.HasValue)
            {
                act["timestamps"] = new Dictionary<string, object>
                {
                    { "start", snap.StartTimestampSec.Value }
                };
            }
            return act;
        }

        private Dictionary<string, object> BuildHealthPayload(bool forceProbe)
        {
            _ipc.EnsureConnected(forceProbe);
            PresenceSnapshot snap = GetSnapshot();
            bool switching;
            lock (_lock) { switching = _switching; }
            string fallbackLogo = snap != null ? Constants.LogoUrlForMode(snap.AppMode) : null;
            int? heartbeatAgeSec = null;
            lock (_lock)
            {
                if (_lastHeartbeatUtc != DateTime.MinValue)
                    heartbeatAgeSec = (int)Math.Max(0, (DateTime.UtcNow - _lastHeartbeatUtc).TotalSeconds);
            }
            var presenceDict = new Dictionary<string, object>
            {
                { "active", snap != null && snap.Active },
                { "sessionId", snap != null ? (object)snap.SessionId : null },
                { "appMode", snap != null ? (object)snap.AppMode : null },
                { "activityType", snap != null ? (object)snap.ActivityType : 0 },
                { "targetClientId", snap != null ? (object)snap.TargetClientId : null },
                { "switching", switching },
                { "title", snap != null ? (object)snap.Title : null },
                { "details", snap != null ? (object)snap.Details : null },
                { "state", snap != null ? (object)snap.State : null },
                { "paused", snap != null && snap.Paused },
                { "coverUrl", snap != null ? (object)snap.CoverUrl : null },
                { "largeImage", snap != null ? (object)(snap.CoverUrl ?? fallbackLogo) : null },
                { "largeText", snap != null ? (object)snap.LargeText : null },
                { "smallImage", snap != null ? (object)(!string.IsNullOrEmpty(snap.CoverUrl) ? (snap.SmallImage ?? fallbackLogo) : fallbackLogo) : null },
                { "smallText", snap != null ? (object)snap.SmallText : null },
                { "updatedAtUnix", snap != null ? (object)snap.UpdatedAtUnix : null },
                { "staleTtlSeconds", Constants.StaleActivitySeconds },
                { "heartbeatAgeSeconds", heartbeatAgeSec.HasValue ? (object)heartbeatAgeSec.Value : null }
            };
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "app", Constants.AppId },
                { "protocol", Constants.ProtocolVersion },
                { "version", Constants.Version },
                { "kind", "windows-tray" },
                { "port", Port },
                { "discord", _ipc.GetStatus() },
                { "presence", presenceDict }
            };
        }

        private void ApplyUpdate(Dictionary<string, object> body)
        {
            object enabledObj;
            if (body.TryGetValue("enabled", out enabledObj) && enabledObj is bool && !((bool)enabledObj))
            {
                ClearPresence(null);
                return;
            }
            Dictionary<string, object> raw = body;
            object actObj;
            if (body.TryGetValue("activity", out actObj) && actObj is Dictionary<string, object>)
                raw = (Dictionary<string, object>)actObj;

            object pausedObj;
            bool paused = false;
            if (raw.TryGetValue("paused", out pausedObj) && pausedObj is bool) paused = (bool)pausedObj;
            else if (raw.TryGetValue("trackerPaused", out pausedObj) && pausedObj is bool) paused = (bool)pausedObj;

            object startObj = null;
            if (!raw.TryGetValue("startTimestamp", out startObj))
                raw.TryGetValue("timerStartedAtUnix", out startObj);

            object titleObj = null;
            if (!raw.TryGetValue("title", out titleObj) && !raw.TryGetValue("bookTitle", out titleObj))
                raw.TryGetValue("details", out titleObj);

            object detailsObj = null;
            if (!raw.TryGetValue("details", out detailsObj))
                detailsObj = titleObj;

            object stateObj = null;
            raw.TryGetValue("state", out stateObj);

            object coverObj = null;
            raw.TryGetValue("coverUrl", out coverObj);
            string resolvedCover = SanitizeCover(coverObj);
            if (string.IsNullOrEmpty(resolvedCover))
            {
                object liObj = null;
                if (!raw.TryGetValue("largeImage", out liObj)) raw.TryGetValue("largeImageKey", out liObj);
                string cand = SanitizeCover(liObj);
                if (!string.IsNullOrEmpty(cand) && !IsModeLogoUrl(cand))
                    resolvedCover = cand;
            }

            object actTypeObj = null;
            if (!raw.TryGetValue("activityType", out actTypeObj) && !raw.TryGetValue("type", out actTypeObj))
                if (!body.TryGetValue("activityType", out actTypeObj)) body.TryGetValue("type", out actTypeObj);

            object largeTextObj = null;
            if (!raw.TryGetValue("largeText", out largeTextObj)) raw.TryGetValue("largeImageText", out largeTextObj);

            object smallImgObj = null;
            if (!raw.TryGetValue("smallImage", out smallImgObj)) raw.TryGetValue("smallImageKey", out smallImgObj);
            string resolvedSmall = SanitizeCover(smallImgObj);

            object smallTextObj = null;
            if (!raw.TryGetValue("smallText", out smallTextObj)) raw.TryGetValue("smallImageText", out smallTextObj);

            object sessObj = null;
            body.TryGetValue("sessionId", out sessObj);

            string appMode = NormalizeAppMode(body, raw);
            string brand = appMode == "tracker" ? "Philia Tracker" : "Philia Reader";
            string targetClientId = ClientIdForMode(appMode);
            string clampedDetails = Clamp(detailsObj, brand);

            string stateStr = Clamp(stateObj, appMode == "tracker" ? "Tracking Immersion" : (paused ? "Paused" : "Reading"));
            bool effectivePaused = paused || stateStr.IndexOf("paused", StringComparison.OrdinalIgnoreCase) >= 0;
            var snap = new PresenceSnapshot
            {
                Active = true,
                SessionId = sessObj as string,
                AppMode = appMode,
                ActivityType = NormalizeActivityType(actTypeObj),
                TargetClientId = targetClientId,
                Title = Clamp(titleObj, brand),
                Details = clampedDetails,
                State = stateStr,
                CoverUrl = resolvedCover,
                LargeText = Clamp(largeTextObj, !string.IsNullOrEmpty(resolvedCover) ? clampedDetails : brand),
                SmallImage = (!string.IsNullOrEmpty(resolvedSmall) && resolvedSmall != Constants.LegacyLogoUrl) ? resolvedSmall : Constants.LogoUrlForMode(appMode),
                SmallText = Clamp(smallTextObj, brand),
                Paused = effectivePaused,
                StartTimestampSec = effectivePaused ? null : NormalizeUnixSeconds(startObj),
                UpdatedAtUnix = UnixNow()
            };

            bool shouldDebounce = false;
            int scheduledGen = 0;
            lock (_lock)
            {
                if (string.IsNullOrEmpty(snap.SessionId) && _current != null)
                    snap.SessionId = _current.SessionId;
                _current = snap;
                _lastHeartbeatUtc = DateTime.UtcNow;

                string activeCid = _ipc.ActiveClientId;
                if (_ipc.IsConnected && !string.IsNullOrEmpty(activeCid) && activeCid != targetClientId)
                {
                    CancelSwitchUnlocked();
                    scheduledGen = _switchGen;
                    _switching = true;
                    shouldDebounce = true;
                    int genCopy = scheduledGen;
                    _switchTimer = new System.Threading.Timer(_ => RunDebouncedSwitch(genCopy), null, Constants.ModeSwitchDebounceMs, Timeout.Infinite);
                }
                else
                {
                    CancelSwitchUnlocked();
                }
            }
            if (!shouldDebounce)
            {
                _ipc.SwitchAndSetActivity(targetClientId, BuildDiscordActivity(snap));
            }
            RaiseStatusChanged();
        }

        private void RunDebouncedSwitch(int gen)
        {
            PresenceSnapshot copy = null;
            lock (_lock)
            {
                if (gen != _switchGen) return;
                if (_switchTimer != null)
                {
                    try { _switchTimer.Dispose(); } catch { }
                    _switchTimer = null;
                }
                if (_current == null)
                {
                    _switching = false;
                    return;
                }
                copy = GetSnapshot();
            }
            try
            {
                if (copy != null)
                    _ipc.SwitchAndSetActivity(copy.TargetClientId, BuildDiscordActivity(copy));
            }
            finally
            {
                lock (_lock)
                {
                    if (gen == _switchGen) _switching = false;
                }
                RaiseStatusChanged();
            }
        }

        private void ResetTimer(Dictionary<string, object> body)
        {
            object tsObj = null;
            body.TryGetValue("updatedAtUnix", out tsObj);
            long nextStart = NormalizeUnixSeconds(tsObj) ?? UnixNow();
            PresenceSnapshot copy = null;
            bool switching = false;
            lock (_lock)
            {
                if (_current == null) return;
                _current.StartTimestampSec = nextStart;
                _current.UpdatedAtUnix = UnixNow();
                _lastHeartbeatUtc = DateTime.UtcNow;
                switching = _switching;
                copy = GetSnapshot();
            }
            if (copy != null && !switching)
                _ipc.SwitchAndSetActivity(copy.TargetClientId, BuildDiscordActivity(copy));
            RaiseStatusChanged();
        }

        public void ClearPresence(string sessionId)
        {
            lock (_lock)
            {
                if (!string.IsNullOrEmpty(sessionId) && _current != null &&
                    !string.IsNullOrEmpty(_current.SessionId) && _current.SessionId != sessionId)
                {
                    return;
                }
                CancelSwitchUnlocked();
                _current = null;
                _lastHeartbeatUtc = DateTime.MinValue;
            }
            _ipc.SetActivity(null);
            RaiseStatusChanged();
        }

        public void TickWatchdog()
        {
            bool stale = false;
            PresenceSnapshot reassertSnap = null;
            lock (_lock)
            {
                if (_current != null && _lastHeartbeatUtc != DateTime.MinValue &&
                    (DateTime.UtcNow - _lastHeartbeatUtc).TotalSeconds > Constants.StaleActivitySeconds)
                {
                    CancelSwitchUnlocked();
                    _current = null;
                    _lastHeartbeatUtc = DateTime.MinValue;
                    stale = true;
                }
                else if (_current != null && !_switching && !_ipc.IsConnected)
                {
                    reassertSnap = GetSnapshot();
                }
            }
            if (stale)
            {
                _ipc.SetActivity(null);
            }
            else if (reassertSnap != null)
            {
                _ipc.SwitchAndSetActivity(reassertSnap.TargetClientId, BuildDiscordActivity(reassertSnap));
            }
            else
            {
                _ipc.EnsureConnected(false);
            }
            RaiseStatusChanged();
        }

        private void AcceptLoop()
        {
            while (_running)
            {
                try
                {
                    var client = _listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        private void HandleClient(TcpClient client)
        {
            using (client)
            {
                client.ReceiveTimeout = 3000;
                client.SendTimeout = 3000;
                try
                {
                    using (var stream = client.GetStream())
                    {
                        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                        string requestLine = ReadAsciiLine(stream);
                        if (string.IsNullOrEmpty(requestLine)) return;
                        string[] parts = requestLine.Split(' ');
                        if (parts.Length < 2) return;
                        string method = parts[0].ToUpperInvariant();
                        string rawTarget = parts[1];

                        string line;
                        while (!string.IsNullOrEmpty(line = ReadAsciiLine(stream)))
                        {
                            int idx = line.IndexOf(':');
                            if (idx <= 0) continue;
                            headers[line.Substring(0, idx).Trim()] = line.Substring(idx + 1).Trim();
                        }

                        string origin = headers.ContainsKey("Origin") ? headers["Origin"] : "";
                        if (!string.IsNullOrEmpty(origin) && !IsAllowedOrigin(origin))
                        {
                            WriteJson(stream, 403, "Forbidden", origin, new Dictionary<string, object> { { "ok", false }, { "error", "Origin not allowed" } });
                            return;
                        }

                        if (method == "OPTIONS")
                        {
                            WriteNoContent(stream, origin);
                            return;
                        }

                        int contentLength = 0;
                        if (headers.ContainsKey("Content-Length"))
                            int.TryParse(headers["Content-Length"], out contentLength);
                        if (contentLength < 0 || contentLength > Constants.MaxBodyBytes)
                        {
                            WriteJson(stream, 413, "Payload Too Large", origin, new Dictionary<string, object> { { "ok", false }, { "error", "Payload too large" } });
                            return;
                        }

                        string bodyText = "";
                        if (contentLength > 0)
                        {
                            byte[] buf = new byte[contentLength];
                            int readTotal = 0;
                            while (readTotal < contentLength)
                            {
                                int n = stream.Read(buf, readTotal, contentLength - readTotal);
                                if (n <= 0) break;
                                readTotal += n;
                            }
                            bodyText = Encoding.UTF8.GetString(buf, 0, readTotal);
                        }

                        string path = rawTarget.Split('?')[0].TrimEnd('/');
                        if (string.IsNullOrEmpty(path)) path = "/";

                        if (method == "GET" && (path == "/v1/health" || path == "/health"))
                        {
                            WriteJson(stream, 200, "OK", origin, BuildHealthPayload(true));
                            return;
                        }

                        if (method == "GET" && (path == "/v1/audio" || path == "/audio"))
                        {
                            var audRes = FetchAudioPayload(rawTarget);
                            bool okAud = audRes.ContainsKey("ok") && audRes["ok"] is bool && (bool)audRes["ok"];
                            WriteJson(stream, okAud ? 200 : 404, okAud ? "OK" : "Not Found", origin, audRes);
                            return;
                        }

                        if (method == "DELETE" && path.StartsWith("/v1/presence/", StringComparison.Ordinal))
                        {
                            string sessionId = Uri.UnescapeDataString(path.Substring("/v1/presence/".Length)).Trim();
                            ClearPresence(string.IsNullOrEmpty(sessionId) ? null : sessionId);
                            WriteJson(stream, 200, "OK", origin, BuildHealthPayload(false));
                            return;
                        }

                        if (method == "POST")
                        {
                            Dictionary<string, object> body = new Dictionary<string, object>();
                            if (!string.IsNullOrWhiteSpace(bodyText))
                            {
                                try
                                {
                                    body = _json.Deserialize<Dictionary<string, object>>(bodyText) ?? new Dictionary<string, object>();
                                }
                                catch
                                {
                                    WriteJson(stream, 400, "Bad Request", origin, new Dictionary<string, object> { { "ok", false }, { "error", "Invalid JSON body" } });
                                    return;
                                }
                            }

                            if (path == "/v1/presence" || path == "/presence")
                            {
                                ApplyUpdate(body);
                                WriteJson(stream, 200, "OK", origin, BuildHealthPayload(false));
                                return;
                            }
                            if (path == "/v1/presence/reset-timer")
                            {
                                ResetTimer(body);
                                WriteJson(stream, 200, "OK", origin, BuildHealthPayload(false));
                                return;
                            }
                            if (path == "/v1/presence/clear" || path == "/clear")
                            {
                                object sessObj = null;
                                body.TryGetValue("sessionId", out sessObj);
                                ClearPresence(sessObj as string);
                                WriteJson(stream, 200, "OK", origin, BuildHealthPayload(false));
                                return;
                            }
                        }

                        WriteJson(stream, 404, "Not Found", origin, new Dictionary<string, object> { { "ok", false }, { "error", "Not found" } });
                    }
                }
                catch
                {
                    // ignore malformed/aborted client connections
                }
            }
        }

        private static string ReadAsciiLine(NetworkStream stream)
        {
            var sb = new StringBuilder();
            int b;
            while ((b = stream.ReadByte()) != -1)
            {
                if (b == '\n') break;
                if (b != '\r') sb.Append((char)b);
                if (sb.Length > 8192) break;
            }
            return b == -1 && sb.Length == 0 ? null : sb.ToString();
        }

        private static string BuildCorsHeaders(string origin)
        {
            string allowOrigin = !string.IsNullOrEmpty(origin) && IsAllowedOrigin(origin) ? origin : "*";
            return
                "Access-Control-Allow-Origin: " + allowOrigin + "\r\n" +
                "Vary: Origin, Access-Control-Request-Private-Network\r\n" +
                "Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\n" +
                "Access-Control-Allow-Headers: Content-Type, Authorization, X-Philia-Companion-Protocol\r\n" +
                "Access-Control-Allow-Private-Network: true\r\n" +
                "Access-Control-Max-Age: 600\r\n";
        }

        private static void WriteNoContent(NetworkStream stream, string origin)
        {
            string resp =
                "HTTP/1.1 204 No Content\r\n" +
                BuildCorsHeaders(origin) +
                "Content-Length: 0\r\n" +
                "Connection: close\r\n\r\n";
            byte[] bytes = Encoding.UTF8.GetBytes(resp);
            stream.Write(bytes, 0, bytes.Length);
        }

        private void WriteJson(NetworkStream stream, int code, string reason, string origin, object payload)
        {
            byte[] body = Encoding.UTF8.GetBytes(_json.Serialize(payload));
            string headers =
                "HTTP/1.1 " + code + " " + reason + "\r\n" +
                BuildCorsHeaders(origin) +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Connection: close\r\n\r\n";
            byte[] headerBytes = Encoding.UTF8.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            stream.Write(body, 0, body.Length);
        }

        public void Dispose()
        {
            _running = false;
            try { _listener.Stop(); } catch { }
            try { _ipc.SetActivity(null); } catch { }
        }
    }

    internal sealed class TrayAppContext : ApplicationContext
    {
        private readonly DiscordIpcClient _ipc;
        private readonly CompanionServer _server;
        private readonly NotifyIcon _trayIcon;
        private readonly ToolStripMenuItem _statusItem;
        private readonly ToolStripMenuItem _startupItem;
        private readonly System.Windows.Forms.Timer _watchdogTimer;
        private readonly SynchronizationContext _uiCtx;

        public TrayAppContext()
        {
            _uiCtx = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
            _ipc = new DiscordIpcClient(Constants.TrackerClientId);
            _server = new CompanionServer(_ipc);
            if (!_server.Start())
            {
                MessageBox.Show(
                    "Tidak dapat membuka port lokal 8766-8770. Tutup companion lain lalu coba lagi.",
                    "Philia Reader Companion",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
                Environment.Exit(1);
                return;
            }

            _statusItem = new ToolStripMenuItem("Status: Menunggu Reader / Discord") { Enabled = false };
            _startupItem = new ToolStripMenuItem("Start at login") { Checked = IsStartupEnabled() };
            _startupItem.Click += (_, __) => ToggleStartup();

            var openItem = new ToolStripMenuItem("Buka Philia Tracker");
            openItem.Click += (_, __) =>
            {
                try { Process.Start(Constants.PhiliaUrl); } catch { }
            };

            var exitItem = new ToolStripMenuItem("Keluar (Exit)");
            exitItem.Click += (_, __) => ExitThread();

            var menu = new ContextMenuStrip();
            menu.Items.Add(_statusItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(_startupItem);
            menu.Items.Add(openItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);

            Icon icon = SystemIcons.Application;
            try
            {
                Icon extracted = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (extracted != null) icon = extracted;
            }
            catch { }

            _trayIcon = new NotifyIcon
            {
                Icon = icon,
                Text = "Philia Reader Companion (:" + _server.Port + ")",
                ContextMenuStrip = menu,
                Visible = true
            };
            _trayIcon.DoubleClick += (_, __) =>
            {
                try { Process.Start(Constants.PhiliaUrl); } catch { }
            };

            _server.StatusChanged += () => _uiCtx.Post(_ => RefreshStatus(), null);
            _watchdogTimer = new System.Windows.Forms.Timer { Interval = 10000 };
            _watchdogTimer.Tick += (sender, args) => ThreadPool.QueueUserWorkItem(state => _server.TickWatchdog());
            _watchdogTimer.Start();

            ThreadPool.QueueUserWorkItem(_ =>
            {
                _ipc.EnsureConnected(true);
                _uiCtx.Post(__ => RefreshStatus(), null);
            });
        }

        private void RefreshStatus()
        {
            PresenceSnapshot snap = _server.GetSnapshot();
            string dState = _ipc.CurrentState;
            string line;
            if (snap != null && snap.Active)
            {
                string title = snap.Title ?? "Philia Reader";
                if (title.Length > 42) title = title.Substring(0, 41) + "…";
                line = dState == "ready"
                    ? "Status: Sharing \"" + title + "\""
                    : "Status: Reader aktif · Discord tertutup";
            }
            else if (dState == "ready")
            {
                line = "Status: Menunggu Reader (Discord siap)";
            }
            else
            {
                line = "Status: Menunggu Reader / Discord";
            }
            _statusItem.Text = line;
            string tip = line.Length > 63 ? line.Substring(0, 62) + "…" : line;
            try { _trayIcon.Text = tip; } catch { }
        }

        private static bool IsStartupEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(Constants.RunRegistryPath, false))
                {
                    if (key == null) return false;
                    string val = key.GetValue(Constants.RunRegistryName) as string;
                    return !string.IsNullOrEmpty(val);
                }
            }
            catch { return false; }
        }

        private void ToggleStartup()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(Constants.RunRegistryPath, true))
                {
                    if (key == null) return;
                    if (IsStartupEnabled())
                    {
                        key.DeleteValue(Constants.RunRegistryName, false);
                        _startupItem.Checked = false;
                    }
                    else
                    {
                        key.SetValue(Constants.RunRegistryName, "\"" + Application.ExecutablePath + "\"");
                        _startupItem.Checked = true;
                    }
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Gagal mengubah Start at login: " + ex.Message, "Philia Reader Companion");
            }
        }

        protected override void ExitThreadCore()
        {
            _watchdogTimer.Stop();
            _watchdogTimer.Dispose();
            _trayIcon.Visible = false;
            _trayIcon.Dispose();
            _server.Dispose();
            _ipc.Dispose();
            base.ExitThreadCore();
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            bool createdNew;
            using (new Mutex(true, @"Local\PhiliaDiscordCompanion_Mutex", out createdNew))
            {
                if (!createdNew) return;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new TrayAppContext());
            }
        }
    }
}
