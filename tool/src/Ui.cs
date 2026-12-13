// KXDecrypt 界面：队列、整体进度、日志。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

class MainForm : Form
{
    readonly ListView list = new ListView();
    readonly ProgressBar bar = new ProgressBar();
    readonly TextBox log = new TextBox();
    readonly TextBox outDir = new TextBox();
    readonly Label status = new Label(), lblPct = new Label();
    readonly CheckBox force = new CheckBox();
    readonly Button start = new Button(), stop = new Button(), add = new Button(), del = new Button(), clear = new Button();
    Thread worker;
    volatile bool running;
    int fileTotal = 1, fileIndex;

    public MainForm(string[] initial)
    {
        Text = "KXDecrypt " + Program.Ver + " — DRM PDF 导出";
        ClientSize = new Size(724, 536);
        MinimumSize = new Size(600, 420);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        Font = new Font("Microsoft YaHei UI", 9f);

        var tip = new Label { Text = "把 PDF 拖进窗口，或点“添加文件”。输出默认在源文件旁。", Left = 12, Top = 10, Width = 660, Height = 18 };
        add.Text = "添加文件"; add.Left = 12; add.Top = 34; add.Width = 84; add.Height = 26;
        del.Text = "移除选中"; del.Left = 102; del.Top = 34; del.Width = 84; del.Height = 26;
        clear.Text = "清空"; clear.Left = 192; clear.Top = 34; clear.Width = 60; clear.Height = 26;
        force.Text = "覆盖已有";
        force.Left = 262; force.Top = 38; force.Width = 84; force.Height = 20;
        var lblOut = new Label { Text = "输出到", Left = 352, Top = 38, Width = 44, Height = 18 };
        outDir.Left = 400; outDir.Top = 36; outDir.Width = 268; outDir.Height = 22;
        var browse = new Button { Text = "…", Left = 674, Top = 35, Width = 38, Height = 24 };

        list.Left = 12; list.Top = 68; list.Width = 700; list.Height = 220;
        list.View = View.Details; list.FullRowSelect = true; list.MultiSelect = true;
        list.Columns.Add("文件", 580);
        list.Columns.Add("状态", 110);

        lblPct.Left = 12; lblPct.Top = 294; lblPct.Width = 64; lblPct.Height = 20;
        lblPct.Text = "0%"; lblPct.Font = new Font("Consolas", 10f, FontStyle.Bold); lblPct.TextAlign = ContentAlignment.MiddleLeft;
        bar.Left = 78; bar.Top = 296; bar.Width = 634; bar.Height = 16; bar.Maximum = 100; bar.Style = ProgressBarStyle.Continuous;
        status.Left = 12; status.Top = 316; status.Width = 500; status.Height = 18; status.Text = "就绪";
        var ver = new Label { Text = Program.Ver, Left = 676, Top = 316, Width = 36, Height = 18, ForeColor = Color.Gray, TextAlign = ContentAlignment.MiddleRight };

        log.Left = 12; log.Top = 338; log.Width = 700; log.Height = 156;
        log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Vertical;
        log.BackColor = Color.White;

        start.Text = "开始转换"; start.Left = 560; start.Top = 502; start.Width = 90; start.Height = 26; start.Enabled = false;
        stop.Text = "停止"; stop.Left = 654; stop.Top = 502; stop.Width = 58; stop.Height = 26; stop.Enabled = false;

        Controls.AddRange(new Control[] { tip, add, del, clear, force, lblOut, outDir, browse, list, lblPct, bar, status, ver, log, start, stop });

        add.Click += delegate { Pick(); };
        del.Click += delegate { foreach (ListViewItem it in new List<ListViewItem>(Items())) list.Items.Remove(it); Sync(); };
        clear.Click += delegate { list.Items.Clear(); Sync(); };
        browse.Click += delegate
        {
            using (var d = new FolderBrowserDialog())
                if (d.ShowDialog(this) == DialogResult.OK) outDir.Text = d.SelectedPath;
        };
        start.Click += delegate { Run(); };
        stop.Click += delegate { Program.Cancel = true; status.Text = "正在停止…"; };
        FormClosing += delegate { if (running) { Program.Cancel = true; if (worker != null) worker.Join(15000); } };
        Program.Log = Append;
        Program.Pct = delegate (int p)
        {
            if (!IsHandleCreated || IsDisposed) return;
            BeginInvoke(new Action(() => ShowPct(p)));
        };

        Add(initial);
        this.auto = initial != null && initial.Length > 0;
    }

    readonly bool auto;

    public static MainForm Current;

