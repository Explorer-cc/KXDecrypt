# KXReader / 认识数学3.pdf — 保护分析与解密记录

> 日期：2026-12-11（最后更新 2026-12-13）
> 目标文件：`E:/Desktop/KX/认识数学3.pdf`（59,312,162 B）
> 阅读器：`E:/Desktop/KX/KXReader_ForWindows.exe`（97,762,938 B）
> 结论：已用官方客户端完成解密并导出 200 页内容；**当前只有栅格页面 + 隐形文本层，未取得原始矢量内容/文本流**。

## 0. 状态

- [x] 确认保护类型、文件结构、加密范围
- [x] 确认密钥获取链路（CWS 匿名接口）
- [x] 成功用 KXReader 自身流程解密并打开 200 页
- [x] 抽取全部 200 页文本（342 KB）
- [x] 抽取全部 200 页位图（600 DPI，382 MB PNG）
- [x] 生成 600 DPI PDF 并加隐形文本层（文本可被 pdftotext / PyMuPDF 提取）
- [x] 验证 PDF 无加密、页数、渲染、qpdf 语法
- [x] 确认页面真实结构：可见文字是**矢量字形路径**，文本对象全是 `3 Tr` 隐形层；不是扫描整页图
- [x] 单页“显示列表 → PDF”矢量重建跑通（第 50 页：320 路径 + 1 图 + 204 隐形文本，视觉几乎一致，mean diff 2.2/255）
- [x] 全 200 页显示列表 dump（`_tmp/dl/`，约 438 MB）
- [x] 对象级解密导出：`CPDF_StreamAcc` 逐对象取明文流 + 字典字符串解密，重建原始 PDF
- [x] 主文件已替换为真解密版：200 页、未加密、原字体、原内容流、55.7 MB
- [x] 校验：qpdf 无错、200 页全渲染、pdftotext/MuPDF 取文、Chrome 可选中（PDFium 382 字符）
- [ ] 批量矢量重建（可选备份路线，已被对象级解密取代）

## 1. 产物与中间件

| 路径 | 说明 |
|---|---|
| `认识数学3_decrypted.pdf` | **最终版**：200 页，原字体/原内容流，55,742,447 B，未加密 |
| `认识数学3_decrypted.txt` | 200 页文本，342,002 B |
| `_tmp/orig.pdf` | 前 59,109,028 B 的原始加密 PDF |
| `_tmp/wrapper.pdf` | 后 203,134 B 的明文 wrapper PDF |
| `_tmp/pages/` | 144 DPI PNG（958×1354/页） |
| `_tmp/pages600/` | 600 DPI PNG（3992×5645/页） |
| `_tmp/rects.jsonl` | 每页 OCR 文本框（旧方案） |
| `_tmp/dl/p001..p200.json` | 每页显示列表：对象类型、矩阵、路径点、颜色、文本、图像矩形 |
| `_tmp/build.py` | 显示列表 → 矢量 PDF 的构建脚本（reportlab） |
| `_tmp/rebuilt50.pdf` | 第 50 页矢量重建样张（526 KB） |
| `_tmp/overlay.pdf` | reportlab 生成的隐形文本层 |
| `tool/KXReader/` | 解包并打过补丁的 Electron 应用（运行入口） |
| `tool/bak/` | 原始 app.asar 与 WebPDFJRWorker.js 备份 |
| `tool/.venv/` | uv 虚拟环境（websocket-client、pikepdf、requests） |

## 2. 文件保护结构（已实测）

文件由两段叠放：

| 偏移 | 内容 |
|---|---|
| `0 – 59,109,027` | 真正的书：`%PDF-1.7`，200 页，全部内容流加密 |
| `59,086,015 – 59,086,182` | 原 PDF 的 xref + trailer，含 `/Encrypt 1132 0 R`，`startxref 59086182`，`%%EOF` |
| `59,109,028 – 59,312,161` | 第二份完整明文 PDF：1 页封面 + JPEG + 安装器链接 |

尾部 trailer（wrapper 的）没有 `/Prev`、没有 `/Encrypt`：

```
/Root 5 0 R /Info 2 0 R /Size 21
/Wrapper <</Type /FoxitConnectedPDFDRM /Application (Foxit GSDK)
 /Description (This is a Foxit ConnectedPDF DRM wrapper PDF file, created by Foxit GSDK)>>
/WrapperOffset 59109028 /ID[...]
```

