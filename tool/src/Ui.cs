// KXDecrypt 界面：队列、整体进度、日志。布局全部走 Dock/Anchor，适应任意尺寸与 DPI。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

class MainForm : Form
{
    readonly TableLayoutPanel root = new TableLayoutPanel();
    readonly SplitContainer split = new SplitContainer();
    readonly ListView list = new ListView();
    readonly TextBox log = new TextBox();
    readonly TextBox outDir = new TextBox();
    readonly Label status = new Label();
    readonly Label lblPct = new Label();
    readonly CheckBox force = new CheckBox();
    readonly Button start = new Button(), stop = new Button(), add = new Button(), del = new Button(), clear = new Button(), browse = new Button();
    readonly ProgressBar bar = new ProgressBar();
    readonly FlowLayoutPanel tools = new FlowLayoutPanel();
    Thread worker;
    volatile bool running;
    int fileTotal = 1, fileIndex;
    readonly bool auto;

    public MainForm(string[] initial)
    {
        Text = "KXDecrypt " + Program.Ver + " — DRM PDF 导出";
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(800, 560);
        MinimumSize = new Size(560, 420);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        Font = new Font("Microsoft YaHei UI", 9f);

        root.Dock = DockStyle.Fill;
        root.Padding = new Padding(10, 14, 10, 8);
        root.ColumnCount = 1;
        root.RowCount = 7;
        root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 说明
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 提示 A
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 提示 B
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 工具行
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 进度行
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100f)); // 列表/日志
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));   // 按钮行

        var intro = new LinkLabel { Dock = DockStyle.Fill, AutoEllipsis = true, Margin = new Padding(0, 0, 0, 2) };
        intro.Text = "本自研工具可用于 科学文库 加密 PDF 文件的解密，仅用于个人交流学习使用。";
        intro.LinkArea = new LinkArea(9, 4);
        intro.LinkClicked += delegate { try { System.Diagnostics.Process.Start("https://book.sciencereading.cn"); } catch { } };
        root.Controls.Add(intro, 0, 0);

        var tipA = new Label { Text = "把 PDF 拖进窗口，或点击「添加文件」，然后点击「开始转换」即可解密科学文库 PDF。", Dock = DockStyle.Fill, AutoSize = false, Height = 20 };
        tipA.Margin = new Padding(0, 0, 0, 3);
        root.Controls.Add(tipA, 0, 1);
        var tipB = new Label { Text = "文件默认存放在原文件目录下。", Dock = DockStyle.Fill, AutoSize = false, Height = 20 };
        tipB.Margin = new Padding(0, 0, 0, 8);
        root.Controls.Add(tipB, 0, 2);

        // 工具行：可换行，窄窗时自动折行
        tools.Dock = DockStyle.Fill; tools.AutoSize = true; tools.WrapContents = false; tools.Margin = new Padding(0, 0, 0, 6);
        add.Text = "添加文件"; add.Width = 84;
        del.Text = "移除选中"; del.Width = 84;
        clear.Text = "清空"; clear.Width = 60;
        force.Text = "覆盖已有"; force.AutoSize = true; force.Margin = new Padding(3, 6, 6, 3);
        var lblOut = new Label { Text = "输出到", AutoSize = true, Margin = new Padding(6, 6, 0, 3) };
        outDir.Width = 200; outDir.MinimumSize = new Size(130, 0); outDir.Margin = new Padding(2, 3, 0, 3);
        browse.Text = "…"; browse.Width = 34; browse.Margin = new Padding(4, 3, 0, 3);
        tools.Controls.Add(add); tools.Controls.Add(del); tools.Controls.Add(clear);
        tools.Controls.Add(force); tools.Controls.Add(lblOut); tools.Controls.Add(outDir); tools.Controls.Add(browse);
        root.Controls.Add(tools, 0, 3);

        // 进度行：百分比 | 进度条 | 状态
        var prog = new TableLayoutPanel { ColumnCount = 3, Width = 620, Height = 22, Anchor = AnchorStyles.Left | AnchorStyles.Top, Margin = new Padding(0, 2, 0, 6) };
        prog.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 52f));
        prog.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
        prog.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 250f));
        lblPct.Text = "0%"; lblPct.Dock = DockStyle.Fill; lblPct.Height = 18;
        lblPct.Font = new Font("Consolas", 10f, FontStyle.Bold);
        lblPct.TextAlign = ContentAlignment.MiddleRight; lblPct.Margin = new Padding(0, 2, 6, 2);
        bar.Anchor = AnchorStyles.Left | AnchorStyles.Right; bar.Height = 16; bar.Maximum = 100; bar.Style = ProgressBarStyle.Continuous; bar.Margin = new Padding(0, 4, 8, 4);
        status.Text = "就绪"; status.Dock = DockStyle.Fill; status.AutoEllipsis = true;
        status.TextAlign = ContentAlignment.MiddleLeft; status.Margin = new Padding(0, 2, 0, 2);
        prog.Controls.Add(lblPct, 0, 0);
        prog.Controls.Add(bar, 1, 0);
        prog.Controls.Add(status, 2, 0);
        root.Controls.Add(prog, 0, 4);

        // 列表 / 日志分割
        split.Dock = DockStyle.Fill;
        split.Orientation = Orientation.Horizontal;
        split.Panel1MinSize = 90;
        split.Panel2MinSize = 60;
        split.Margin = new Padding(0, 0, 0, 6);
        list.Dock = DockStyle.Fill; list.View = View.Details; list.FullRowSelect = true; list.MultiSelect = true;
        list.Columns.Add("文件", 560);
        list.Columns.Add("状态", 84);
        list.Layout += delegate { if (IsHandleCreated) BeginInvoke(new Action(FitCols)); };
        Resize += delegate { if (IsHandleCreated) BeginInvoke(new Action(FitCols)); };
        log.Dock = DockStyle.Fill; log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Vertical;
        log.BackColor = Color.White;
        var p1 = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
        p1.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        p1.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
        var h1 = new Label { Text = "PDF 插入区", AutoSize = true, ForeColor = Color.DimGray, Margin = new Padding(2, 0, 0, 3) };
        p1.Controls.Add(h1, 0, 0);
        p1.Controls.Add(list, 0, 1);
        var p2 = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
        p2.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        p2.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
        var h2 = new Label { Text = "日志", AutoSize = true, ForeColor = Color.DimGray, Margin = new Padding(2, 0, 0, 3) };
        p2.Controls.Add(h2, 0, 0);
        p2.Controls.Add(log, 0, 1);
        split.Panel1.Padding = new Padding(0, 0, 0, 2);
        split.Panel2.Padding = new Padding(0, 4, 0, 0);
        split.Panel1.Controls.Add(p1);
        split.Panel2.Controls.Add(p2);
        root.Controls.Add(split, 0, 5);

        // 按钮行
        var btns = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft, WrapContents = false, AutoSize = true, Margin = new Padding(0) };
        stop.Text = "停止"; stop.Width = 64; stop.Height = 28; stop.Enabled = false;
        start.Text = "开始转换"; start.Width = 92; start.Height = 28; start.Enabled = false;
        btns.Controls.Add(stop);
        btns.Controls.Add(start);
        root.Controls.Add(btns, 0, 6);

        Controls.Add(root);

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
        Load += delegate
        {
            try
            {
                int max = split.Height - split.Panel2MinSize - 6;
                if (max > split.Panel1MinSize) split.SplitterDistance = Math.Min(Math.Max(split.Panel1MinSize, split.Height * 62 / 100), max);
            }
            catch { }
        };

        Program.Log = Append;
        Program.Pct = delegate (int p)
        {
            if (!IsHandleCreated || IsDisposed) return;
            BeginInvoke(new Action(() => ShowPct(p)));
        };

        Add(initial);
        this.auto = initial != null && initial.Length > 0;
    }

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
        try
        {
            int need = root.Padding.Horizontal + tools.GetPreferredSize(Size.Empty).Width + 6;
            int chrome = Size.Width - ClientSize.Width;
            MinimumSize = new Size(need + chrome, MinimumSize.Height * 3 / 2);
            Size = new Size(MinimumSize.Width, MinimumSize.Height);
        }
        catch { }
        try { AllowDrop = true; } catch (Exception ex) { Append("拖拽不可用: " + ex.Message); }
        FitCols();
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

    int fitting;
    void FitCols()
    {
        if (fitting > 0 || !IsHandleCreated || IsDisposed) return;
        fitting++;
        try
        {
            int cw = list.ClientSize.Width;
            if (cw <= 0) return;
            int usable = Math.Max(180, cw - SystemInformation.VerticalScrollBarWidth - 8);
            int w1 = Math.Max(64, usable * 20 / 100);
            int w0 = usable - w1;
            if (list.Columns[0].Width != w0 || list.Columns[1].Width != w1)
            {
                list.Columns[0].Width = w0;
                list.Columns[1].Width = w1;
            }
        }
        finally { fitting--; }
    }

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
                if (Program.Cancel) bar.Value = 0;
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