    public static void ReportError(Exception ex)
    {
        if (Current == null || Current.IsDisposed) return;
        Current.Append("内部错误: " + ex.Message);
    }

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        Current = this;
        try { AllowDrop = true; } catch (Exception ex) { Append("拖拽不可用: " + ex.Message); }
        DragEnter += (s2, e2) => e2.Effect = HasFiles(e2) ? DragDropEffects.Copy : DragDropEffects.None;
        DragDrop += (s2, e2) => Add(paths(e2));
        try { list.AllowDrop = true; } catch { }
        list.DragEnter += (s2, e2) => e2.Effect = HasFiles(e2) ? DragDropEffects.Copy : DragDropEffects.None;
        list.DragDrop += (s2, e2) => Add(paths(e2));
        if (auto) Run();
    }

    static bool HasFiles(DragEventArgs e) { return e.Data != null && e.Data.GetDataPresent(DataFormats.FileDrop); }

    static string[] paths(DragEventArgs e)
    {
        var raw = (string[])e.Data.GetData(DataFormats.FileDrop);
        var outp = new List<string>();
        foreach (var p in raw)
        {
            if (Directory.Exists(p)) foreach (var f in Directory.GetFiles(p, "*.pdf")) outp.Add(f);
            else if (p.ToLowerInvariant().EndsWith(".pdf")) outp.Add(p);
        }
        return outp.ToArray();
    }

    IEnumerable<ListViewItem> Items() { foreach (ListViewItem it in list.Items) yield return it; }

    void Pick()
    {
        using (var d = new OpenFileDialog { Filter = "PDF (*.pdf)|*.pdf", Multiselect = true })
            if (d.ShowDialog(this) == DialogResult.OK) Add(d.FileNames);
    }

    void Add(string[] files)
    {
        if (files == null) return;
        foreach (var raw in files)
        {
            if (!File.Exists(raw)) continue;
            string f = Path.GetFullPath(raw);
            foreach (var it in Items()) if (string.Equals(it.Tag as string, f, StringComparison.OrdinalIgnoreCase)) goto next;
            var row = new ListViewItem(Path.GetFileName(f));
            row.SubItems.Add("待转换");
            row.Tag = f;
            row.ToolTipText = f;
            list.Items.Add(row);
        next: ;
        }
        Sync();
    }

    void Sync()
    {
        bool idle = !running;
        start.Enabled = idle && list.Items.Count > 0;
        stop.Enabled = !idle;
        add.Enabled = idle; del.Enabled = idle; clear.Enabled = idle;
    }

    void Append(string s)
    {
        if (!IsHandleCreated || IsDisposed) return;
        BeginInvoke(new Action(() =>
        {
            log.AppendText(s + "\r\n");
            status.Text = s.Length > 80 ? s.Substring(0, 80) : s;
        }));
    }

    static void Dbg(string m) { try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "kxui.txt"), m + "\r\n"); } catch { } }

    void ShowPct(int filePct)
    {
        int overall = (fileIndex * 100 + Math.Max(0, Math.Min(100, filePct))) / Math.Max(1, fileTotal);
        overall = Math.Max(0, Math.Min(100, overall));
        bar.Value = overall;
        lblPct.Text = overall + "%";
    }

    void Run()
    {
        if (running || list.Items.Count == 0) return;
        running = true; Program.Cancel = false; Sync(); bar.Value = 0; lblPct.Text = "0%";
        string dir = outDir.Text.Trim();
        if (dir.Length > 0 && !Directory.Exists(dir)) { Append("输出目录不存在: " + dir); running = false; Sync(); return; }

        var rows = (ListViewItem[])Invoke(new Func<ListViewItem[]>(delegate { var a = new List<ListViewItem>(Items()); return a.ToArray(); }));
        fileTotal = rows.Length; fileIndex = 0;
        worker = new Thread(delegate ()
        {
            int ok = 0, bad = 0, skip = 0;
            foreach (ListViewItem row in rows)
            {
                if (Program.Cancel) break;
                string src = (string)row.Tag;
                string dst = dir.Length > 0 ? Path.Combine(dir, Path.GetFileNameWithoutExtension(src) + "_decrypted.pdf") : Program.DefaultOut(src);
                SetRow(row, "转换中");
                int myIndex = fileIndex;
                BeginInvoke(new Action(delegate { fileIndex = myIndex; ShowPct(0); }));
                try
                {
                    if (File.Exists(dst) && !force.Checked) { SetRow(row, "已存在"); skip++; Append("跳过(已存在) " + Path.GetFileName(dst)); continue; }
                    Program.ProcessOne(src, dst);
                    SetRow(row, "完成"); ok++;
                    Append("完成 " + Path.GetFileName(dst));
                }
                catch (OperationCanceledException) { SetRow(row, "已停止"); break; }
                catch (Exception ex) { SetRow(row, "失败"); bad++; Append("失败 " + Path.GetFileName(src) + ": " + ex.Message); }
                finally
                {
                    Program.Cleanup();
                    fileIndex = myIndex + 1;
                    BeginInvoke(new Action(delegate { ShowPct(0); }));
                }
            }
            Invoke(new Action(delegate
            {
                running = false; Sync();
                if (Program.Cancel) { bar.Value = 0; lblPct.Text = "0%"; }
                else bar.Value = ok > 0 ? 100 : 0;
                Append("结束：成功 " + ok + "，失败 " + bad + "，跳过 " + skip);
                if (Program.Cancel) status.Text = "已停止";
            }));
        });
        worker.IsBackground = true;
        worker.Start();
    }

    void SetRow(ListViewItem row, string text)
    {
        if (row.ListView == null) return;
        BeginInvoke(new Action(delegate { if (row.ListView != null) row.SubItems[1].Text = text; }));
    }
}
