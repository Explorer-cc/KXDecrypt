// KXDecrypt：把受 Foxit ConnectedPDF DRM 保护的 PDF 导出为普通 PDF。
// 自包含：调用同目录 KXReader（已打补丁）+ bin/qpdf，不需要 Python / Node / 安装。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class Program
{
    public const string Ver = "v1.0";
    const int Port = 9333;
    const int Chunk = 2 << 20;
    static readonly string PICK = "(async()=>{const fs=document.querySelectorAll(\"iframe\");let best=null,bp=0;for(let i=0;i<fs.length;i++){const w=fs[i].contentWindow;if(!w||!w.pdfui)continue;let x=null;try{x=await w.pdfui.getCurrentPDFDoc()}catch(e){}if(!x)continue;let n=0;try{n=x.getPageCount()}catch(e){}if(n>bp){bp=n;best=w.pdfui}}return best})()";
    static readonly string W = "(await " + PICK + ")";
    static readonly string READY = "(async()=>{const U=await " + PICK + ";const d=U?await U.getCurrentPDFDoc():null;if(!d)return \"0|0\";let n=0,sec=0;try{n=d.getPageCount()}catch(e){}try{sec=await d.getSecurityType()}catch(e){}return n+\"|\"+sec})()";
    static string Root = AppDomain.CurrentDomain.BaseDirectory;
    static Process App;
    static bool kill;
    static bool owned;
    static ClientWebSocket Ws;
    static int Id;
    static JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    public static Action<string> Log = delegate { };
    public static Action<int> Pct = delegate { };
    public static volatile bool Cancel;

    [STAThread]
    static int Main(string[] args)
    {
        try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
        var inputs = new List<string>(); string outArg = null; bool force = false; bool ui = args.Length == 0;
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            if (a == "-o" && i + 1 < args.Length) outArg = args[++i];
            else if (a == "--force") force = true;
            else if (a == "--kill") kill = true;
            else if (a == "--ui") ui = true;
            else if (a == "-h" || a == "--help") { Usage(); return 0; }
            else if (a.StartsWith("-")) { Console.Error.WriteLine("未知参数: " + a); return 2; }
            else inputs.Add(a);
        }
        if (ui)
        {
            Application.EnableVisualStyles();
            Application.OleRequired();
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate (object s2, ThreadExceptionEventArgs e2) { MainForm.ReportError(e2.Exception); };
            Application.Run(new MainForm(inputs.ToArray()));
            return 0;
        }
        if (inputs.Count == 0) { Usage(); return 2; }
        if (outArg != null && inputs.Count > 1) { Console.Error.WriteLine("-o 只能配单个输入"); return 2; }
        Log = delegate (string m) { Console.Write("\r" + new string(' ', 30) + "\r"); Console.WriteLine(m); };
        Pct = delegate (int v) { Console.Write("\r  导出 " + v + "%   "); };

        try
        {
            CheckTool(Path.Combine(Root, "KXReader", "KXReader.exe"));
            CheckTool(Path.Combine(Root, "bin", "qpdf", "qpdf.exe"));

            int bad = 0;
            foreach (var p in inputs)
            {
                string src = Path.GetFullPath(p);
                string dst = outArg != null ? Path.GetFullPath(outArg) : DefaultOut(src);
                if (!File.Exists(src)) { Console.Error.WriteLine("失败 " + p + ": 文件不存在"); bad++; continue; }
                if (string.Equals(src, dst, StringComparison.OrdinalIgnoreCase)) { Console.Error.WriteLine("输出不能等于输入: " + src); bad++; continue; }
                if (File.Exists(dst) && !force) { Console.WriteLine("跳过(已存在) " + Path.GetFileName(dst)); continue; }
                try { ProcessOne(src, dst); Console.WriteLine("完成 " + Path.GetFileName(dst)); }
                catch (Exception e) { Console.Error.WriteLine("失败 " + Path.GetFileName(src) + ": " + e); bad++; }
                finally { Cleanup(); }
            }
            return bad == 0 ? 0 : 1;
        }
        catch (Exception e) { Console.Error.WriteLine("错误: " + e.Message); Cleanup(); return 1; }
    }

    static void ThrowIfCancelled() { if (Cancel) throw new OperationCanceledException(); }

    static void Usage()
    {
        Console.WriteLine("KXDecrypt " + Ver + "                打开界面");
        Console.WriteLine("KXDecrypt <输入.pdf> [...]    命令行转换");
        Console.WriteLine("  默认输出 <原名>_decrypted.pdf；-o 指定；--force 覆盖；--kill 先强制关掉所有 KXReader（默认仅在冲突时关）");
    }

    public static string DefaultOut(string src) { return Path.Combine(Path.GetDirectoryName(src), Path.GetFileNameWithoutExtension(src) + "_decrypted.pdf"); }

    static void CheckTool(string f) { if (!File.Exists(f)) throw new Exception("缺少组件: " + f); }

    // ── 主流程 ────────────────────────────────────────────────────────────────
    public static void ProcessOne(string src, string dst)
    {
        src = Path.GetFullPath(src); dst = Path.GetFullPath(dst);
        string part = dst + ".part", tmp = dst + ".tmp";
        try
        {
            ThrowIfCancelled();
            Pct(1);
            Log("打开 " + Path.GetFileName(src));
            EnsureInstance(src);
            Pct(5);
            Log("导出内容");
            int pages = Dump(src, part);
            ThrowIfCancelled();
            Pct(90);
            Log("压缩");
            Compress(part, tmp);
            Pct(97);
            Log("校验");
            Verify(src, tmp, pages);
            Pct(100);
            if (File.Exists(dst)) File.Delete(dst);
            File.Move(tmp, dst);
        }
        finally
        {
            TryDelete(part); TryDelete(tmp);
        }
    }

    static void EnsureInstance(string src)
    {
        if (TryReuse() && !kill) { owned = false; return; }
        if (kill) { CloseWs(); KillAllAndWait(); }
        if (PortOpen()) KillPort();

        bool noted = false;
        for (int attempt = 0; attempt < 4; attempt++)
        {
            var psi = new ProcessStartInfo(Path.Combine(Root, "KXReader", "KXReader.exe"))
            {
                WorkingDirectory = Path.Combine(Root, "KXReader"),
                UseShellExecute = false,
            };
            psi.Arguments = Join("--remote-debugging-port=" + Port, "--remote-allow-origins=*", "--disable-gpu", "--kx-hidden", "--window-position=-32000,-32000", src);
            App = Process.Start(psi);
            owned = true;

            if (WaitReady(85)) return;

            bool quickExit;
            try { quickExit = App.HasExited; } catch { quickExit = true; }
            CloseWs();
            try { if (!App.HasExited) App.Kill(); } catch { }
            try { App.WaitForExit(5000); } catch { }

            if (quickExit && !noted)
            {
                Log(kill ? "关闭已在运行的 KXReader（--kill）" : "检测到 KXReader 在运行，先关闭");
                noted = true;
            }
            KillAllAndWait();
        }
        if (!NetOk()) throw new Exception("无法连接授权服务 cws-wkreader.sciencereading.cn，请检查网络后重试");
        throw new Exception("KXReader 无法启动，端口或单实例锁被占用");
    }

    // CDRM 已生效且文档稳定（避开 reopen 前后的空档）
    static bool Stable()
    {
        string q = "(async()=>{const U=" + W + ";try{const d=U?await U.getCurrentPDFDoc():null;return d?String(await d.getSecurityType()):'0'}catch(e){return '0'}})()";
        try { if (Eval(q, 20000) != "4") return false; } catch { return false; }
        Thread.Sleep(900);
        try { return Eval(q, 20000) == "4"; } catch { return false; }
    }

    // 现成调试实例且文档已就绪：借用，结束后不关闭
    static bool TryReuse()
    {
        string page;
        try { page = FindPage(); } catch { return false; }
        if (page == null) return false;
        try
        {
            Connect(page);
            var r = Eval(READY, 20000) ?? "";
            int sp = r.IndexOf('|'), p3;
            if (sp > 0 && int.TryParse(r.Substring(0, sp), out p3) && p3 > 1) return true;
        }
        catch { }
        CloseWs();
        return false;
    }

    static bool NetOk()
    {
        try { using (var c = new TcpClient()) { c.ConnectAsync("cws-wkreader.sciencereading.cn", 443).Wait(5000); return c.Connected; } }
        catch { return false; }
    }

    static bool PortOpen()
    {
        try { using (var c = new TcpClient()) { c.ConnectAsync("127.0.0.1", Port).Wait(400); return c.Connected; } }
        catch { return false; }
    }

    static void KillPid(int pid)
    {
        try { using (var p = Process.GetProcessById(pid)) p.Kill(); } catch { }
    }

    static void KillAll()
    {
        string o, e;
        try { Run(Sys32("taskkill.exe"), new[] { "/F", "/IM", "KXReader.exe" }, 15000, out o, out e); } catch { }
    }

    static string Sys32(string name) { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), name); }

    static void KillAllAndWait()
    {
        KillAll();
        var w = Stopwatch.StartNew();
        while (w.Elapsed.TotalSeconds < 15 && (PortOpen() || ExistsReader())) Thread.Sleep(300);
    }

    static bool ExistsReader()
    {
        string o, e;
        Run(Environment.GetEnvironmentVariable("ComSpec") ?? Sys32("cmd.exe"), new[] { "/c", "\"" + Sys32("tasklist.exe") + "\" | findstr /i KXReader.exe" }, 10000, out o, out e);
        return o.Trim().Length > 0;
    }

    static int Dump(string src, string part)
    {
        string head = "";
        for (int i = 0; i < 25; i++)
        {
            head = EvalR("(async()=>{const W=" + W + ";if(!W)return '';const x=await W.getCurrentPDFDoc();if(!x)return '';const a=[];await x.getStream(e=>a.push(e.arrayBuffer),{p:994});if(!a.length)return '';const h=JSON.parse(new TextDecoder().decode(a[0]));window.__kxb=new Blob(a.slice(1));h.pc=x.getPageCount();return JSON.stringify(h)})()", 0) ?? "";
            if (head.Length > 2) break;
            Thread.Sleep(900);
        }
        var st = Json.DeserializeObject(head) as Dictionary<string, object>;
        if (st == null) throw new Exception(NetOk() ? "导出头部为空" : "无法连接授权服务 cws-wkreader.sciencereading.cn，请检查网络后重试");
        long len = System.Convert.ToInt64(st["len"]);
        int pages = System.Convert.ToInt32(st["pc"]);
        if (len < 1024) throw new Exception("导出数据为空");

        FileStream f;
        try { f = File.Create(part); }
        catch (IOException) { throw new Exception("输出文件被占用: " + Path.GetFileName(part)); }
        using (f)
        {
            for (long off = 0; off < len; off += Chunk)
            {
                if (Cancel) throw new OperationCanceledException();
                long end = Math.Min(off + Chunk, len);
                string expr = "(async()=>{const b=new Uint8Array(await window.__kxb.slice(" + off + "," + end + ").arrayBuffer());let s=\"\";for(let j=0;j<b.length;j+=32768)s+=String.fromCharCode.apply(null,b.subarray(j,j+32768));return btoa(s)})()";
                byte[] buf = System.Convert.FromBase64String(EvalR(expr, 0));
                f.Write(buf, 0, buf.Length);
                Pct(5 + (int)((off + buf.Length) * 85 / len));
            }
            if (f.Length != len) throw new Exception("数据长度不符");
        }
        Pct(90);        Pct(90);
        return pages;
    }

    static void Compress(string part, string tmp)
    {
        long total = 1;
        try { total = Math.Max(1, new FileInfo(part).Length); } catch { }
        var stop = new bool[1];
        var watcher = new Thread(delegate ()
        {
            while (!stop[0])
            {
                try
                {
                    long n = new FileInfo(tmp).Length;
                    Pct(Math.Min(97, 90 + (int)(7 * Math.Min(1.0, (double)n / total))));
                }
                catch { }
                Thread.Sleep(300);
            }
        });
        watcher.IsBackground = true; watcher.Start();
        string err;
        try
        {
            if (RunQpdf(new[] { "--recompress-flate", "--compression-level=6", "--object-streams=generate", "--compress-streams=y", part, tmp }, 1800000, out err) != 0)
                throw new Exception("qpdf 压缩失败: " + Clip(err));
        }
        finally { stop[0] = true; watcher.Join(1000); }
    }

    static void Verify(string src, string f, int pages)
    {
        string outp, err;
        if (RunQpdf(new[] { "--check", f }, 600000, out err, out outp) != 0 || !outp.Contains("No syntax or stream encoding errors"))
            throw new Exception("qpdf 校验失败: " + Clip(err + outp));
        if (RunQpdfText(new[] { "--show-npages", f }).Trim() != pages.ToString()) throw new Exception("页数不符");
        if (!RunQpdfText(new[] { "--show-encryption", f }).Contains("File is not encrypted")) throw new Exception("输出仍加密");
        string txt = pdftotext(f, Math.Min(5, pages));
        if (txt != null && txt.Trim().Length < 20) throw new Exception("抽取文本过少，可能损坏");
    }

    static void KillPort()
    {
        string o, e;
        Run(Environment.GetEnvironmentVariable("ComSpec") ?? Sys32("cmd.exe"), new[] { "/c", "\"" + Sys32("netstat.exe") + "\" -ano | findstr :" + Port }, 10000, out o, out e);
        foreach (var line in o.Split('\n'))
        {
            var f = line.Split(' ');
            int pid;
            if (line.Contains("LISTENING") && int.TryParse(f[f.Length - 1].Trim(), out pid)) KillPid(pid);
        }
        for (int i = 0; i < 25 && PortOpen(); i++) Thread.Sleep(300);
    }

    static bool WaitReady(int seconds)
    {
        var clock = Stopwatch.StartNew();
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            if (App.HasExited) return false;
            string page;
            try { page = FindPage(); } catch { page = null; }
            if (page == null) { Thread.Sleep(700); continue; }
            try { Connect(page); } catch { Thread.Sleep(700); continue; }
            int pc;
            try
            {
                var r = Eval(READY, 30000) ?? "";
                int sp = r.IndexOf('|'), p2;
                pc = sp > 0 && int.TryParse(r.Substring(0, sp), out p2) ? p2 : 0;
            }
            catch { pc = 0; }
            if (pc > 1 && Stable()) return true;
            CloseWs();
            Thread.Sleep(400);
        }
        return PortOpen();
    }

    // ── CDP ───────────────────────────────────────────────────────────────────
    static string FindPage()
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Port + "/json/list");
            req.Timeout = 3000;
            using (var r = req.GetResponse())
            using (var rd = new StreamReader(r.GetResponseStream()))
            {
                foreach (Dictionary<string, object> t in (object[])Json.DeserializeObject(rd.ReadToEnd()))
                    if (t.ContainsKey("type") && (string)t["type"] == "page") return (string)t["webSocketDebuggerUrl"];
            }
        }
        catch { }
        return null;
    }

    static void Connect(string url)
    {
        Ws = new ClientWebSocket();
        using (var cts = new CancellationTokenSource(10000)) Ws.ConnectAsync(new Uri(url), cts.Token).Wait();
        Call("Runtime.enable", null, 10000);
    }

    static void CloseWs()
    {
        try { if (Ws != null) { Ws.Dispose(); } } catch { }
        Ws = null;
    }

    static Dictionary<string, object> Call(string method, Dictionary<string, object> ps, int timeoutMs)
    {
        int id = ++Id;
        var body = new Dictionary<string, object> { { "id", id }, { "method", method } };
        if (ps != null) body["params"] = ps;
        byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(body));
        using (var cts = timeoutMs > 0 ? new CancellationTokenSource(timeoutMs) : new CancellationTokenSource())
        {
            if (Ws == null) throw new Exception("调试连接已关闭");
            Ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, cts.Token).Wait();
            var buf = new byte[1 << 20];
            while (true)
            {
                var ms = new MemoryStream();
                while (true)
                {
                    var rc = Ws.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token);
                    rc.Wait();
                    var r = rc.Result;
                    if (r.MessageType == WebSocketMessageType.Close) throw new Exception("调试连接被关闭");
                    ms.Write(buf, 0, r.Count);
                    if (r.EndOfMessage) break;
                }
                var raw = Encoding.UTF8.GetString(ms.ToArray());
                object pj;
                try { pj = Json.DeserializeObject(raw); } catch (Exception ex) { throw new Exception("调试消息解析失败(" + raw.Length + "B): " + Clip(raw, 160) + " :: " + ex.Message); }
                var msg = pj as Dictionary<string, object>;
                if (msg == null) throw new Exception("调试消息非对象(" + (pj == null ? "null" : pj.GetType().Name) + "," + raw.Length + "B): " + Clip(raw, 160));
                if (msg.ContainsKey("id") && System.Convert.ToInt32(msg["id"]) == id) return msg;
                // 否则是事件包，继续等本次请求的响应
            }
        }
    }

    // 断线重连后重试（界面在加载中时目标页可能导航，会掐断已有连接）
    static string EvalR(string expr, int timeoutMs)
    {
        for (int i = 0; ; i++)
        {
            try { return Eval(expr, timeoutMs); }
            catch (Exception)
            {
                if (i >= 2) throw;
                CloseWs();
                Thread.Sleep(1200);
                var page = FindPage();
                if (page == null) throw;
                Connect(page);
            }
        }
    }

    static string Eval(string expr, int timeoutMs)
    {
        var r = Call("Runtime.evaluate", new Dictionary<string, object> {
            { "expression", expr }, { "returnByValue", true }, { "awaitPromise", true } }, timeoutMs);
        if (r.ContainsKey("exceptionDetails")) throw new Exception("脚本异常: " + Clip(Json.Serialize(r["exceptionDetails"]), 200));
        var res = (Dictionary<string, object>)r["result"];
        if (res.ContainsKey("exceptionDetails")) throw new Exception("脚本异常: " + Clip(Json.Serialize(res["exceptionDetails"]), 200));
        var rr = (Dictionary<string, object>)res["result"];
        return rr.ContainsKey("value") ? System.Convert.ToString(rr["value"]) : null;
    }

    // ── 外部进程 ──────────────────────────────────────────────────────────────
    static string Qpdf { get { return Path.Combine(Root, "bin", "qpdf", "qpdf.exe"); } }

    static int RunQpdf(string[] a, int timeout, out string err) { string o; return RunQpdf(a, timeout, out err, out o); }

    static int RunQpdf(string[] a, int timeout, out string err, out string stdout)
    {
        var l = new List<string> { Qpdf };
        l.AddRange(a);
        return Run(null, l.ToArray(), timeout, out stdout, out err);
    }

    static string RunQpdfText(string[] a)
    {
        string o, e;
        if (RunQpdf(a, 120000, out e, out o) != 0) throw new Exception("qpdf 失败: " + Clip(e + o));
        return o;
    }

    static string pdftotext(string f, int last)
    {
        string exe = Path.Combine(Root, "bin", "poppler", "pdftotext.exe");
        if (!File.Exists(exe)) return null;
        string o, e;
        if (Run(exe, new[] { "-f", "1", "-l", last.ToString(), f, "-" }, 120000, out o, out e) != 0) return null;
        return o;
    }

    static int Run(string exe, string[] a, int timeout, out string stdout, out string stderr)
    {
        string file = exe ?? a[0];
        if (file == "cmd") file = Environment.GetEnvironmentVariable("ComSpec") ?? "C:\\Windows\\System32\\cmd.exe";
        var psi = new ProcessStartInfo(file) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true, Arguments = Join(exe == null ? Slice(a, 1) : a), WorkingDirectory = Root };
        using (var p = Process.Start(psi))
        {
            var so = p.StandardOutput.ReadToEndAsync(); var se = p.StandardError.ReadToEndAsync();
            if (!p.WaitForExit(Math.Max(1, timeout))) { try { p.Kill(); } catch { } throw new Exception("子进程超时: " + Path.GetFileName(psi.FileName)); }
            stdout = so.Result; stderr = se.Result;
            return p.ExitCode;
        }
    }

    public static void Cleanup()
    {
        CloseWs();
        try { if (owned && App != null && !App.HasExited) App.Kill(); } catch { }
        App = null;
    }

    static string[] Slice(string[] a, int from)
    {
        var r = new string[a.Length - from];
        Array.Copy(a, from, r, 0, r.Length);
        return r;
    }

    static string Join(params string[] a) { return Join((IEnumerable<string>)a); }

    static string Join(IEnumerable<string> a)
    {
        var sb = new StringBuilder();
        foreach (var x in a) { if (sb.Length > 0) sb.Append(' '); sb.Append('"').Append(x.Replace("\"", "\\\"")).Append('"'); }
        return sb.ToString();
    }

    static void TryDelete(string f) { try { if (File.Exists(f)) File.Delete(f); } catch { } }
    static string Clip(string s, int n = 400) { s = (s ?? "").Trim(); return s.Length <= n ? s : s.Substring(0, n); }
}