因此普通阅读器只看 appended 页（`pdfinfo` 1 页，`qpdf --show-encryption` 说 `File is not encrypted`）；把前 59,109,027 B 切出来，qpdf 才报 `unsupported encryption filter`。

加密字典（对象 1132，位于 `59,085,840`）：

```
<</P -4/R 1/EncryptMetadata true/V 4/Filter/FoxitConnectedPDFDRM/ConnectedPDF <<
 /cVersionID <</Type/cVersionID/URI(https://cws-wkreader.sciencereading.cn/cVersionID/44D7BA1F-5838-4536-D935-DFD47DABF4CE)>>
 /cDocID <</Type/cDocID/URI(https://cws-wkreader.sciencereading.cn/cDocID/EBD04F9B-E54A-411F-FE4D-A1764364BC0C)>>
>>>>
```

- `P -4`：权限位全开。
- `EncryptMetadata true`：XMP 也加密。
- 没有 `/O /U /OE /UE /CF /Length`：文件内无密钥材料。

### 2.1 加密范围（全量统计）

- 1133 个对象，916 个在用，**511 条流全部为密文**。
- 流分类：`/Contents` 207、`/Thumb` 200、`/Im0-2` 42、`/AIPDFPrivateData1-48` 48、`/FontFile3` 3、`/Metadata` 3、`/Functions` 1、`/AIMetaData` 1、`/CIDSet` 1、`/ToUnicode` 1、`/ICCBased` 1、Indexed 调色板 3。
- 密文流字节 58,924,960，占原文 99.69%；剩余 184,068 B 是语法/xref/trailer。
- 126 个字典字符串为二进制密文（`/Info` 的日期/Title/Author、目录里的 cDocID/cVersionID、`/DA` 等）；可读字面串只有 4 个：两个空 `()`（1041/1043）和 1132 的两个 URL。
- wrapper 段全明文：页 6、37 B 内容流、196,849 B JFIF、链接到 `https://book.sciencereading.cn/WKReader_ForWindows.exe`、明文 XMP。

### 2.2 密文特征

- 511/511 流长度均为 16 的倍数，最短 16 B（一个填充块）→ 16 字节分组 + PKCS#7。
- 3,682,810 个分组中只有 2 个重复，都在对象 6/97 的前两块（两个 CID 字体子集相同的 32 B 前缀）→ **固定 IV**，不是逐流随机 IV；AES-CBC。
- 所有流首字节都不是 zlib/JPEG 明文头；4 个 `0x78` 是巧合，全部 inflate 失败。
- GSDK 的 `encrptType: 1` 对应 `e_CPDFEncryptTypeAES`；密钥长度不可从文件判断。

## 3. 密钥链路（官方客户端，实测）

KXReader 是 NSIS 安装包，解包后是 Electron 28.3.3 应用（`KXReader 1.1.3`，公司“科学文库”），渲染进程内是 Foxit WebPDF JR 引擎（`gsdk.wasm` 13 MB、`WebPDFJRWorker.js`、`openssl.wasm`），license 在 `lib/license-key.js` 里以 `licenseSN/licenseKey` 硬编码。

打开受保护文件时的应用逻辑（`js/pdf-viewer-init.js`）：

1. `pdfui.openPDFByFile(...)` 失败，`error === 32`。
2. `data.pdfDoc.getDocURI()` 取出 `/Encrypt` 里的 cDocID URL。
3. `POST https://cws-wkreader.sciencereading.cn/cpdfapi/server/client-id`，body `{"access-token":"","productName":"Web_Client"}` → `appId`。
4. `GET /cpdfapi/v1/documents/drm?cDocID=<URL>&cAppID=<appId>&access-token=` → `contentKey`（534 字符 base64url，解码 400 B；**换 appId 结果不同，逐会话**）。
5. `pdfui.reopenPDFDoc(doc, { cdrm: { appID, userToken:"", contentKey, encrptType:1, hasPermission:true } })` → worker 里 `doc.LoadCDRM(path, appID, token, contentKey, 1, true)`。

服务端记录（`/cpdfapi/v1/documents`、`/drm/permission`）：

- `secured: 1`、`encryptConfig: 1`、`securedType: 0`
- `everyone: 1`、`online: 2`、`permitType: 4`
- `onlineDuration: 2026-12-26 04:50:26`
- 文档名 `BF0557388724F5CB3E053010B0A0AF30A000_encryptBookCopies.pdf`

**关键点：接口匿名可调，没有登录/设备校验拦截。**

