const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// 保持对window对象的全局引用,避免被垃圾回收
let mainWindow;

// 待打开的 PDF 文件路径（在窗口就绪前可能先收到）
let pendingFilePath = null;
// 防止冷启动时 getInitialFile(pull) 与 sendFileToRenderer(push) 同时返回同一文件导致重复打开
let initialFileDispatched = false;
// 后台导出模式：不显示窗口、不进任务栏
const hidden = process.argv.includes('--kx-hidden');

/**
 * 将 PDF 文件读取后发送到渲染进程
 */
function sendFileToRenderer(filePath) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const buf = fs.readFileSync(filePath);
    // 转换为独立的 ArrayBuffer，避免 Buffer 底层共享内存导致 IPC 传输问题
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const fileName = path.basename(filePath);
    mainWindow.webContents.send('open-pdf-file', { buffer: arrayBuffer, fileName });
    console.log('[文件关联] 已发送文件到渲染进程:', fileName);
  } catch (err) {
    console.error('[文件关联] 读取 PDF 文件失败:', err);
  }
}

// macOS：在 app.ready 之前就必须注册 open-file 事件
// 当用户双击 PDF 或从 Finder 打开时触发
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  console.log('[文件关联] 收到 open-file 事件:', filePath);
  if (mainWindow && !mainWindow.isDestroyed()) {
    // 窗口已就绪，直接发送
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    sendFileToRenderer(filePath);
  } else {
    // 窗口还未创建，先暂存
    pendingFilePath = filePath;
  }
});

// Windows/Linux：从命令行参数获取文件路径
function getArgFilePath() {
  // 打包后 argv[0] 是 exe，argv[1] 是文件；开发时 argv[1] 是 main.js，argv[2+] 是文件
  const args = app.isPackaged ? process.argv.slice(1) : process.argv.slice(2);
  return args.find(a => {
    const ext = a && a.toLowerCase();
    return ext.endsWith('.pdf') || ext.endsWith('.cpdf');
  }) || null;
}

function createWindow() {
  // 创建浏览器窗口
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    title: "KXReader",
    icon: path.join(__dirname, "images/预览大图标.ico"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      webSecurity: false, // 禁用以允许 Worker 加载
      allowRunningInsecureContent: false,
      preload: path.join(__dirname, "preload.js"),
      backgroundThrottling: false,
    },
    backgroundColor: "#ffffff",
    show: false, // 窗口创建后不立即显示,等待内容加载完成
  });

  // 配置会话以允许网络请求
  const session = mainWindow.webContents.session;
  
  // 设置代理绕过规则（可选，但有助于某些网络环境）
  session.setProxy({ proxyBypassRules: '<local>' }).catch(err => {
    console.error('设置代理失败:', err);
  });

  // 加载应用的 index.html
  // mainWindow.loadFile("foxitpdf-new.html");
  mainWindow.loadFile("foxitpdf-tabs.html");

  if (hidden) mainWindow.setSkipTaskbar(true);
  // 当页面准备好后显示窗口（后台导出时不显示）
  mainWindow.once("ready-to-show", () => {
    if (!hidden) mainWindow.show();

    // 窗口就绪后，处理待打开的文件
    // macOS 冷启动时 open-file 早于窗口就绪触发，在此补发
    const fileFromArg = getArgFilePath(); // Windows/Linux
    const fileToOpen = pendingFilePath || fileFromArg;
    if (fileToOpen) {
      pendingFilePath = null;
      // 延迟发送，等待渲染进程完成初始化并注册监听
      // 若渲染端已通过 getInitialFile(pull) 取走文件，则跳过，避免重复打开
      setTimeout(() => { if (!initialFileDispatched) sendFileToRenderer(fileToOpen); }, 800);
    }
  });

  // 打开开发者工具(可选,生产环境可注释掉)
  if (process.env.NODE_ENV === "development") {
    mainWindow.webContents.openDevTools();
  }

    // 创建菜单
      // createMenu();
    // 暂时移除菜单栏
    Menu.setApplicationMenu(null);

  // 拦截网页的 beforeunload 事件,防止网页阻止关闭
  mainWindow.webContents.on("will-prevent-unload", (event) => {
    event.preventDefault();
  });

  // 窗口关闭时的处理
  mainWindow.on("closed", function () {
    mainWindow = null;
  });

  // 处理页面加载错误
  mainWindow.webContents.on(
    "did-fail-load",
    (event, errorCode, errorDescription) => {
      console.error("页面加载失败:", errorCode, errorDescription);
    }
  );

  // 禁用导航到外部链接(安全措施)
  // 注意: will-navigate 只阻止页面导航，不会阻止 fetch/xhr 等网络请求
  mainWindow.webContents.on("will-navigate", (event, url) => {
    // 允许在当前窗口内的导航，但阻止跳转到外部链接
    if (!url.startsWith("file://") && !url.startsWith("devtools://")) {
      event.preventDefault();
      console.log("阻止导航到:", url);
    }
  });

  // 允许打开外部链接（在系统默认浏览器中打开）
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // 允许 https 请求用于版本检查等功能
    if (url.startsWith('https://') || url.startsWith('http://')) {
      require('electron').shell.openExternal(url);
    }
    return { action: 'deny' }; // 阻止在新窗口中打开
  });

  // 禁用页面自动刷新
  mainWindow.webContents.on("before-input-event", (event, input) => {
    // 禁用 F5 和 Ctrl/Cmd+R 刷新快捷键
    if (input.type === "keyDown") {
      if (input.key === "F5" || 
         (input.key === "r" && (input.control || input.meta))) {
        event.preventDefault();
      }
    }
  });
}

