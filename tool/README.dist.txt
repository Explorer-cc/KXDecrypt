KXDecrypt — 科学文库 DRM PDF 批量导出
=====================================

用法（界面，推荐）：
  双击 KXDecrypt.exe，把 PDF 拖进窗口（或点“添加文件”），点“开始转换”。
  进度、百分比、逐条日志都在窗口内；可勾“覆盖已有”，可选输出目录。

用法（命令行）：
  KXDecrypt.exe 输入.pdf
      → 同目录生成 输入_decrypted.pdf
  KXDecrypt.exe a.pdf b.pdf
  KXDecrypt.exe 输入.pdf -o 指定输出.pdf
  KXDecrypt.exe --force 输入.pdf    覆盖已存在的输出
  KXDecrypt.exe --kill 输入.pdf     先关闭正在运行的 KXReader（默认也会自动关）
  KXDecrypt.exe --help

特点：
  · 免安装、免 Python/Node；整个目录可拷到任意 Windows 10/11 x64 机器
  · 输出保留原字体、原文本层、原矢量内容，不是截图
  · 每个文件先写临时文件，校验通过才改名；失败不留半成品
  · 校验项：qpdf 结构检查、页数与源文档一致、未加密、文本可抽取

要求：
  · 联网（向 cws-wkreader.sciencereading.cn 换取 contentKey；服务不可达时会提示检查网络）
  · 目标机 Windows 10 1809+ / 11（.NET Framework 4.8 系统内置）

注意：
  · 运行时会短暂启动同目录 KXReader，窗口在屏幕外，结束自动退出
  · 同一时间只能跑一个实例；已在运行的 KXReader 会被关闭（文档已打开时可复用）
  · 权限记录到期（2026-12-26）后需重新获取客户端/接口

组件：KXReader（科学文库官方客户端，resources\app.asar 已打补丁）、qpdf、poppler。