其他已确认不存在的接口：`/cpdfapi/v1/documents/{download,file,pdf}`、`/drm/download` 等均 404。

## 4. 运行与插桩

```bash
# 解包安装器
7z x -y -o_tmp/inst KXReader_ForWindows.exe '$PLUGINSDIR/app-64.7z'
7z x -y -o_tmp/KXReader _tmp/inst/$PLUGINSDIR/app-64.7z

# 带 CDP 启动（单实例；先杀旧进程）
powershell -NoProfile -Command "Get-Process KXReader -EA SilentlyContinue | Stop-Process -Force"
powershell -NoProfile -Command "Start-Process -FilePath 'E:\Desktop\KX\_tmp\KXReader\KXReader.exe' \
  -ArgumentList '--remote-debugging-port=9333','E:\Desktop\KX\认识数学3.pdf'"

# CDP 目标
curl http://127.0.0.1:9333/json/list
```

- 页面有 2 个同源 iframe；**顺序不固定**（书签 tab 可能排在主页前）。最终版用 `__kxpick` 遍历所有含 `pdfui` 的 iframe 取页数最大者并缓存，不再写死下标。
- 文档对象：`getCurrentPDFDoc()`，`id=pdf_doc_unique_...`，`getPageCount()==200`，`getSecurityType()==4`（4 = CDRM 已生效，就绪判定用）。
- 应用自动打开失败时，可手工两步：先 `openPDFByFile(file)`，catch 错误后取 key，再 `reopenPDFDoc(e.pdfDoc,{cdrm:{...}})`。
- CDP 辅助脚本：`_tmp/cdp.js`、`_tmp/cdp2.js`（Runtime.evaluate + awaitPromise），`_tmp/one2.js`（单页渲染），`_tmp/dump_pages.js`（批量渲染），`_tmp/dump_text.js`、`_tmp/dump_rects.js`。

## 5. 内容抽取

### 5.1 文本

```js
const d = await W.pdfui.getCurrentPDFDoc();
const p = await d.getPageByIndex(i);
const t = await p.getPureTexts();     // string
```

- `_tmp/dump_text.js` 循环 0..199，写 `book.txt`，200 页 0 失败，342 KB。
- 文本来自原书自带 OCR 层，有识别错误（如“嗨一”），与页面图无关。

### 5.2 页面位图

`page.getPageBitmap(scale, rotate)`：第一参是缩放（scale=2 → 144 DPI，8.3333333 → 600 DPI），第二参旋转，第三参 rect。返回 `{buffer,width,height,rate,x,y,progressiveId}`；`rate<100` 时循环 `d.api.continueProgress(progressiveId)`。

- 144 DPI：958×1354/页，200 页 60 MB PNG。
- 600 DPI：3992×5645/页，200 页 382 MB PNG。
- 在 iframe 内把 RGBA buffer 画到 canvas，`toDataURL('image/png')` 回传，Node 落盘。
- 不是窗口截图：无 UI、按页恒定尺寸、可指定 DPI。

### 5.3 文本框（隐形文本层）

```js
const rs = await p.getTextRectsAtRect({left:0,bottom:0,right:479,top:678});
// rs[i] = {left,bottom,right,top,rotation,text}
```

- `_tmp/dump_rects.js` 落 `rects.jsonl`：200 页、3,771 个非空框；1 页为空（第 200 页）。
- reportlab 以 SimSun（`simsun.ttc`）按框左下角、字号 `height*0.9`、`3 Tr`（不可见）绘制；`_tmp/overlay.pdf`。
- `pikepdf` 对每一页 `add_overlay(overlay_page)`，合并为最终 PDF。
- 覆盖层与纯图版逐像素 `ImageChops.difference(...).getbbox()` → `None`。
- `pdftotext -f 50 -l 50` 能取到“3 寻找最优 / δh θh …”；PyMuPDF 第 50 页 `get_text('words')` 返回 72 个词，坐标与源框一致（如 359.6766）。

### 5.4 组装与元数据

- `img2pdf.get_fixed_dpi_layout_fun((600,600))`，页面 479.04×677.4 pt。
- `pikepdf` 写 `dc:title=认识数学3`、`dc:creator=席南华 主编`。

### 5.5 验证

- `qpdf --show-encryption` → `File is not encrypted`
- `qpdf --check` → `No syntax or stream encoding errors found`
- `pdfinfo` → 200 页、479.04×677.4 pt、`Encrypted: no`
- 第 1/50/120 页重渲染正常；第 50 页覆盖前后像素一致
- `pdftotext` 页级文本与 PyMuPDF 词框正常