// 弹出“关于”信息的统一方法
function showAboutDialog() {
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: '关于科学文库PDF阅读器',
    message: '科学文库 PDF 阅读器',
    detail: '版本: 1.1.3\n© 2025 科学文库',
    buttons: ['确定']
  });
}

function createMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        // {
        //   label: '打开PDF',
        //   accelerator: 'CmdOrCtrl+O',
        //   click: () => {
        //     // 可以添加打开PDF文件的逻辑
        //     dialog.showOpenDialog(mainWindow, {
        //       properties: ['openFile'],
        //       filters: [
        //         { name: 'PDF Files', extensions: ['pdf'] }
        //       ]
        //     }).then(result => {
        //       if (!result.canceled && result.filePaths.length > 0) {
        //         // 处理选中的PDF文件
        //         console.log('选中的文件:', result.filePaths[0]);
        //       }
        //     });
        //   }
        // },
        // { type: 'separator' },
        {
          label: '退出',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            app.quit();
          }
        }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', accelerator: 'CmdOrCtrl+Z', role: 'undo' },
        { label: '重做', accelerator: 'Shift+CmdOrCtrl+Z', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', accelerator: 'CmdOrCtrl+X', role: 'cut' },
        { label: '复制', accelerator: 'CmdOrCtrl+C', role: 'copy' },
        { label: '粘贴', accelerator: 'CmdOrCtrl+V', role: 'paste' },
        { label: '全选', accelerator: 'CmdOrCtrl+A', role: 'selectAll' }
      ]
    },
    {
      label: '查看',
      submenu: [
        { label: '重新加载', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { label: '强制重新加载', accelerator: 'CmdOrCtrl+Shift+R', role: 'forceReload' },
        { type: 'separator' },
        { label: '实际大小', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
        { label: '放大', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: '缩小', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { type: 'separator' },
        { label: '全屏', accelerator: 'F11', role: 'togglefullscreen' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', accelerator: 'CmdOrCtrl+M', role: 'minimize' },
        { label: '关闭', accelerator: 'CmdOrCtrl+W', role: 'close' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '开发者工具',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => {
            mainWindow.webContents.toggleDevTools();
          }
        },
        { type: 'separator' },
        {
          label: '关于',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于科学文库PDF阅读器',
              message: '科学文库 PDF 阅读器',
              detail: '版本: 1\n© 2025 科学文库',
              buttons: ['确定']
            });
          }
        }
      ]
    }
    // {
    //   label: '帮助',
    //   click: () => {
    //     showAboutDialog();
    //   }
    // }
  ];

  // macOS 特殊菜单处理
  if (process.platform === 'darwin') {
    template.unshift({
      label: app.name,
      submenu: [
        { label: '关于 ' + app.name, role: 'about' },
        { type: 'separator' },
        { label: '服务', role: 'services' },
        { type: 'separator' },
        { label: '隐藏 ' + app.name, accelerator: 'Command+H', role: 'hide' },
        { label: '隐藏其他', accelerator: 'Command+Alt+H', role: 'hideOthers' },
        { label: '显示全部', role: 'unhide' },
        { type: 'separator' },
        { label: '退出', accelerator: 'Command+Q', click: () => { app.quit(); } }
      ]
    });
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// 渲染进程请求初始文件（冷启动场景的补充手段）
ipcMain.handle('get-initial-file', () => {
  const fileFromArg = getArgFilePath(); // Windows/Linux
  const filePath = pendingFilePath || fileFromArg;
  if (!filePath) return null;
  try {
    const buf = fs.readFileSync(filePath);
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const fileName = path.basename(filePath);
    pendingFilePath = null;
    initialFileDispatched = true; // 标记已通过 pull 分发，阻止 push 重复打开
    console.log('[文件关联] get-initial-file 返回:', fileName);
    return { buffer: arrayBuffer, fileName };
  } catch (err) {
    console.error('[文件关联] get-initial-file 读取失败:', err);
    return null;
  }
});

// ── 单实例锁：Windows/Linux 拖拽快捷方式（app 已开）时转发给现有窗口 ──────
// macOS 通过 open-file 事件处理，不需要单实例锁
if (process.platform !== 'darwin') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    // 已有实例在运行，直接退出（现有实例会收到 second-instance 事件）
    app.quit();
  } else {
    app.on('second-instance', (event, commandLine) => {
      // 用户拖拽 PDF 到快捷方式时，第二个实例的 argv 传入此处
      const filePath = commandLine.find(a => {
          const ext = a && a.toLowerCase();
          return ext.endsWith('.pdf') || ext.endsWith('.cpdf');
        });
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        if (filePath) {
          console.log('[单实例] 收到第二实例文件:', filePath);
          sendFileToRenderer(filePath);
        }
      }
    });
  }
}
// ────────────────────────────────────────────────────────────────────────────

// Electron 初始化完成后创建窗口
app.whenReady().then(() => {
  createWindow();

  // macOS 特定行为:点击dock图标时重新创建窗口
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 当所有窗口关闭时退出应用(macOS除外)
app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// 应用即将退出时的清理工作
app.on('will-quit', () => {
  // 可以在这里添加清理逻辑
  console.log('应用即将退出');
});

// 错误处理
process.on('uncaughtException', (error) => {
  console.error('未捕获的异常:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('未处理的Promise拒绝:', reason);
});
