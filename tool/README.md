# KXDecrypt

把科学文库的 Foxit ConnectedPDF DRM PDF 导出为普通 PDF（原内容流、原字体、原文本层）。

## 用法

双击 `dist\KXDecrypt.exe` 打开界面，拖入 PDF，点开始。也可命令行：

```bat
dist\KXDecrypt.exe 书.pdf            → 书_decrypted.pdf
dist\KXDecrypt.exe a.pdf b.pdf
dist\KXDecrypt.exe 书.pdf -o out.pdf
dist\KXDecrypt.exe --force 书.pdf   覆盖已存在输出
```

`dist\` 整目录可拷贝到任意 Windows 10/11 x64 机器直接跑，无需安装 KXReader、Python、Node。运行时联网取 contentKey；只依赖系统内置 .NET Framework 4.8。

## 结构

| 路径 | 作用 |
|---|---|
| `src/Launcher.cs` | 全部逻辑：实例管理、CDP、导出、qpdf 压缩与校验 |
| `src/Ui.cs` | 极简界面（WinForms）：队列、进度百分比、日志 |
| `KXReader/` | 科学文库客户端，`resources/app.asar` 已打补丁（worker `p:994` 导出明文对象） |
| `edit/` | 补丁源（未打包的 app 目录，已剔除 stamps、spell-checker 等非必需资源） |
| `bak/` | 原始 `WebPDFJRWorker.js` 与 `app.asar` |
| `bin/` | 自带 qpdf 与 poppler（只用 pdftotext） |
| `build.cmd` | 编译并组装 `..\dist`（开发机用；需系统 csc 与 Node） |
| `build-sfx.ps1` | 由 `dist/` 生成单文件自解包 exe（stub + zip + 尾部索引） |
| `decrypt_batch.py` | 旧 Python 版批处理，逻辑等价，保留作对照 |

## 原理

`LoadCDRM` 之后对象已在 wasm 内存里解密。worker 的 `getStream` 支持多组调试入口：`p:993` 逐页图形对象、`p:994` 对象级导出（正式用）、`p:995` 固定 wrapper 偏移的旧导出。经 CDP 以 2 MB 分块回传原始字节，落盘后才逐流压缩（试过整包压缩，实测更慢）。补丁让 worker 遍历间接对象，用 `obj.$$.ptr` 调 `CPDF_StreamAcc::LoadAllData/GetData/GetSize` 取明文流，`GetElement(engine.String(k))/GetString()` 解字典字符串，再重写对象与 xref、去掉 `/Encrypt`；启动器经 CDP 分块取回字节，用 qpdf 重压缩、校验后落盘。解密算法本身不实现，客户端只当解密 oracle。

## 实例与输出策略

- 端口 9333 上已有可用文档（上次残留或手动开了调试端口）→ 直接复用，结束后不关。
- 否则关闭全部 KXReader（单实例锁会顶掉新进程），启动隐藏实例。
- `<输出>.part`（原始导出）→ `<输出>.tmp`（qpdf 压缩）→ 全部校验通过才改名，失败即清理。
- 校验：`qpdf --check`、页数与源一致、`File is not encrypted`、前 5 页文本 ≥ 20 字符。

## 仓库

git 只跟踪源码、补丁源（`edit/`）、工具（`bin/`）、图标与文档；`dist/`、`KXReader/`、`bak/`、书籍 PDF、`node_modules/`、`.venv/` 全在 `.gitignore` 里。

## 开发

```bat
build.cmd            rem 编译 src\Launcher.cs 并重建 dist
```

修改 `edit/` 后必须重跑 `build.cmd`（会重打 asar）。命令行走 `cmd` 的地方一律用 `%SystemRoot%\System32` 绝对路径，避免 PATH 被裁剪后找不到 taskkill。

图标：根目录 `kxdecrypt-icon.{png,svg,eps}`（透明底）→ `src/app.ico`（PIL 16–256，不合成白底）→ `build.cmd` `/win32icon` 嵌入；窗体用 `Icon.ExtractAssociatedIcon` 自取。换图后 `ie4uinit.exe -show`。

Python 旧流程（uv 管理环境）：

```bash
uv venv .venv
uv pip install --python .venv/Scripts/python.exe websocket-client pikepdf requests
.venv/Scripts/python.exe decrypt_batch.py --force a.pdf
```

## 注意

- 依赖在线接口（`cws-wkreader.sciencereading.cn`）；权限记录 2026-12-26 到期。服务不可达时会在 90 秒后报“无法连接授权服务…请检查网络”，不是文档损坏。
- 输出开头的 `path` 文案、脱字符等 OCR 噪声原样保留，只影响搜索，不影响显示。
- 打包前杀 KXReader，否则 asar 被文件锁住。