## 6. 已排除/失败的路线

### 6.1 PDFDoc 保存（Web 构建缺失）

- worker 的 `PDFDoc.getStream` 是空实现：`{key:"getStream",value:function(e,t){e.writeStream,e.endAllOperations;return Promise.resolve(0)}}`。
- 直接调 `doc.getStream(cb,0)` / `doc.getFile()`：0 字节。
- 探测 `doc.SaveAs / SaveAsFile / GetFileData / GetFileDataStream / GetStream / Save / SaveTo / ExportToFile / WriteToFile / ToBuffer / GetFileBuffer` → 全部 `undefined`。
- 结论：这个 GSDK Web 构建没有 PDFDoc 保存绑定，不能直接导出原始 PDF。

### 6.2 ConnectedPDF.SaveAs（存在，但不出字节）

- WASM 里注册了 `ConnectedPDF.SaveAs`（参数 1 个，类型 `WriterCallback`）。
- 构造：`new engine.ConnectedPDF(new engine.String(""), new engine.String(""), new engine.String(""), engine.CPDFEncryptType.e_CPDFEncryptTypeAES, doc)`。
- 调用 `SaveAs(writer)` 返回 `true`，`WriterCallback.WriteBlock` 从未被调用，`wrote=0`；`IsEmpty()==false`。
- 加 `UpdateInfoToPDFDoc()` / `RemoveDocumentID()` / `RemoveVersionID()` 亦无字节。
- 推测需要真实 clientID/appID，或该绑定在 Web 端只更新内部状态，不能序列化。

### 6.3 Node/桌面 SDK

- `@foxitsoftware/foxit-pdf-sdk-node@12.0.0` 已安装并探测：`PDFDoc.prototype.LoadCDRM === undefined`；`SaveAs` 存在。
- 11.0.0 的 `fsdk.d.ts` 同样没有 `LoadCDRM`。
- Python 文档里 `e_EncryptCDRM` 标注“保留，目前不使用此值”；`SaveAsWrapperFile`/`SaveAsPayloadFile` 只有 wrapper 概念。
- 结论：桌面 SDK 是否能载入 CDRM 未经证实，不能作为既定路线。

### 6.4 其他

- `exportToImage` 调用会长时间 pending（>90 s，0 回调），改用 `getPageBitmap`。
- `Page.getPageBitmap` 的参数是 `(scale, rotate, rect)`；传 `(998,1411,0)` 会被当成 scale=998、rotate=1411。
- CWS 下载/解密接口探测 404。
- `Page.captureScreenshot` 在 Electron 窗口上曾挂起；改用 iframe canvas。
- 桌面 Foxit Editor/Reader 未安装；本机有 Acrobat DC（不认 FoxitConnectedPDFDRM）。

## 7. 当前问题：选中/复制

用户反馈“还是只有图层，没法选中/复制”。客观证据：

- 最终 PDF 第 50 页存在 72 个真实文本对象（PyMuPDF `get_text('words')`），bbox 正确。
- `pdftotext` 能提取。
- 覆盖层是不可见文本（`3 Tr`），视觉零差异。
- PDFium（Chrome/Edge 的 PDF 引擎，pypdfium2）第 50 页读出 382 个字符，字符框正常，说明文本对象可被选择引擎识别。

可能原因与下一步：

1. 阅读器对 Form XObject 中的不可见文本的选中支持差（尤其部分移动端/简化阅读器）。→ 在 Acrobat DC / Chrome / Edge 实测拖选。
2. `add_overlay` 把文本放在独立 Form XObject；若目标阅读器不把 XObject 文本纳入选择，可改为把文本操作直接拼进页内容流（`pikepdf` 手工 `contents_add`），或先 `add_overlay` 再 `remove_unreferenced_resources` 后展平。
3. 检查文本层是否有 ToUnicode（reportlab TTFont 会写）；已由 pdftotext/PyMuPDF 反证存在映射。
4. 若仍不行，用 OCRmyPDF 的 text layer 写法（hOCR + 逐字定位）重建。

注意：文本层继承原书 OCR 错误，仅用于搜索/复制，不影响视觉。

## 8. 复现环境

