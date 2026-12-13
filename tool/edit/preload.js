'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * 通过 contextBridge 向渲染进程暴露安全的 Electron API
 * 用于支持双击 PDF 文件直接用本应用打开
 */
contextBridge.exposeInMainWorld('electronAPI', {
  /**
   * 获取启动时携带的 PDF 文件（双击 PDF 冷启动 app 的场景）
   * 返回 { buffer: ArrayBuffer, fileName: string } 或 null
   */
  getInitialFile: () => ipcRenderer.invoke('get-initial-file'),

  /**
   * 监听 app 运行期间打开的 PDF 文件（app 已在运行时双击 PDF 的场景）
   * callback 接收 { buffer: ArrayBuffer, fileName: string }
   */
  onOpenPdfFile: (callback) => {
    ipcRenderer.on('open-pdf-file', (_event, data) => callback(data));
  }
});
