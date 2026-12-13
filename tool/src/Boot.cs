// KXDecrypt 单文件启动器：自带数据段，首次运行解包到 LocalAppData 后转交真正的程序。
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;

static class Boot
{
    const string Magic = "KXDZIP1\0";

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string self = Process.GetCurrentProcess().MainModule.FileName;
            long off, size;
            using (var f = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (f.Length < 24) throw new Exception("文件不完整");
                var tail = new byte[24];
                f.Seek(-24, SeekOrigin.End);
                f.Read(tail, 0, 24);
                for (int i = 0; i < 8; i++)
                    if (tail[16 + i] != (byte)Magic[i]) throw new Exception("找不到内置数据段");
                off = BitConverter.ToInt64(tail, 0);
                size = BitConverter.ToInt64(tail, 8);
            }
            if (off <= 0 || size <= 0 || off + size > new FileInfo(self).Length) throw new Exception("数据段损坏");

            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KXDecrypt", Program.Ver);
            string exe = Path.Combine(dir, "KXDecrypt.exe");
            if (!File.Exists(Path.Combine(dir, ".ok")))
            {
                string tmp = dir + "." + Guid.NewGuid().ToString("N");
                Directory.CreateDirectory(tmp);
                using (var f = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read))
                using (var sub = new SubStream(f, off, size))
                using (var zip = new ZipArchive(sub, ZipArchiveMode.Read))
                    zip.ExtractToDirectory(tmp);
                File.WriteAllText(Path.Combine(tmp, ".ok"), "");
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                Directory.CreateDirectory(Path.GetDirectoryName(dir));
                Directory.Move(tmp, dir);
            }

            var psi = new ProcessStartInfo(exe) { UseShellExecute = false, Arguments = Join(args) };
            using (var p = Process.Start(psi)) { p.WaitForExit(); return p.ExitCode; }
        }
        catch (Exception e)
        {
            MessageBox.Show("启动失败：" + e.Message, "KXDecrypt", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static string Join(string[] a)
    {
        var sb = new System.Text.StringBuilder();
        foreach (var x in a) { if (sb.Length > 0) sb.Append(' '); sb.Append('"').Append(x.Replace("\"", "\\\"")).Append('"'); }
        return sb.ToString();
    }

    // 只读、可定位的窗口流
    sealed class SubStream : Stream
    {
        readonly Stream base_;
        readonly long start, len;
        long pos;
        public SubStream(Stream b, long s, long l) { base_ = b; start = s; len = l; base_.Position = s; }
        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return len; } }
        public override long Position { get { return pos; } set { pos = value; base_.Position = start + value; } }
        public override int Read(byte[] buffer, int offset, int count)
        {
            long left = len - pos;
            if (left <= 0) return 0;
            int n = base_.Read(buffer, offset, (int)Math.Min(count, left));
            pos += n;
            return n;
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            long p = origin == SeekOrigin.Begin ? offset : origin == SeekOrigin.Current ? pos + offset : len + offset;
            Position = p;
            return pos;
        }
        public override void Flush() { }
        public override void SetLength(long value) { }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
    }
}