- Windows 10.0.26100；Python 由 uv 管理：`uv venv _tmp/.venv`，包安装用 `uv pip install --python _tmp/.venv/Scripts/python.exe ...`。
- Node 22（CDP 用 `chrome-remote-interface`、`ws`；WASM 反汇编用 npm `wabt`）。
- 工具：`qpdf`、`pdftoppm`、`pdftotext`、`pdfinfo`、`7z`。
- 原始 app.asar 备份：`_tmp/app.asar.bak`；补丁工程目录 `_tmp/edit/`、`_tmp/bak/`。
- 补丁后重新打包：`npx --no-install asar pack edit _tmp/KXReader/resources/app.asar`（必须带 input 和 output 两个参数）。


## 10. 显示列表重建（最新路线，2026-12-11 晚）

### 10.1 结构修正

之前“原书是扫描页”的判断只对了一半：页面可见内容的主体是**矢量字形路径（GraphicsObject type 2）**，不是整页扫描图；文本对象（type 1）全部使用渲染模式 **3（不可见）**，只是选择层。第 50 页实测：525 个对象 = 204 文本（全 mode 3）+ 320 路径 + 1 图像；文本字体为 `HiddenHorzOCl`（OCR 层）与 `FoxitSans/Serif`。

因此正确目标不是“取原图”，而是把引擎的**显示列表**逐对象重新发射成 PDF：

- type 2：`GetPathObject().GetPathData()`，`GetPointCount/GetPoint`，`GetPointType`；类型 1=MoveTo、2=LineTo、3=Close、4=CurveTo（3 个控制点）。填充模式 `GetFillMode()` 全为 2（even-odd，PDF `f*`）；颜色 `GetFillColor()/GetStrokeColor()` 为 ARGB 整数；描边状态在 PathObject 上（`GetStrokeState()`）。
- type 1：`GetTextObject().GetText()` 取字符串，`GetTextState(page)` 取字体/模式，`GetMatrix()` 取矩阵；按 `3 Tr` 写回。
- type 3：`GetRect()` + 对象矩阵；图像本身从 600 DPI 页位图按矩形裁切（图像对象无宽高接口）。注意：图像对象的 `rect` 是页面坐标，**矩阵不要再乘**，否则会二次变换。
- type 4（shading）：没有高层序列化接口；封面/封底大量使用，按页栅格兜底。
- 对象环绕 `saveState/transform/clipPath` 发射；坐标为 PDF 左下原点。

### 10.2 单页样张

`_tmp/dl/p050.json` → `_tmp/rebuilt50.pdf`（reportlab）。验证：

- 72/300 DPI 渲染与原件逐行一致，公式、货币图、页眉页脚均在；
- 与原件 300 DPI 渲染 mean abs diff ≈ 2.24/255（主要是抗锯齿）；
- `pdftotext` 可提取“3 寻找最优 …”；`qpdf --check` 无错误；
- 204 个文本对象全部保留为隐形文字。

### 10.3 批量与兜底

- 全 200 页 dump 到 `_tmp/dl/`（每页 0.5–3 MB JSON）。
- 构建规则：含 type 4/5/6 的页面用 600 DPI 整页栅格（封面/封底），其余矢量重建；每页独立 PDF 后 pikepdf 合并。
- `_tmp/build.py` 已实现上述规则（含文本层、图像裁切、clip）。

### 10.4 补丁注意事项（踩坑）

- 替换 worker 的 `getStream` 必须用**精确旧串**锚定：
  `{key:"getStream",value:function(e,t){e.writeStream,e.endAllOperations;return Promise.resolve(0)}}`。
  用 `indexOf('{key:"getStream"')` 会匹配到前面的文件流类，误删约 152 KB，页面能加载但 WorkerError。
- 回调里的 `this` 不是文档对象，需先 `var SELF=this`；`getStream` 内部 `this` 才是文档。
- 应用打开偶发卡死（`openPDFByFile` 既不 resolve 也不 reject）；重启并轮询 `getCurrentPDFDoc()` 可恢复。
- `writeStream` 是普通函数，直接 `writeStream(buffer,0,len)`，不要用 `Us`（worker 里不一定在作用域）。

## 11. 真正的目标：对象级解密导出（2026-12-11 夜）

用户判定“重建显示列表”方向不对：可见文字应是字体本身，不是字形轮廓；“必须从加密方式破解”。

关键发现：**引擎内部暴露 PDF 对象模型**。

- `GraphicsObject.GetShadingObject()` 返回对象只有 `GetPDFObject()`，说明存在底层 PDF 对象；
- 因此 `PDFDoc` 上大概率有 `GetObject(n)`/`GetTrailer`/`GetCatalog` 之类的对象访问接口；
- 文档已通过 `LoadCDRM` 解密在内存中，若能把每个对象（含流）导出，就能**原样重建原 PDF**：字典照抄、流换成解密后的明文、去掉 `/Encrypt`，得到真字体、真文本操作符。

