# KXDecrypt v1.0

把科学文库的 Foxit ConnectedPDF DRM PDF 导出为普通 PDF（原字体、原内容流、原文本层、书签完整），不重绘、不截图。

## 使用

两种形态，都无需安装 KXReader、Python 或 Node：

- **单文件**（发布页）：`KXDecrypt-1.0-standalone.exe`。首次运行自动解包到 `%LocalAppData%\KXDecrypt\v1.0`，之后直接启动；删除该目录即卸载。
- **便携目录**：`dist/` 整目录可拷到任意 Windows 10 1809+/11 x64 机器。

```
KXDecrypt-1.0-standalone.exe      单文件，双击即可
dist\KXDecrypt.exe                便携目录形态，双击打开界面
dist\KXDecrypt.exe 书.pdf         命令行：生成 书_decrypted.pdf
dist\KXDecrypt.exe 书.pdf -o 输出.pdf
dist\KXDecrypt.exe --force 书.pdf 覆盖已有输出
```

界面：把 PDF 拖进窗口或点“添加文件”，点“开始转换”。窗口内有多文件队列、整体进度、逐条日志、停止按钮、覆盖开关和输出目录选择。

窗口默认即最小尺寸；最小宽度按工具行内容自动计算，缩到最窄也不折行，工具行始终单行。

每个文件先写 `.part`（原始导出）、`.tmp`（压缩），校验通过才改成正式名；失败自动清理，不覆盖原输出。

## 校验

每次转换结束前执行：`qpdf --check`、页数与源一致、输出未加密、前 5 页文本可抽取。任一项不过即判失败。

## 原理

文件本身不含密钥。运行时会短暂启动同目录的 KXReader（窗口隐藏、任务栏无图标），由官方客户端向 `cws-wkreader.sciencereading.cn` 换取一次性 contentKey 并在 wasm 内存中完成解密；随后补丁版 worker 逐对象导出明文流与解密后的字典字符串，重写对象与 xref 并去掉 `/Encrypt`。客户端只当解密 oracle，算法不重写。

## 要求

- 联网：取 key 需要访问 `cws-wkreader.sciencereading.cn`；服务不可达时会提示检查网络，输出仍是离线的。
- 系统：Windows 10 1809+ / 11 x64（.NET Framework 4.8 系统内置）。
- 同一时间只跑一个实例；已在运行的 KXReader 会被接管或复用。

## 目录

| 路径 | 说明 |
|---|---|
| `dist/` | 便携产物（忽略入库，见 `tool/build.cmd`） |
| `tool/src/` | 启动器与界面源码 |
| `tool/edit/` | KXReader 补丁源（`app.asar` 由此打包） |
| `tool/bin/` | 自带 qpdf、poppler |
| `tool/decrypt_batch.py` | 旧 Python 批处理，逻辑等价，留作对照 |
| `agents.md` | 逆向记录、坑与验证数据 |
| `thoughts.md` | 封装设计 |
| `tool/README.md` | 开发与构建文档 |

## 构建

```bat
cd tool
build.cmd
```

需要系统 `csc.exe`（.NET Framework）与 Node（重打 asar）。`dist/` 在上一级目录生成。版本号在 `tool/src/AssemblyInfo.cs`。

## 仓库与许可

https://github.com/Explorer-cc/KXDecrypt

代码以 MIT 发布（见 `LICENSE`），自带 qpdf/poppler 与官方客户端的许可见 `THIRD-PARTY.md`。仅用于个人交流学习，不保证与官方行为一致；密钥与权限以科学文库为准。

## 版本

v1.0。变更记录见 `agents.md` 第 14 节与本仓库提交历史。
