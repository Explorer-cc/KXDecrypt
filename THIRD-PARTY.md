# 第三方组件

本仓库不含以下二进制，`tool/build.cmd` 从本地 `tool/KXReader`、`tool/bin` 取值。

| 组件 | 用途 | 许可 |
|---|---|---|
| 科学文库 KXReader 1.1.3（Electron） | 解密 oracle，`app.asar` 打补丁 | 官方客户端 EULA，随客户端分发 |
| qpdf | 重压缩、结构校验 | Apache-2.0 |
| poppler（pdftotext） | 文本抽取校验 | GPL-2.0 |
| Electron / Chromium | KXReader 运行时 | MIT / BSD 等，见客户端内 LICENSE |

补丁版 `WebPDFJRWorker.js` 基于科学文库随客户端提供的 Foxit WebPDF JR 构建，仅修改导出与字符串编码逻辑。

本工具仅用于个人交流学习；解密能力依赖官方在线接口，权限以科学文库为准。