待办/探测顺序：

1. `Object.getOwnPropertyNames(Object.getPrototypeOf(doc))`，找 `GetObject/GetIndirectObject/GetTrailer/GetCatalog`；
2. 对 `PDFObject` 探测 `GetType/GetDict/GetArray/GetStream/GetData/GetLength`；
3. 若 `GetObject(n)` 可用：n=1..1132 全量导出对象 → 用 Python 写 xref/trailer 重建；
4. 校验：`pdffonts` 应列出 3 个嵌入 CID 字体，`pdftotext`/`pdftoppm` 与原书一致，`qpdf --check` 通过；
5. 失败再退回 WASM 逆向：`LoadCDRM` 的密钥派生（contentKey 400 B）与 AES 参数。

### 11.1 矢量重建的已知缺陷

- 1000% 放大下部分汉字出现黑块：contour 重叠区用 `f*`（even-odd）填充，CJK 字形轮廓需要 **nonzero (`f`)**；`GetFillMode()==2` 很可能就是 nonzero，构建脚本误映射为 `f*`。
- 即使修好，仍是“重画”，不是原件；字体/字距/提示信息与真 PDF 有差。

## 12. 对象级解密（最终路线，2026-12-12）

显示列表重建被证实是“重画”；真正可行的破解是让引擎自己解密，再把对象逐条导出。

### 12.1 关键接口

- `doc.getOriginalStream()`（页面侧）返回**整个原始文件字节**（59,312,162 B，仍是密文）；worker 内为 `await SELF.getOriginalStream()`，切掉尾部 wrapper（`subarray(0,59109028)`）。
- 引擎 PDFObject 的 C++ 指针在 `obj.$$.ptr`；wasm 导出了 `CPDF_StreamAcc` 符号：
  - `__ZN14CPDF_StreamAccC1Ev` / `__ZN14CPDF_StreamAccD1Ev`
  - `__ZN14CPDF_StreamAcc11LoadAllDataEPK11CPDF_Streambmb`
  - `__ZNK14CPDF_StreamAcc7GetSizeEv` / `__ZNK14CPDF_StreamAcc7GetDataEv`
- 用法：`a=_malloc(1024)`；ctor；`LoadAllData(a,obj.$$.ptr,decode=false,false)`；`GetSize/GetData` 直接从 `HEAPU8` 取明文；dtor+free。内容流/字体得到**解压后**数据（去掉 `/Filter`）；DCT/JPX 保持原过滤器和原始 JPEG 字节。
- 字典字符串：`od=obj.GetDict()`，键来自原文件文本，`v=od.GetElement(new engine.String(key))`，`v.GetString()` 得到**解密后**字符串（Info/CIDSystemInfo/FontFamily 全部还原）。引用（type 9）用 `v.GetDirectObject().GetObjNum()` 取目标号；数组用 `v.GetArray()` 后 `GetElementCount/GetElement`。

### 12.2 重建与校验

- 对象按号重写：非流对象用解析器重发射（引用/名字/数字保留原文，字符串换成解密值）；流对象换明文、改 `/Length`、去 `/Filter`；xref 重算，trailer 去掉 `/Encrypt`。
- 结果：`fixed.pdf` 165 MB（明文未压缩）→ `qpdf --recompress-flate --compression-level=6 --object-streams=generate` → 55.7 MB（级别 9 更小更慢，现行 6）；加 dc:title/creator 后写入 `认识数学3_decrypted.pdf`。
- 校验：`qpdf --check` 无错；`pdfinfo` 200 页、未加密；200 页全部 `pdftoppm` 成功；`pdftotext` 348,175 B；MuPDF 第 50 页字体与文本正常，逐页渲染一致。

### 12.3 数据模型细节（写代码前必须知道）

- 对象类型枚举：1 bool、2 number、3 string、4 name、5 array、6 dict、7 stream、8 null、9 reference。
- 引用（9）的 `GetObjNum()` 恒为 0；目标号只能 `GetDirectObject().GetObjNum()`。
- `GetDict()` 对 **stream 对象返回 null**；stream 字典只能从文件原文取。
- `GetElement/GetName/GetString` 参数必须是 `engine.String`（`new engine.String(s)`），传 JS 字符串抛 BindingError。
- 数组：先在 PDFObject 上 `GetArray()`，再 `GetElementCount()/GetElement(i)`；`GetElementCount` 不在 PDFObject 上。
- 顶层对象可能是数组（如 1102 = `[1077 0 R]`）或字符串，不能一律按字典解析；按首 token 分派。
- 字面串 `(...)` 与十六进制串 `<...>` 都要用 `GetString()` 换成解密值后重新转义输出。
- `PDFDictionary.MoveNext(p)` 返回 -1、`GetKey/GetValue(pos)` 不可用（本构建），键从原文件文本正则提取。
- `/Filter` 可能是名字也可能是数组 `[/FlateDecode]`；两种都要剥。
- 解码后的流必须删 `/Filter` 和 `/DecodeParms` 并重算 `/Length`；DCT/JPX/CCITT 保留过滤器与原始字节。
- 对象可能 `GetIndirectObject` 返回 null（空闲/被优化）；按 xref 偏移再校验 `n + " 0 obj"` 前缀，失败就跳过并在 xref 写空闲项。
- TextDecoder 必须用 `latin1`，保证 1 char = 1 byte；TextEncoder 没有 `decode`。

### 12.4 运行/工程踩坑

- **asar pack 前必须杀 KXReader**；Windows 文件锁会让 pack 失败（有时只报 `missing required argument 'output'`），随后跑的还是旧代码，表现为“改了没效果”。
- 补丁 `getStream` 必须用完整旧串锚定；只用 `indexOf('{key:"getStream"')` 会先命中文件流类，误删约 152 KB → WorkerError。改完先 `node --check`，再确认文件长度只增不减。
- worker 里的 `this` 是文档 wrapper，不是 window；异步前先 `var SELF=this`。页面侧 `window` 与 worker wrapper 是两个对象，不能互挂变量。
- `getOriginalStream()` 是异步的，返回**整份原文件（仍加密）**；必须 `await`，并切掉尾部 wrapper（`subarray(0, 59_109_028)`）。
- wrapper 与 book 共用对象号（6 既是字体又是 wrapper 页；Pages 树 Kids[6] 会指到字体），不切 wrapper 就会拼出畸形 PDF。
- 页面侧 CDP 取大结果：`cdp2.js` 固定 `slice(0,4000)`，大结果要用无截断脚本；59 MB 二进制分 2 MB 块 base64 传，先在页面拼 `Blob` 再分段取。
- 运行窗口用 `--window-position=-32000,-32000 -WindowStyle Hidden` 离屏，CDP 不受影响。
- 应用打开偶发不 resolve；轮询 `getCurrentPDFDoc()`，不行就重启。
- `GetStreamDataSize/GetStreamData`（PDFObject 版）在本构建恒返回 0，不要依赖。
- `getFile()` 只是 `getStream` 的包装：原始 stub 返回 0 字节；被我们的显示列表补丁接管时返回的是 JSON。
- `ConnectedPDF.SaveAs(writer)` 是死路：构造正常（`IsCDRM=true`、contentKey 532 字符、`SaveAs` 返回 true、`IsEmpty=false`），但 `WriterCallback.implement({Handle,Retain,Release,Flush,GetSize,WriteBlock})` 的任何一个方法都不会被调用；`ConvertToCDRM`/`RemoveDocumentID`/`RemoveVersionID` 同样不写。
- `GetEmbeddedFontData()` 只返回字体名字符串数组，没有字节。
- 字符串解密后注意括号/反斜杠转义；二进制用 3 位八进制。
- 校验顺序：先 `qpdf --check`，再 `pdfinfo` 页数/加密位，再 `pdftoppm` 全页，再 `pdftotext`/PDFium 字符框；poppler 缺 `Adobe-GB1` CMap 会报 “Missing language pack”，属提示，MuPDF/PDFium 正常。
- 传输用 2 MB 分块直传（试过 worker 内 `deflate-raw` 整包压缩，实测更慢已回退）；落盘后再 qpdf 逐流压缩。输出先用未压缩明文流（便于核对），最后 `qpdf --recompress-flate --object-streams=generate` 压回 55.7 MB；不要反过来。

## 13. 脚本化批量工具（tool/）

- 入口 `tool/decrypt_batch.py`（66 行）：自动杀旧实例、离屏启动、轮询 CDRM 文档、CDP 取流、qpdf 重压缩、写标题、页数/加密位/抽文校验；失败即报错。
- 用法：`tool/.venv/Scripts/python.exe tool/decrypt_batch.py --force a.pdf b.pdf`；已有 `*_decrypted.pdf` 默认跳过；改了 `tool/edit/` 后加 `--pack`（需要 Node）。
- **自包含**：`tool/` 内含客户端、wasm、`bin/qpdf`、`bin/poppler`；脚本全部用绝对路径调工具，PATH 只有 `C:\Windows\System32` 也能跑，目标机无需安装 KXReader。
- 已验证：在剥离 PATH 的环境下对 200 页书完整跑通（60 s，校验 200 页）。
- 关键坑：websocket-client 默认发 `Origin: http://127.0.0.1:9333`，Chromium 会 403，必须 `suppress_origin=True` 或加 `--remote-allow-origins=*`。
- 校验 `Encrypted:` 行有多个空格，不能用 `'Encrypted: no' in text` 判等。
- 输出命名固定 `<stem>_decrypted.pdf`，与源同目录。

## 9. 限制

- 解密依赖 `cws-wkreader.sciencereading.cn` 在线可访问；权限记录 2026-12-26 到期，接口若收紧（登录/设备绑定）需重取 token 或逆向 `LoadCDRM` 包络。
- （历史）§5/§7 的栅格页 + 198 页隐形文本方案已被 §12 的对象级解密取代；栅格只用于显示列表重建实验。
- 现行输出是原字体、原内容流，文本层来自原书 OCR，含错字，与视觉无关。
- 本记录只覆盖该文件与该版本客户端（1.1.3 / GSDK 2025.2.0.16160）。

## 14. 便携 EXE（KXDecrypt，最终形态）

- 产物 `dist/`：KXDecrypt.exe（46 KB，winexe）+ 精简 KXReader + qpdf/poppler，268 MB，整目录可拷，Win10 1809+/11 x64（.NET 4.8 内置），不装客户端/Python/Node。
- 双击进界面（拖拽、队列、1%–100% 整体进度、逐条日志、停止、覆盖、输出目录）；带参数即命令行。转换主链与校验同旧版。
- 进度语义：文件数均分 100%，文件内 打开1→5 / 导出5→90 / 压缩90→97（按 .tmp 增长流式）/ 校验100，跨文件单调。
- KXReader 全程隐藏：`--kx-hidden`（main.js 跳过 show、skipTaskbar、backgroundThrottling:false）。
- 图标：源 `kxdecrypt-icon.{png,svg,eps}` 保持 RGBA 透明，不合成白底；`tool/src/app.ico` 由 PNG 生成 16–256，`/win32icon` 嵌入；窗体构造 `Icon.ExtractAssociatedIcon` 自取（否则落回系统默认）。换图后 `ie4uinit.exe -show` 刷缓存。
- 构建 `tool/build.cmd`（csc + 组包 + asar pack，失败重试）；改 `edit/` 后必须重跑。
- 裁剪：locales 只留 zh-CN/en-US；删 swiftshader/vulkan/d3dcompiler/libEGL/libGLESv2（配 `--disable-gpu`）；删 stamps、spell-checker；poppler 只留 pdftotext 及依赖 DLL。
- 实例：端口有可用文档则复用不关；否则全部关掉再启（单实例锁）。输出 `.part`→`.tmp`→校验后改名。
- 文本串编码：ASCII 走 `(...)`，其余 `<feff+UTF-16BE>`；3 位八进制会截断 UTF-16 码点（书签乱码根因）。
- 坑：`cmd /c` 内层 `\"` 无效，shell 一律 System32 绝对路径；PATHEXT/PATH 被裁剪时裸 taskkill 找不到。
- 坑：VS Code 打开过 app.asar 会锁文件，build.cmd 的 del+重试可过，锁死就关编辑器。
- 坑：CDP 接收必须迭代；事件包递归会 StackOverflow 且不执行 finally。
- 坑：目标页加载中导航会掐断 WS，取数据用 `EvalR`（重连重试）。
- 坑：没有 `[STAThread]`/`Application.OleRequired()` 时 `AllowDrop=true` 抛 “DragDrop 注册失败”；拖拽放 `OnLoad` 之后。
- 坑：界面传相对路径要先 `Path.GetFullPath`，子进程工作目录是 `KXReader\`。
- 坑：p994 头是 JSON 字符串，页面侧先 `JSON.parse` 再回传 `pc`；p994 分支曾有合并丢失，靠 `p===995` 兜底不易察觉，改动后确认 `p===994` 存在。
