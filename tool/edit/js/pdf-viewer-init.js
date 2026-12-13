/**
 * PDF查看器初始化脚本
 * 从AESCode隐藏字段获取加密数据并初始化PDF查看器
 */

function clearDocumentTitle() {
  var titleElement = document.querySelector(".pdf-header-left .title");
  if (titleElement) {
    titleElement.textContent = "科学文库PDF阅读器";
    console.log("已还原header文档名为默认值");
  }
}

// 多标签页管理器
var TabManager = {
  tabs: [],
  activeTabId: null,
  pdfDocs: {}, // 存储每个标签页的PDF文档实例
  pendingOpens: [],
  pdfuiReady: false,
  showDocLimitModal: function() {
    if (document.getElementById('doc-limit-modal')) return;
    var overlay = document.createElement('div');
    overlay.id = 'doc-limit-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;z-index:9999;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:10px;padding:24px 28px;max-width:360px;width:90%;box-shadow:0 12px 40px rgba(0,0,0,0.18);font-family:PingFang SC,Microsoft YaHei,sans-serif;color:#1f2d3d;';
    var title = document.createElement('div');
    title.textContent = '提示';
    title.style.cssText = 'font-size:18px;font-weight:600;margin-bottom:12px;';
    var msg = document.createElement('div');
    msg.textContent = '同时打开文档数达到上限，最多同时打开5个，请关闭部分文档后再打开。';
    msg.style.cssText = 'font-size:14px;line-height:20px;margin-bottom:18px;';
    var btn = document.createElement('button');
    btn.textContent = '我知道了';
    btn.style.cssText = 'padding:10px 18px;border:none;border-radius:6px;background:#2d72d2;color:#fff;font-size:14px;cursor:pointer;';
    btn.onclick = function() { overlay.remove(); };
    overlay.addEventListener('click', function(e) { if (e.target === overlay) overlay.remove(); });
    box.appendChild(title);
    box.appendChild(msg);
    box.appendChild(btn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  },
  generateSourceId: function(file) {
    if (!file) return '';
    if (typeof file === 'string') {
      // URL: use full URL as unique identifier
      return file;
    }
    // File object: use path (Electron) or webkitRelativePath or fallback to name+size+modified
    var path = file.path || file.webkitRelativePath || '';
    var name = file.name || 'unknown';
    var size = typeof file.size === 'number' ? file.size : 0;
    var modified = typeof file.lastModified === 'number' ? file.lastModified : 0;
    // Include path to differentiate same-named files from different directories
    return (path || name) + '__' + size + '__' + modified;
  },
  findTabBySourceId: function(sourceId) {
    if (!sourceId) return null;
    return this.tabs.find(function(tab) {
      return tab.sourceId === sourceId;
    }) || null;
  },
  
  init: function(pdfui) {
    console.log('[TabManager] 开始初始化');
    this.pdfui = pdfui;
    this.container = document.getElementById('multiple-tabs-container');
    console.log('[TabManager] 容器元素:', !!this.container);
    var self = this;
    if (this.container) {
      this.container.style.display = 'none';
    }
    
    // 初始化第一个标签页（即使容器不存在也要初始化数据）
    this.tabs.push({
      id: 'main',
      title: '新标签页',
      closable: false
    });
    this.activeTabId = 'main';
    console.log('[TabManager] 初始化完成, tabs:', this.tabs.length, 'activeTabId:', this.activeTabId);
    
    // 如果容器存在，立即渲染
    if (this.container) {
      this.renderTabs();
    } else {
      // 容器不存在，等待DOM加载后渲染
      console.log('[TabManager] 容器不存在，等待DOM加载');
      setTimeout(function() {
        self.container = document.getElementById('multiple-tabs-container');
        if (self.container) {
          self.container.style.display = 'none';
          console.log('[TabManager] 延迟渲染标签页');
          self.renderTabs();
        } else {
          console.warn('[TabManager] 延迟后仍未找到容器');
        }
      }, 500);
    }
  },
  
  // 显示标签页容器
  show: function() {
    var container = document.getElementById('multiple-tabs-container');
    if (container && this.hasOpenDocuments()) {
      container.style.display = 'flex';
    }
  },
  
  // 隐藏标签页容器
  hide: function(force) {
    var container = document.getElementById('multiple-tabs-container');
    if (container && (force || !this.hasOpenDocuments())) {
      container.style.display = 'none';
    }
  },

  hasOpenDocuments: function() {
    var self = this;
    return this.tabs.some(function(tab) {
      return !!tab.file || !!self.pdfDocs[tab.id];
    });
  },
  
  // 添加新标签页
  addTab: function(file, filename) {
    console.log('[TabManager] 添加新标签页:', filename);
    console.log('[TabManager] 添加前标签页数量:', this.tabs.length);
    console.log('[TabManager] 添加前标签页列表:', this.tabs.map(function(t) { return t.title; }));

    var sourceId = this.generateSourceId(file);
    var existedTab = this.findTabBySourceId(sourceId);
    if (existedTab) {
      console.log('[TabManager] 已存在相同文档，切换到已有标签页:', existedTab.title);
      existedTab.file = file;
      if (filename && existedTab.title !== filename) {
        existedTab.title = filename;
        this.renderTabs();
      }
      this.switchTab(existedTab.id);
      return;
    }

    var openCount = this.tabs.filter(function(t) { return t.id !== 'main'; }).length;
    if (openCount >= 5) {
      this.showDocLimitModal();
      return;
    }
    
    var tabId = 'tab-' + Date.now();
    var tab = {
      id: tabId,
      title: filename || '新文档',
      closable: true,
      file: file,
      sourceId: sourceId
    };
    
    this.tabs.push(tab);
    console.log('[TabManager] 添加后标签页数量:', this.tabs.length);
    console.log('[TabManager] 添加后标签页列表:', this.tabs.map(function(t) { return t.title; }));
    this.renderTabs();
    this.show();
    this.switchTab(tabId);
  },
  
  // 切换标签页
  switchTab: function(tabId) {
    if (this.activeTabId === tabId) {
      console.log('[TabManager] 已经是当前标签页，无需切换');
      return;
    }
    
    console.log('[TabManager] 切换标签页:', this.activeTabId, '->', tabId);
    var self = this;
    var tab = this.tabs.find(function(t) { return t.id === tabId; });
    
    if (!tab) {
      console.error('[TabManager] 未找到目标标签页:', tabId);
      return;
    }
    
    // 先更新activeTabId和UI
    this.activeTabId = tabId;
    this.renderTabs();
    
    // 如果该标签页有文件引用，重新打开
    if (tab.file) {
      console.log('[TabManager] 重新打开文档:', tab.title);
      this.pdfui.close().then(function() {
        if (typeof tab.file === 'string') {
          // URL方式打开
          self.pdfui.openPDFByHttpRangeRequest({
            range: { url: tab.file }
          }, { fileName: tab.title }).catch(function(err) {
            console.error('[TabManager] 打开URL文件失败:', err);
          });
        } else {
          // File对象方式打开
          self.pdfui.openPDFByFile(tab.file).catch(function(err) {
            console.error('[TabManager] 打开File对象失败:', err);
          });
        }
      }).catch(function(err) {
        console.error('[TabManager] 关闭当前文档失败:', err);
      });
    } else {
      console.warn('[TabManager] 标签页没有文件引用，无法打开');
    }
  },
  
  // 关闭标签页
  closeTab: function(tabId) {
    var tabIndex = this.tabs.findIndex(function(t) { return t.id === tabId; });
    if (tabIndex === -1) return;

    if (tabId === 'main') {
      delete this.pdfDocs['main'];
      this.resetMainTabState({ skipRender: true });

      var nextTab = this.tabs.find(function(t) { return t.id !== 'main' && t.file; });
      if (nextTab && this.activeTabId === 'main') {
        this.switchTab(nextTab.id);
        return;
      }

      if (!this.hasOpenDocuments()) {
        if (this.pdfui && typeof this.pdfui.close === 'function') {
          this.pdfui.close().catch(function(err) {
            console.error('[TabManager] 关闭文档失败:', err);
          });
        }
        this.onAllTabsClosed();
      } else {
        this.renderTabs();
      }
      return;
    }

    this.tabs.splice(tabIndex, 1);
    delete this.pdfDocs[tabId];

    if (this.activeTabId === tabId) {
      var newIndex = Math.max(0, tabIndex - 1);
      var fallbackTab = this.tabs[newIndex];
      if (fallbackTab) {
        this.switchTab(fallbackTab.id);
      }
    } else {
      this.renderTabs();
    }

    if (!this.hasOpenDocuments()) {
      this.onAllTabsClosed();
    }
  },
  
  // 渲染标签页
  renderTabs: function() {
    console.log('[TabManager] 开始渲染标签页');
    var container = document.getElementById('multiple-tabs-container');
    console.log('[TabManager] 直接获取容器:', !!container);
    console.log('[TabManager] this.container存在:', !!this.container);
    console.log('[TabManager] 标签页数量:', this.tabs.length);
    console.log('[TabManager] 标签页列表:', this.tabs.map(function(t) { return {id: t.id, title: t.title}; }));
    
    // 使用直接获取的容器，而不是 this.container
    if (!container) {
      console.error('[TabManager] 标签页容器不存在！');
      return;
    }
    
    var self = this;
    container.innerHTML = '';
    var renderedCount = 0;
    
    this.tabs.forEach(function(tab) {
      var skipPlaceholder = tab.id === 'main' && !tab.file && !self.pdfDocs['main'];
      if (skipPlaceholder) {
        console.log('[TabManager] 跳过空主标签页渲染');
        return;
      }
      console.log('[TabManager] 渲染标签页:', tab.title, '是否激活:', tab.id === self.activeTabId);
      var tabEl = document.createElement('div');
      tabEl.className = 'tab-item' + (tab.id === self.activeTabId ? ' active' : '');
      tabEl.setAttribute('data-tab-id', tab.id);
      
      var title = document.createElement('span');
      title.className = 'tab-title';
      title.textContent = tab.title;
      title.title = tab.title;
      
      var closeBtn = document.createElement('span');
      closeBtn.className = 'tab-close';
      closeBtn.textContent = '×';
      closeBtn.style.display = tab.closable ? 'block' : 'none';
      
      closeBtn.onclick = function(e) {
        e.stopPropagation();
        self.closeTab(tab.id);
      };
      
      tabEl.onclick = function() {
        self.switchTab(tab.id);
      };
      
      tabEl.appendChild(title);
      tabEl.appendChild(closeBtn);
      container.appendChild(tabEl);
      renderedCount++;
      console.log('[TabManager] 标签页已添加到DOM:', tab.title);
    });
    
    console.log('[TabManager] 渲染完成，容器子元素数量:', container.children.length);
    if (renderedCount === 0) {
      this.hide(true);
    } else {
      this.show();
    }
  },
  
  // 更新主标签页标题
  updateMainTab: function(title) {
    var mainTab = this.tabs.find(function(t) { return t.id === 'main'; });
    if (mainTab) {
      mainTab.title = title;
      mainTab.closable = true;
      this.renderTabs();
      this.show();
    }
  },

  resetMainTabState: function(options) {
    var opts = options || {};
    var mainTab = this.tabs.find(function(t) { return t.id === 'main'; });
    if (!mainTab) return;
    mainTab.file = null;
    mainTab.sourceId = null;
    mainTab.title = '新标签页';
    mainTab.closable = false;
    if (!opts.skipRender) {
      this.renderTabs();
    }
  },

  onAllTabsClosed: function() {
    var self = this;
    if (this.pdfui && typeof this.pdfui.close === 'function') {
      this.pdfui.close().catch(function(err) {
        console.error('[TabManager] 关闭所有文档时出错:', err);
      });
    }
    this.activeTabId = null;
    this.pdfDocs = {};
    this.hide(true);
    if (typeof window.showOpenfile === 'function') {
      window.showOpenfile();
    }
    clearDocumentTitle();
  }
};

// 外层多 iframe 模式标记
var isInIframe = (function() {
  try { return window.parent && window.parent !== window; } catch (e) { return false; }
})();
var currentTabId = (function() {
  try { return (window.frameElement && window.frameElement.getAttribute('tab-id')) || 'main'; }
  catch (e) { return 'main'; }
})();

var pdfui = null;
var pendingOpenQueue = [];
var pdfuiReady = false;
function enqueueOpenMessage(data) {
  pendingOpenQueue.push(data);
}
function flushOpenQueue() {
  if (!pdfuiReady || !pdfui) return;
  while (pendingOpenQueue.length) {
    var msg = pendingOpenQueue.shift();
    if (msg.action === 'open-url-file' && msg.url) {
      pdfui.openPDFByHttpRangeRequest({ range: { url: msg.url } }, { fileName: msg.filename || '' });
    }
    if (msg.action === 'open-local-file' && msg.file) {
      pdfui.openPDFByFile(msg.file);
    }
  }
}
function handleOpenMessage(data) {
  if (!data || typeof data !== 'object') return;
  if (data.action !== 'open-url-file' && data.action !== 'open-local-file') return;
  if (!pdfuiReady || !pdfui) {
    enqueueOpenMessage(data);
    return;
  }
  if (data.action === 'open-url-file' && data.url) {
    pdfui.openPDFByHttpRangeRequest({ range: { url: data.url } }, { fileName: data.filename || '' });
  }
  if (data.action === 'open-local-file' && data.file) {
    pdfui.openPDFByFile(data.file);
  }
}
function markPdfuiReady() {
  if (pdfuiReady) return;
  pdfuiReady = true;
  flushOpenQueue();
  if (isInIframe && window.parent) {
    window.parent.postMessage({ action: 'viewer-ready', tabId: currentTabId }, '*');
  }
}

// 主初始化函数
function initPDFViewer() {
  "use strict";

  // 工具函数：请求数据
  function requestData(type, url, responseType, body) {
    return new Promise(function (res, rej) {
      var xmlHttp = new XMLHttpRequest();
      xmlHttp.open(type, url);
      // 设置防缓存头部
      xmlHttp.setRequestHeader(
        "Cache-Control",
        "no-cache, no-store, must-revalidate"
      );
      xmlHttp.setRequestHeader("Pragma", "no-cache");
      xmlHttp.setRequestHeader("Expires", "0");
      xmlHttp.setRequestHeader("Foxit-App-Name", "Creader_client");
      xmlHttp.responseType = responseType || "arraybuffer";
      var formData = new FormData();
      if (body) {
        for (var key in body) {
          if (body[key] instanceof Blob) {
            formData.append(key, body[key], key);
          } else {
            formData.append(key, body[key]);
          }
        }
      }
      xmlHttp.onloadend = function (e) {
        var status = xmlHttp.status;
        if ((status >= 200 && status < 300) || status === 304) {
          res(xmlHttp.response);
        } else {
          res("Sign server is not available.");
        }
      };

      xmlHttp.send(body ? formData : null);
    });
  }

  // 主设置函数
  async function setup(template) {
    // 获取 openfile 元素
    var openfileElement = document.querySelector(".openfile");

    // 初始化时显示
    if (openfileElement) {
      openfileElement.style.display = "none";
    }

    // 提供显示方法
    window.showOpenfile = function () {
      // 复位"滚动隐藏 header"逻辑改动过的布局：
      // 该逻辑会把 #pdf-ui 的 top 改成 0，若不还原，.openfile 会整体上移 32px，
      // 与主页 tab 的 .home-screen（top:32px）错位。
      try {
        var pdfUiEl = document.getElementById("pdf-ui");
        if (pdfUiEl) {
          var isMobileUI = document.body.classList.contains("fv__ui-mobile");
          // 复位需瞬时完成：#pdf-ui 自带 transition:top .3s，
          // 否则"重新打开"界面出现时会有一次 32px 的滑动动画。
          var prevTransition = pdfUiEl.style.transition;
          pdfUiEl.style.transition = "none";
          pdfUiEl.style.top = isMobileUI ? "0" : "32px";
          void pdfUiEl.offsetHeight; // 强制回流，确保 transition:none 先生效
          requestAnimationFrame(function () {
            pdfUiEl.style.transition = prevTransition || "";
          });
        }
        var headerEl = document.querySelector(".pdf-header");
        if (headerEl) {
          headerEl.style.transform = "translateY(0)";
          headerEl.style.opacity = "1";
        }
      } catch (e) {
        /* 忽略：仅做布局复位 */
      }
      // 置顶显示：SDK 会把模板实例化后的 .fv__ui-webpdf 追加到 #pdf-ui 的**末尾**
      // （在 .openfile 之后），而 SDK 左侧栏 .fv__ui-sidebar 的 z-index 同为 999，
      // 同层级时后者按 DOM 顺序胜出 → 侧边栏会盖在"重新打开"界面之上。
      // 因此每次显示时把 .openfile 挪到父容器最后，保证它压住 SDK 侧边栏/工具栏。
      try {
        var parentEl = openfileElement && openfileElement.parentElement;
        if (parentEl && parentEl.lastElementChild !== openfileElement) {
          parentEl.appendChild(openfileElement);
        }
      } catch (e) {
        /* 忽略：挪动失败不影响功能 */
      }
      if (openfileElement) {
        openfileElement.style.display = "flex";
      }
      console.log("openfile 区域已显示");
    };

    // 提供隐藏方法
    window.hideOpenfile = function () {
      if (openfileElement) {
        openfileElement.style.display = "none";
      }
      console.log("openfile 区域已隐藏");
    };

    console.log("开始创建PDFViewer实例");
    var PDFUI = UIExtension.PDFUI;
    var Events = UIExtension.PDFViewCtrl.Events;
    var isMobile = UIExtension.PDFViewCtrl.DeviceInfo.isMobile;

    // 创建自定义 ViewerUI 类
    class CustomViewerUI extends PDFViewCtrl.viewerui.TinyViewerUI {
      loading(coverOn) {
        var loadingDiv = document.createElement("div");
        loadingDiv.className = "custom-loading-wrapper"; // 添加类名用于识别
        loadingDiv.style.cssText =
          "position:absolute;top:0;left:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;z-index:9999;background:#f6f6f9;";

        var loadingImage = document.createElement("div");
        loadingImage.style.cssText =
          "width:240px;height:240px;background-image:url(images/logo-loading.gif);background-size:contain;background-repeat:no-repeat;background-position:center;";

        loadingDiv.appendChild(loadingImage);
        coverOn.appendChild(loadingDiv);

        return function () {
          if (loadingDiv && loadingDiv.parentNode) {
            loadingDiv.parentNode.removeChild(loadingDiv);
          }
        };
      }
    }

    var currPage = 0;
    var allAnnotations = "";

    // 标记是否是本地上传的文件，避免服务器数据覆盖
    var isLocalFile = false;

    // 记录页面加载开始时间（用于计算阅读时长）
    var pageLoadStartTime = Math.floor(Date.now() / 1000); // 秒级时间戳
    console.log("页面加载开始时间:", pageLoadStartTime);

    var PCAppearance = PDFViewCtrl.shared.createClass(
      {
        constructor: function () {
          // CONSTRUCTOR
        },
        getLayoutTemplate: function () {
          var template = document.querySelector(
            "[role=pc-layout-template-container]"
          );
          return template.innerHTML;
        },
        getDefaultFragments: function () {
          return [
            {
              target: "open-local-file",
              config: {
                callback: class CustomOpenLocalFileController
                  extends UIExtension.controllers.OpenLocalFileController
                {
                  async handle(file) {
                    const doc = await window.pdfui.getCurrentPDFDoc();
                    if (isInIframe && doc) {
                      // 已有文档，通知父页面创建新标签
                      window.parent.postMessage(
                        {
                          action: "open-local-file",
                          tabId: currentTabId,
                          file: file,
                          filename: file.name,
                        },
                        "*"
                      );
                      return Promise.resolve();
                    }
                    return super.handle(file);
                  }
                },
              },
            },
            {
              target: "open-from-url",
              config: {
                callback: class CustomOpenRemoteFileController
                  extends UIExtension.controllers.OpenRemoteFileController
                {
                  async handle() {
                    if (this.component && this.component.parent) {
                      this.component.parent.deactive();
                    }
                    const doc = await window.pdfui.getCurrentPDFDoc();
                    if (isInIframe && doc) {
                      return window.pdfui
                        .prompt(
                          "",
                          "toolbar.buttons.openFromUrlPrompt",
                          "toolbar.buttons.openFromUrl",
                          null,
                          true
                        )
                        .then(function (url) {
                          if (!url) return;
                          const filename = decodeURIComponent(
                            new URL(url).pathname.replace(/^.*\//, "")
                          );
                          window.parent.postMessage(
                            {
                              action: "open-url-file",
                              tabId: currentTabId,
                              url: url,
                              filename: filename,
                            },
                            "*"
                          );
                        });
                    }
                    return super.handle();
                  }
                },
              },
            },
          ];
        },
      },
      UIExtension.appearances.Appearance
    );

    var customViewerUI = new CustomViewerUI();
    // 注册自定义目录树组件（必须在创建 PDFUI 之前）
    if (window.CustomTocTree && window.CustomTocTree.register) {
      window.CustomTocTree.register();
      window.CustomTocTree.injectStyles();
    }

    // 简单的PC/手机端分离配置
    var basePath =
      window.location.href.substring(0, window.location.href.lastIndexOf("/")) +
      "/";
    console.log("基础路径:", basePath);

    // 复用外层 pdfui 变量以便消息监听队列处理
    var pdfui;
    if (isMobile) {
      console.log("手机端: 使用原生配置");
      pdfui = window.pdfui = new PDFUI({
        viewerOptions: {
          libPath: basePath + "lib",
          // viewerUI: customViewerUI,  
          jr: {
            workerPath: basePath + "lib/",
            enginePath: basePath + "lib/jr-engine/gsdk",
            fontPath: basePath + "external/brotli",
            licenseSN: window.licenseSN,
            licenseKey: window.licenseKey,
            brotli: {
              core: false,
            },
          },
          customs: {
            // closeDocBefore: function () {
            //   return confirm("Close the current document?");
            // },
            PageCustomRender: (function () {
              function CustomPageCustomRender(eCustom, pdfPageRender) {
                this.eCustom = eCustom;
                this.pdfPageRender = pdfPageRender;
                // self.eCustom.append(divElement);${noPermissionPage}
              }
              CustomPageCustomRender.prototype.render = function () {
                var self = this;
                return self.pdfPageRender.getPDFPage().then(function (page) {
                  console.log("开始执行自定义渲染逻辑");
                  const divElement = document.createElement("div");
                  divElement.id = "noPerm_1";
                  divElement.style.zIndex = "999";
                  divElement.style.position = "absolute";
                  divElement.style.top = "50%";
                  divElement.style.left = "50%";
                  divElement.style.transform = "translate(-50%, -50%)";
                  divElement.style.fontSize = "24px";
                  divElement.style.textAlign = "center";
                  //让div全覆盖
                  divElement.style.width = "100%";
                  divElement.style.height = "100%";
                  divElement.style.display = "flex";
                  divElement.style.flexDirection = "column";
                  divElement.style.alignItems = "center";
                  divElement.style.justifyContent = "center";
                  divElement.style.background = "white";

                  // divElement.textContent = '11212121212121'
                  const imgElement = document.createElement("img");
                  imgElement.src = "images/wrapper.png";

                  var noPerm2 = document.createElement("div");
                  noPerm2.id = "noPerm_2";
                  noPerm2.style.margin = "16px 0";
                  noPerm2.textContent = "试读结束！";

                  var noPerm3 = document.createElement("div");
                  noPerm3.id = "noPerm_2";
                  noPerm3.style.fontSize = "14px";
                  noPerm3.style.color = "#999";
                  noPerm3.textContent =
                    "您可以向所在的机构荐购或订阅该书所属学科辑";

                  divElement.appendChild(imgElement);
                  divElement.appendChild(noPerm2);
                  divElement.appendChild(noPerm3);
                  currPage = page.getIndex() + 1;
                  console.log("当前页码:", currPage);
                  console.log("可阅读范围的起始页码为:", ucompetenceStart);
                  console.log("可阅读范围的最大页码为:", ucompetenceEnd);

                  if (
                    currPage < ucompetenceStart ||
                    currPage > ucompetenceEnd
                  ) {
                    //指定页面阅读可读
                    if (!self.eCustom.querySelector("#noPerm_1")) {
                      //这种返回false的方式会导致第一页没法渲染
                      console.log("开始渲染", self.eCustom);
                      self.eCustom.append(divElement);
                      if (page.getIndex() == 0) {
                        return true;
                      }
                    }
                    return false;
                  }
                  return true;
                });
              };
              CustomPageCustomRender.prototype.destroy = function () {
                console.log("渲染失败");
                this.eCustom.innerHTML = "";
              };
              return CustomPageCustomRender;
            })(),
            ScrollWrap: PDFViewCtrl.CustomScrollWrap,
          },
        },
        renderTo: "#pdf-ui",
        appearance: UIExtension.appearances.adaptive, // 手机端使用自适应
        template: template, // 手机端使用传入的模板
        addons: basePath + "lib/uix-addons/allInOne.mobile.js",
      });

      if (!isInIframe) {
        TabManager.init(pdfui);
      }
      markPdfuiReady();
    } else {
      console.log("PC端: 使用定制化配置");
      var basePath =
        window.location.href.substring(
          0,
          window.location.href.lastIndexOf("/")
        ) + "/";
      console.log("基础路径:", basePath);
      pdfui = window.pdfui = new PDFUI({
        viewerOptions: {
          // viewerUI: customViewerUI,
          libPath: basePath + "lib",
          jr: {
            workerPath: basePath + "lib/",
            enginePath: basePath + "lib/jr-engine/gsdk",
            fontPath: basePath + "external/brotli",
            licenseSN: window.licenseSN,
            licenseKey: window.licenseKey,
            brotli: {
              core: false,
            },
          },
          customs: {
            // closeDocBefore: function () {
            //   return confirm("Close the current document?");
            // },
            PageCustomRender: (function () {
              function CustomPageCustomRender(eCustom, pdfPageRender) {
                this.eCustom = eCustom;
                this.pdfPageRender = pdfPageRender;
                // self.eCustom.append(divElement);${noPermissionPage}
              }
              CustomPageCustomRender.prototype.render = function () {
                var self = this;
                return self.pdfPageRender.getPDFPage().then(function (page) {
                  console.log("开始执行自定义渲染逻辑");

                  // 获取当前缩放比例
                  var zoom = self.pdfPageRender.getScale();
                  console.log("PC端 当前缩放比例:", zoom);

                  const divElement = document.createElement("div");
                  divElement.id = "noPerm_1";
                  divElement.className = "custom-overlay";
                  divElement.style.zIndex = "999";
                  divElement.style.position = "absolute";
                  divElement.style.top = "50%";
                  divElement.style.left = "50%";
                  divElement.style.transform = "translate(-50%, -50%)";
                  divElement.style.fontSize = "24px";
                  divElement.style.textAlign = "center";
                  //让div全覆盖
                  divElement.style.width = "100%";
                  divElement.style.height = "100%";
                  divElement.style.display = "flex";
                  divElement.style.flexDirection = "column";
                  divElement.style.alignItems = "center";
                  divElement.style.justifyContent = "center";
                  divElement.style.background = "white";

                  // divElement.textContent = '11212121212121'
                  const imgElement = document.createElement("img");
                  imgElement.src = "./images/wrapper.png";
                  imgElement.style.width = 200 * zoom + "px";
                  imgElement.style.height = 200 * zoom + "px";
                  imgElement.style.objectFit = "contain";

                  var noPerm2 = document.createElement("div");
                  noPerm2.id = "noPerm_2";
                  noPerm2.style.margin = 16 * zoom + "px 0";
                  noPerm2.style.fontSize = 24 * zoom + "px";
                  noPerm2.style.fontWeight = "bold";
                  noPerm2.textContent = "试读结束！";

                  var noPerm3 = document.createElement("div");
                  noPerm3.id = "noPerm_3";
                  noPerm3.style.fontSize = 14 * zoom + "px";
                  noPerm3.style.color = "#999";
                  noPerm3.textContent =
                    "您可以向所在的机构荐购或订阅该书所属学科辑";

                  divElement.appendChild(imgElement);
                  divElement.appendChild(noPerm2);
                  divElement.appendChild(noPerm3);
                  currPage = page.getIndex() + 1;
                  console.log("当前页码:", currPage);
                  console.log("可阅读范围的起始页码为:", ucompetenceStart);
                  console.log("可阅读范围的最大页码为:", ucompetenceEnd);

                  if (
                    currPage < ucompetenceStart ||
                    currPage > ucompetenceEnd
                  ) {
                    //指定页面阅读可读
                    // 每次渲染都清空旧元素，用新的缩放值重新创建
                    var existingOverlay =
                      self.eCustom.querySelector("#noPerm_1");
                    if (existingOverlay) {
                      existingOverlay.remove();
                    }
                    console.log("PC端-渲染覆盖层，缩放:", zoom);
                    self.eCustom.append(divElement);
                    if (page.getIndex() == 0) {
                      return true;
                    }
                    return false;
                  }
                  return true;
                });
              };
              CustomPageCustomRender.prototype.destroy = function () {
                console.log("渲染失败");
                this.eCustom.innerHTML = "";
              };
              return CustomPageCustomRender;
            })(),
            ScrollWrap: PDFViewCtrl.CustomScrollWrap,
          },
        },
        renderTo: "#pdf-ui",
        appearance: PCAppearance, // PC端使用自定义appearance
        fragments: fragmentsConfig, // PC端使用自定义fragments
        addons: basePath + "lib/uix-addons/allInOne.js",
      });

      if (!isInIframe) {
        TabManager.init(pdfui);
      }
      markPdfuiReady();
    }

    // 封装工具栏按钮控制函数
    async function controlToolbarButtons(pdfui, enable) {
      try {
        let groupList = await pdfui.getComponentByName(
          "home-toolbar-group-list"
        );
        let xBTN = await groupList.querySelectorAll("@xbutton");
        let rBTN = await groupList.querySelectorAll("@ribbon-button");
        let dropdown = await groupList.querySelectorAll("@dropdown");

        // 处理xbutton类型按钮
        xBTN.forEach(function (btn) {
          if (enable) {
            btn.enable();
          } else {
            btn.disable();
          }
        });
        // 处理ribbon-button类型按钮
        rBTN.forEach(function (btn) {
          if (enable) {
            btn.enable();
          } else {
            btn.disable();
          }
        });
        // 处理dropdown类型按钮
        dropdown.forEach(function (btn) {
          if (enable) {
            btn.enable();
          } else {
            btn.disable();
          }
        });
      } catch (error) {
        console.error("控制工具栏按钮时出错:", error);
      }
    }

    console.log("PDFUI 已创建，fragments 配置已应用");
    pdfui.addUIEventListener(
      UIExtension.UIEvents.initializationCompleted,
      async function () {
        // window.showOpenfile();
        await controlToolbarButtons(pdfui, false);
      }
    );

    var isDragOpenFile = false;

    let cpdfInfoObj = {};
    // if (decryptedData && decryptedData.ret === 0) {
    //   cpdfInfoObj = decryptedData.data;
    // } else {
    //   alert("获取文档权限失败，请稍后重试！");
    // }
    // console.log("远程解密结果:", cpdfInfoObj);

    // 提取图书信息
    var pageNum = cpdfInfoObj.pageNum || 0;
    var bookId = cpdfInfoObj.bookId || "";
    var userId = cpdfInfoObj.userId || "";
    // var loginName = cpdfInfoObj.loginName;
    // var roleId = cpdfInfoObj.roleId;
    var sumPage = cpdfInfoObj.sumPage || 99999999;
    // var timeStamp = cpdfInfoObj.timeStamp;
    var username = cpdfInfoObj.loginName || "未登录";
    var docname = cpdfInfoObj.docname || "科学文库PDF阅读器";

    console.log("用户名:", username);
    console.log("文档名:", docname);
    // console.log("用户角色ID:", roleId);
    // const downloadButton = await pdfui.getComponentByName(
    //   "download-file-button"
    // );
    // if (roleId == "pay") {
    //   downloadButton.show();
    // } else {
    //   downloadButton.hide();
    // }

    // 更新header中的文档名和用户名显示
    function updateHeaderInfo() {
      // 更新文档名 - 如果是本地文件，不覆盖
      // var titleElement = document.querySelector(".pdf-header-left .title");
      // if (titleElement && !isLocalFile) {
      //   titleElement.textContent = docname;
      //   console.log("已更新文档名:", docname);
      // } else if (isLocalFile) {
      //   console.log("跳过更新文档名（本地文件已设置）");
      // }

      // 更新用户名
      var loginElement = document.querySelector(".pdf-header-login");
      if (loginElement) {
        loginElement.textContent = username;
        console.log("已更新用户名:", username);
      }
    }

    // 立即尝试更新一次
    setTimeout(updateHeaderInfo, 100);

    // 绑定返回按钮事件
    function bindHeaderEvents() {
      var backBtn = document.getElementById("header-back-btn");
      if (backBtn) {
        backBtn.addEventListener("click", handleBackButtonClick);
        console.log("返回按钮事件已绑定");
      } else {
        console.warn("未找到返回按钮元素");
      }
    }

    // 返回按钮点击处理函数
    function handleBackButtonClick() {
      console.log("返回按钮被点击");

      // 获取当前URL
      var currentUrl = window.location.href;
      console.log("当前URL:", currentUrl);

      // 提取基础路径（去掉文件名和参数）
      var urlParts = currentUrl.split("/");
      urlParts.pop(); // 移除最后一个部分（文件名和参数）
      var basePath = urlParts.join("/");

      // 构建返回URL
      var returnUrl = basePath + "/show.do?id=" + bookId;
      console.log("返回URL:", returnUrl);

      // 跳转
      window.location.href = returnUrl;
    }

    // 立即绑定事件
    // setTimeout(bindHeaderEvents, 100);

    // 监听滚动控制 header 显示/隐藏
    async function initHeaderScrollControl() {
      try {
        var header = document.querySelector(".pdf-header");
        if (!header) {
          console.warn("未找到 header 元素");
          return;
        }

        // 尝试多种方式查找滚动容器
        var scrollElement = null;

        // 方法1: 通过 API 获取
        try {
          var pdfviewer = await pdfui.getPDFViewer();
          var scrollWrap = pdfviewer.getScrollWrap();
          if (scrollWrap && scrollWrap.element) {
            scrollElement = scrollWrap.element;
            console.log("方法1成功: 通过 API 获取滚动容器");
          }
        } catch (e) {
          console.log("方法1失败:", e.message);
        }

        // 方法2: 直接查找常见的滚动容器类名
        if (!scrollElement) {
          var selectors = [
            ".fv__ui-pdf-container",
            ".fv__ui-viewer-container",
            ".fv__ui-page-container",
            '[class*="scroll"]',
            '[class*="container"][class*="pdf"]',
          ];

          for (var i = 0; i < selectors.length; i++) {
            var el = document.querySelector(selectors[i]);
            if (el && el.scrollHeight > el.clientHeight) {
              scrollElement = el;
              console.log("方法2成功: 找到滚动容器", selectors[i]);
              break;
            }
          }
        }

        // 方法3: 查找 #pdf-ui 下所有可滚动元素
        if (!scrollElement) {
          var pdfUi = document.querySelector("#pdf-ui");
          if (pdfUi) {
            var allElements = pdfUi.querySelectorAll("*");
            for (var i = 0; i < allElements.length; i++) {
              var el = allElements[i];
              if (el.scrollHeight > el.clientHeight + 50) {
                scrollElement = el;
                console.log("方法3成功: 找到可滚动元素", el.className);
                break;
              }
            }
          }
        }

        if (!scrollElement) {
          console.warn("未找到滚动容器元素");
          return;
        }

        console.log("开始监听滚动事件以控制 header 显示/隐藏");
        console.log(
          "滚动容器:",
          scrollElement.className || scrollElement.tagName
        );

        var isHeaderVisible = true;
        var scrollThreshold = 10;
        var pdfUiContainer = document.querySelector("#pdf-ui");
        var isInitialLoad = true; // 标记是否为初次加载

        function handleScroll() {
          var scrollTop = scrollElement.scrollTop;

          if (scrollTop <= scrollThreshold) {
            if (!isHeaderVisible) {
              header.style.transform = "translateY(0)";
              header.style.opacity = "1";
              // PDF容器恢复原位置
              if (pdfUiContainer) {
                pdfUiContainer.style.top = "32px";
              }
              isHeaderVisible = true;
              console.log("显示 header（滚动到顶部）");
            }
          } else {
            // 初次加载时不隐藏 header
            if (isHeaderVisible && !isInitialLoad) {
              header.style.transform = "translateY(-100%)";
              header.style.opacity = "0";
              // PDF容器向上移动填充空间
              if (pdfUiContainer) {
                pdfUiContainer.style.top = "0";
              }
              isHeaderVisible = false;
              console.log("隐藏 header（滚动离开顶部）");
            }
          }
        }

        scrollElement.addEventListener("scroll", handleScroll);

        // 监听第一次滚动，取消初始加载标记
        scrollElement.addEventListener("scroll", function removeInitialFlag() {
          if (isInitialLoad) {
            isInitialLoad = false;
            console.log("初始加载完成，启用 header 自动隐藏功能");
          }
          scrollElement.removeEventListener("scroll", removeInitialFlag);
        });

        handleScroll();
      } catch (error) {
        console.error("初始化滚动监听失败:", error);
      }
    }

    // 处理可阅读范围
    var ucompetenceStart, ucompetenceEnd;
    // if (cpdfInfoObj.ucompetence == 0) {
    //   ucompetenceStart = 1;
    //   ucompetenceEnd = sumPage;
    // } else {
    //   var ucompetenceRange = cpdfInfoObj.ucompetence.split("-");
    //   ucompetenceStart =
    //     parseInt(ucompetenceRange[0]) == 0
    //       ? 1
    //       : parseInt(ucompetenceRange[0]);
    //   ucompetenceEnd = parseInt(ucompetenceRange[1]);
    // }

    var pdfDoc = null;
    var cdrmOption = {
      appID: cpdfInfoObj.cAppID,
      userToken: cpdfInfoObj.access_token,
      contentKey: "123C4CC686B38F9C5913881B237F339E",
      encrptType: 1,
      hasPermission: true,
    };

    // API域名：优先从cDocID中提取，回退到配置文件或默认值
    var cpdfApiDomain = (window.KXWK_CONFIG && window.KXWK_CONFIG.domains && window.KXWK_CONFIG.domains.cpdfApi) || 'https://cws-wkreader.sciencereading.cn';

    // 全屏事件监听
    pdfui.addUIEventListener("fullscreenchange", function (isFullscreen) {
      if (isFullscreen) {
        document.body.classList.add("fv__pdfui-fullscreen-mode");
      } else {
        document.body.classList.remove("fv__pdfui-fullscreen-mode");
      }
    });

    // 初始化自定义功能
    initCustomSearch(pdfui);
    initCustomBookmark(pdfui);

    // 初始化自定义目录功能
    if (window.CustomTocTree && window.CustomTocTree.init) {
      window.CustomTocTree.init(pdfui);
    }

    // Loading 层管理
    function openLoadingLayer() {
      return pdfui
        .getRootComponent()
        .then(function (root) {
          return root.getComponentByName("pdf-viewer");
        })
        .then(function (viewerComponent) {
          var closeFunction = customViewerUI.loading(viewerComponent.element);
          return {
            close: closeFunction,
          };
        });
    }

    var loadingComponentPromise;
    var openFileError = null;
    var passwordErrorCode = PDFViewCtrl.PDF.constant.Error_Code.password;

    function startLoading() {
      if (openFileError && openFileError.error === passwordErrorCode) return;
      if (loadingComponentPromise) {
        loadingComponentPromise = loadingComponentPromise
          .then(function (component) {
            component.close();
          })
          .then(openLoadingLayer);
      } else {
        loadingComponentPromise = openLoadingLayer();
      }
    }

    // 文件打开事件监听
    pdfui.addViewerEventListener(Events.beforeOpenFile, startLoading);

    pdfui.addViewerEventListener(Events.openFileSuccess, async function (doc) {
      await controlToolbarButtons(pdfui, true);
      openFileError = null;
      loadingComponentPromise.then(function (component) {
        component.close();
      });

      console.log("[openFileSuccess] 文档打开成功，等待渲染完成");

      // 保存文档引用，但不更新UI（在renderFileSuccess中更新）
      var activeTabId = TabManager.activeTabId;
      if (activeTabId) {
        TabManager.pdfDocs[activeTabId] = doc;
        console.log("[openFileSuccess] 保存文档引用到标签页:", activeTabId);
      }

      // 嵌入 iframe 时通知父页面更新标题
      if (isInIframe && window.parent) {
        try {
          var fname = await doc.getFileName();
          window.parent.postMessage(
            {
              action: "open-file-success",
              tabId: currentTabId,
              fileName: fname,
            },
            "*"
          );
        } catch (e) {}
      }
    });

    pdfui.addViewerEventListener(Events.openFileFailed, async function (data) {
      console.error("打开文件失败:", data);

      openFileError = data;
      if (openFileError && openFileError.error === passwordErrorCode) return;
      loadingComponentPromise.then(function (component) {
        component.close();
      });

      if (data && data.error === 32) {
        var appID = "";
        var get_contentKey = "";
        var onlineDate = "";
        var cDocID = await data.pdfDoc.getDocURI();
        // 从cDocID中提取API域名
        try {
          if (cDocID) { cpdfApiDomain = new URL(cDocID).origin; }
        } catch(e) {}
        console.log("cDocID:111", cDocID);
        var appInfo = await requestData(
          "post",
          cpdfApiDomain + "/cpdfapi/server/client-id",
          "json",
          {
            "access-token": "",
            productName: "Web_Client",
          }
        );
        if (appInfo && appInfo.ret === 0) {
          appID = appInfo.data[0].appId;
        }
        var docPermission = await requestData(
          "get",
          cpdfApiDomain + "/cpdfapi/v1/documents/drm/permission?" +
            "cDocID=" +
            cDocID +
            "&access-token=",
          "json"
        );
        console.log("docPermission:", docPermission);
        var expirationTimestamp = 0;
        if (docPermission && docPermission.ret === 0) {
          var originalDate = docPermission.data[0].onlineDuration || "";
          if (originalDate) {
            // 直接转换为时间戳（毫秒），加上8小时（8 * 60 * 60 * 1000毫秒）
            expirationTimestamp =
              Math.floor(new Date(originalDate).getTime() / 1000) + 8 * 60 * 60;
            console.log("原始过期时间:", originalDate);
            console.log("过期时间戳（已加8小时）:", expirationTimestamp);
          }
        }

        // 获取服务器当前时间
        var serverTime = 0;
        var serverInfo = await requestData(
          "get",
          cpdfApiDomain + "/cpdfapi/v2/documents/science-server-info",
          "json"
        );
        if (serverInfo && serverInfo.ret === 0) {
          serverTime = serverInfo.data.serverTime;
          console.log("服务器当前时间戳:", serverTime);
        }

        // 比较时间戳
        if (
          expirationTimestamp > 0 &&
          serverTime > 0 &&
          serverTime > expirationTimestamp
        ) {
          return pdfui.confirm("当前文档已过期，请重新下载。");
        }

        var cpdfInfo = await requestData(
          "get",
          cpdfApiDomain + "/cpdfapi/v1/documents/drm?" +
            "cDocID=" +
            cDocID +
            "&cAppID=" +
            appID +
            "&access-token=" +
            "",
          "json"
        );
        if (cpdfInfo && cpdfInfo.ret === 0) {
          get_contentKey = cpdfInfo.data[0].contentKey;
        }

        pdfui
          .reopenPDFDoc(data.pdfDoc, {
            cdrm: {
              appID: appID,
              userToken: "",
              contentKey: get_contentKey,
              encrptType: 1,
              hasPermission: true,
            },
          })
          .catch(function (e) {
            console.log("reopenError:", e);
          });
      } else {
        window.showOpenfile();
      }
    });

    pdfui.addViewerEventListener(
      Events.renderFileSuccess,
      async function (data) {
        console.log("[renderFileSuccess] 事件触发，开始处理");
        try {
          pdfDoc = data;

          window.hideOpenfile();

          loadingComponentPromise.then(function (component) {
            component.close();
          });

          // 更新标签页标题和UI
          console.log("[renderFileSuccess] 文档渲染成功");
          var activeTabId = TabManager.activeTabId;

          // 容错：如果activeTabId为空，重置为main
          if (!activeTabId && TabManager.tabs.length > 0) {
            activeTabId = "main";
            TabManager.activeTabId = "main";
            console.log("[renderFileSuccess] activeTabId为空，重置为main");
          }

          console.log("[renderFileSuccess] 当前活动标签页ID:", activeTabId);
          if (isInIframe && window.parent) {
            try {
              var fname2 = await data.getFileName();
              window.parent.postMessage(
                {
                  action: "open-file-success",
                  tabId: currentTabId,
                  fileName: fname2,
                },
                "*"
              );
            } catch (e) {}
          }
          if (activeTabId && data) {
            var activeTab = TabManager.tabs.find(function (t) {
              return t.id === activeTabId;
            });
            console.log(
              "[renderFileSuccess] 找到活动标签页:",
              activeTab ? activeTab.title : "null"
            );
            if (activeTab) {
              var fileName = await data.getFileName();
              if (!fileName && activeTab.file && activeTab.file.name) {
                fileName = activeTab.file.name;
                console.log(
                  "[renderFileSuccess] 使用标签页缓存的文件名作为回退:",
                  fileName
                );
              }
              console.log("[renderFileSuccess] 获取文档名:", fileName);
              if (fileName) {
                console.log(
                  "[renderFileSuccess] 更新标签页标题:",
                  activeTab.title,
                  "->",
                  fileName
                );
                activeTab.title = fileName;
                activeTab.closable = true;
                console.log(
                  "[renderFileSuccess] 标签页更新完成, closable:",
                  activeTab.closable
                );
                TabManager.renderTabs();
                TabManager.show();
              }
            }
          }

          pdfui.setEraserSize(25);

          if (pageNum > 1 && pageNum < sumPage) {
            console.log("跳转到页码:", Number(pageNum) - 1);
            pdfui.goToPage(Number(pageNum) - 1);
          } else {
            console.log("跳转到第一页");
            setTimeout(async function () {
              await pdfui.goToPage(0);
            }, 500);
            // await pdfui.goToPage(0);
          }

          // 阻止侧边栏右键菜单
          setTimeout(function () {
            var sidebar = document.querySelector(".fv__ui-sidebar");
            if (sidebar) {
              sidebar.addEventListener(
                "contextmenu",
                function (e) {
                  if (e.target.closest(".fv__ui-sidebar")) {
                    e.preventDefault();
                    e.stopPropagation();
                    return false;
                  }
                },
                true
              );
            }
          }, 1000);

          // 再次更新header信息（确保元素已渲染）
          setTimeout(updateHeaderInfo, 500);

          // 初始化滚动监听控制 header 显示/隐藏
          // setTimeout(function () {
          //   initHeaderScrollControl();
          // }, 1500);

          // 添加注释按钮事件监听
          var saveAnnotBtn = document.getElementById("saveAnnot");
          var delAnnotBtn = document.getElementById("delAnnot");

          if (saveAnnotBtn) {
            saveAnnotBtn.addEventListener("click", function () {
              sendAnnot(0);
            });
          }

          if (delAnnotBtn) {
            delAnnotBtn.addEventListener("click", function () {
              deleteAnnotsOnCurPage("ink");
            });
          }
        } catch (error) {
          console.error("[renderFileSuccess] 处理过程中出错:", error);
        }
      }
    );

    // 注释事件监听
    pdfui.eventEmitter.on(
      PDF.constant.DataEvents.annotationAdded,
      (annotations) => {
        if (annotations[0].info.title != annotations[0].info.subject) {
          annotations[0].setTitle(annotations[0].info.subject);
        }
      }
    );

    pdfui.eventEmitter.on(
      PDF.constant.DataEvents.annotationUpdated,
      (annots, PDFPage, AnnotUpdatedType) => {
        if (annots[0].info.title != annots[0].info.subject) {
          annots[0].setTitle(annots[0].info.subject);
        }
      }
    );
    setTimeout(function () {
      var titleElement = document.querySelector(".pdf-header-left .title");
      if (titleElement) {
        titleElement.textContent = "科学文库PDF阅读器";
      }
    }, 100);
    pdfui.eventEmitter.on(
      PDFViewCtrl.constants.ViewerEvents.beforeLoadPDFDoc,
      (type, ...args) => {
        //console.log(type,args);//memory http
        isLocalFile = type == "memory" ? true : false;
        // console.log("isLocalFile:", isLocalFile, args);
        if (isLocalFile && !isDragOpenFile) {
          docname = args[0].name;
        }
        isDragOpenFile = false;
      }
    );

    // 文件打开成功后获取注释
    pdfui.eventEmitter.on(
      PDFViewCtrl.constants.ViewerEvents.openFileSuccess,
      async function (pdfDocInstance) {
        await controlToolbarButtons(pdfui, true);
        console.log("文件打开成功，准备获取注释", pdfDocInstance);
        var getDocName = await pdfDocInstance.getFileName();
        console.log("当前文档名:", getDocName);

        // 更新header中的文档名（仅针对SDK打开的文档，不影响本地上传的文件）
        if (getDocName) {
          var titleElement = document.querySelector(".pdf-header-left .title");
          if (titleElement) {
            // 去除文件扩展名（.pdf, .cpdf等）
            // var displayName = getDocName.replace(/\.(pdf|cpdf)$/i, '');
            titleElement.textContent = getDocName;
            console.log("已更新SDK打开的文档名:", getDocName);
          }
        }
        if (isLocalFile && !isDragOpenFile) {
          var forms = pdfDocInstance.getPDFForm();
          try {
            var field = await forms.getField("HiddenInfo");
            //说明是出版社提供下载的文件，文件实际内容内嵌在附件中
          } catch (e) {
            console.log(e);
            return;
          }
          var value = await field.getValue();
          // console.log(value)
          //将value按,分割,依次为contentKey、access_token、cAppID、expire_time
          var contentKey = value.split(",")[0];
          var access_token = value.split(",")[1];
          var cAppID = value.split(",")[2];
          var expire_time = value.split(",")[3];

          //获取服务器时间，不允许读取浏览器缓存，每次都重新获取服务器的最新时间，判断expire_time是否过期
          var myHeaders = new Headers();
          myHeaders.append("User-Agent", "Apifox/1.0.0 (https://apifox.com)");
          myHeaders.append("Accept", "*/*");
          myHeaders.append("Host", cpdfApiDomain.replace(/^https?:\/\//, ''));
          myHeaders.append("Connection", "keep-alive");
          myHeaders.append("Cookie", "al=en-US");

          var requestOptions = {
            method: "GET",
            headers: myHeaders,
            redirect: "follow",
          };

          var serverInfo = await requestData(
            "get",
            cpdfApiDomain + "/cpdfapi/v2/documents/science-server-info",
            "json",
            requestOptions
          );
          // console.log(serverInfo)
          var serverTime = 0;
          if (serverInfo && serverInfo.ret === 0) {
            serverTime = serverInfo.data.serverTime;
          }

          if (serverTime > expire_time) {
            // console.log("服务器时间大于过期时间")
            // await pdfui.close()
            return pdfui.confirm("当前文档已过期，请前往图书详情页重新下载。");
          } else {
            // console.log("服务器时间小于等于过期时间");
            startLoading();

            ucompetenceEnd = 99999999999999;

            cdrmOption = {
              cdrm: {
                appID: cAppID,
                userToken: access_token,
                contentKey: contentKey,
                encrptType: 1,
                hasPermission: true, // default: true
              },
            };
            const res = await pdfDocInstance.getEmbeddedFileNames();

            var fs = await pdfDocInstance.getFileSpecStreamByName(res[0]);
            await pdfui.openPDFByFile(new Blob(fs), cdrmOption);
          }
        }

        // getAnnotations();
        // 从服务器获取用户保存的注释并显示
        setTimeout(function () {
          getAnnot();
        }, 1000); // 延迟1秒确保PDF完全加载
      }
    );

    // 获取文档中的注释
    async function getAnnotations() {
      try {
        var pdfDocInstance = await pdfui.getCurrentPDFDoc();
        allAnnotations = await pdfDocInstance.exportAnnotsToJSON();
      } catch (error) {
        console.error("Error getting annotations:", error);
      }
    }

    // 删除当前页的注释
    async function deleteAnnotsOnCurPage(annotType) {
      var pdfviewer = await pdfui.getPDFViewer();
      var docRender = pdfviewer.getPDFDocRender();
      var curPageIndex = docRender.getCurrentPageIndex();
      var pdfdoc = pdfviewer.getCurrentPDFDoc();
      var curPage = await pdfdoc.getPageByIndex(curPageIndex);

      curPage.getAnnots().then((annots) => {
        if (annots.length === 0) return;
        if (annotType === "all") {
          curPage.removeAllAnnot();
        } else {
          annots.forEach((annot) => {
            if (annot.getType() === annotType) {
              curPage.removeAnnotByObjectNumber(annot.getObjectNumber());
            }
          });
        }
      });
    }

    // 保存注释到服务器
    async function sendAnnot(tp) {
      try {
        var pdfDocInstance = await pdfui.getCurrentPDFDoc();
        allAnnotations = await pdfDocInstance.exportAnnotsToJSON();
      } catch (error) {
        console.error("Error getting annotations:", error);
      }
      console.log("准备发送注释数据:", allAnnotations);
      if (allAnnotations != "" && allAnnotations != null) {
        var xhr = new XMLHttpRequest();
        // 使用相对路径,通过Nginx代理访问,避免CORS
        xhr.open("POST", "/shop/book/Booksimple/saveUserAnnot.do");
        // 请求数据类型：application/x-www-form-urlencoded
        xhr.setRequestHeader(
          "Content-Type",
          "application/x-www-form-urlencoded"
        );

        // 详细的请求日志
        console.log("=== 保存注释请求 ===");
        console.log("userId:", userId);
        console.log("bookId:", bookId);
        console.log("注释数据长度:", JSON.stringify(allAnnotations).length);

        xhr.onload = function () {
          console.log("响应状态码:", xhr.status);
          console.log("响应内容:", xhr.responseText);

          if (xhr.status === 200) {
            try {
              var data = JSON.parse(xhr.responseText);
              console.log("解析后的数据:", data);
              if (tp == 0) {
                if (data.code == 1) {
                  alert("您未登录，请先登录！");
                  window.open(
                    "https://book.sciencereading.cn/shop/main/Login/ssoLogin.do",
                    "_blank"
                  );
                } else {
                  alert("提交成功！");
                }
              }
            } catch (parseError) {
              console.error("解析响应失败:", parseError);
              console.error("原始响应:", xhr.responseText);
              if (tp == 0) {
                alert("服务器响应解析失败！");
              }
            }
          } else if (xhr.status === 500) {
            console.error("❌ 服务器内部错误 (500)");
            console.error("错误详情:", xhr.responseText);
            if (tp == 0) {
              alert("服务器错误(500)：" + (xhr.responseText || "请联系管理员"));
            }
          } else {
            console.error("❌ 请求失败，状态码:", xhr.status);
            if (tp == 0) {
              alert("注释提交失败，状态码：" + xhr.status);
            }
          }
        };

        xhr.onerror = function () {
          console.error("❌ 网络请求失败");
          if (tp == 0) {
            alert("注释提交失败，请检查网络连接！");
          }
        };

        // 构建表单数据（application/x-www-form-urlencoded格式）
        var formData =
          "userId=" +
          encodeURIComponent(userId) +
          "&bookId=" +
          encodeURIComponent(bookId) +
          "&annot=" +
          encodeURIComponent(JSON.stringify(allAnnotations));

        xhr.send(formData);
      }
    }

    // 将sendAnnot方法暴露为全局方法，供fragments.js调用
    window.sendAnnot = sendAnnot;

    // 保存阅读进度
    async function newSaveReadProcess() {
      if (currPage != null && currPage > 1) {
        // 计算阅读时长（秒）
        var currentTime = Math.floor(Date.now() / 1000);
        var readTime = currentTime - pageLoadStartTime;

        // 使用原生XMLHttpRequest替代jQuery.ajax
        var xhr = new XMLHttpRequest();
        xhr.open("POST", "/shop/book/Booksimple/newSaveReadProcess.do");
        xhr.setRequestHeader(
          "Content-Type",
          "application/x-www-form-urlencoded"
        );

        xhr.onload = function () {
          // 成功回调（原来为空，保持一致）
          console.log("阅读进度保存成功，时长:", readTime, "秒");
        };

        xhr.onerror = function () {
          // 错误回调（原来为空，保持一致）
          console.error("阅读进度保存失败");
        };

        // 构建表单数据
        var formData =
          "userId=" +
          encodeURIComponent(userId) +
          "&bookId=" +
          encodeURIComponent(bookId) +
          "&currPage=" +
          encodeURIComponent(currPage) +
          "&readTime=" +
          encodeURIComponent(readTime);
        xhr.send(formData);
      }
    }

    // 从服务器获取用户保存的注释
    async function getAnnot() {
      if (!userId || !bookId) {
        console.warn("缺少userId或bookId，无法获取注释");
        return;
      }

      var xhr = new XMLHttpRequest();
      // 使用相对路径,通过Nginx代理访问
      var queryParams =
        "userId=" +
        encodeURIComponent(userId) +
        "&bookId=" +
        encodeURIComponent(bookId);

      xhr.open("GET", "/shop/book/Booksimple/getUserAnnots.do?" + queryParams);
      xhr.setRequestHeader("Content-Type", "application/json");

      console.log("=== 获取注释请求 ===");
      console.log("userId:", userId);
      console.log("bookId:", bookId);

      xhr.onload = async function () {
        console.log("获取注释响应状态码:", xhr.status);
        console.log("获取注释响应内容:", xhr.responseText);

        if (xhr.status === 200) {
          try {
            var data = JSON.parse(xhr.responseText);
            console.log("解析后的注释数据:", data);

            // 检查返回的注释数据
            if (data && data !== "") {
              console.log("找到保存的注释，准备导入到PDF");

              // 获取当前PDF文档实例
              var pdfDocInstance = await pdfui.getCurrentPDFDoc();

              // 将JSON格式的注释导入到PDF中
              await pdfDocInstance.importAnnotsFromJSON(data);

              console.log("✅ 注释导入成功");
            } else {
              console.log("未找到保存的注释数据");
            }
          } catch (parseError) {
            console.error("解析或导入注释失败:", parseError);
          }
        } else {
          console.error("❌ 获取注释失败，状态码:", xhr.status);
        }
      };

      xhr.onerror = function () {
        console.error("❌ 获取注释网络请求失败");
      };

      xhr.send();
    }

    // 页面卸载前保存
    function windowBeforeUnload(event) {
      event.returnValue = "你确定要离开这个页面吗？";
      newSaveReadProcess();
      if (allAnnotations != "" && allAnnotations != null) {
        sendAnnot(1);
      }
    }
    window.addEventListener("beforeunload", windowBeforeUnload);

    // 窗口调整大小事件
    window.addEventListener("resize", function (e) {
      pdfui.redraw().catch(function (err) {
        console.log(err);
      });
    });

    // 文件选择功能
    var fileInput = document.getElementById("file-input");
    if (fileInput) {
      fileInput.addEventListener("change", handleFileSelect);
      console.log("文件选择事件已绑定");
    }

    // 页脚"关于KXReader"：与主页 tab 保持一致，点击后由外层打开"关于"弹窗
    var openfileAboutLink = document.getElementById("openfile-about-link");
    if (openfileAboutLink) {
      openfileAboutLink.addEventListener("click", function (e) {
        e.preventDefault();
        if (isInIframe && window.parent) {
          window.parent.postMessage({ action: "show-about", tabId: currentTabId }, "*");
        }
      });
    }

    // 拖拽功能（仅桌面端）
    var isMobile = UIExtension.PDFViewCtrl.DeviceInfo.isMobile;
    // drop-area 以前是唯一的 .drop-area，重构后改用主页风格的 .home-drop
    var dropArea = document.querySelector(".openfile .home-drop");
    var openfileContainer = document.querySelector(".openfile");

    if (!isMobile && dropArea && openfileContainer) {
      console.log("检测到桌面端，启用拖拽功能");

      ["dragenter", "dragover", "dragleave", "drop"].forEach(
        function (eventName) {
          dropArea.addEventListener(eventName, preventDefaults, false);
          openfileContainer.addEventListener(eventName, preventDefaults, false);
        }
      );

      function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
      }

      ["dragenter", "dragover"].forEach(function (eventName) {
        dropArea.addEventListener(
          eventName,
          function () {
            dropArea.classList.add("dragging");
          },
          false
        );
      });

      ["dragleave", "drop"].forEach(function (eventName) {
        dropArea.addEventListener(
          eventName,
          function () {
            dropArea.classList.remove("dragging");
          },
          false
        );
      });

      dropArea.addEventListener("drop", handleDrop, false);
      openfileContainer.addEventListener("drop", handleDrop, false);

      function handleDrop(e) {
        var dt = e.dataTransfer;
        var files = dt.files;

        if (files.length > 0) {
          console.log("拖放文件:", files[0].name);
          var dataTransfer = new DataTransfer();
          dataTransfer.items.add(files[0]);
          fileInput.files = dataTransfer.files;
          handleFileSelect({ target: fileInput });
        }
      }
    }

    function handleFileSelect(evt) {
      console.log("文件选择事件触发");
      var files = evt.target.files;
      if (files.length > 0) {
        var file = files[0];
        console.log(
          "选择的文件:",
          file.name,
          "大小:",
          file.size,
          "类型:",
          file.type
        );

        // 标记为本地文件，防止服务器数据覆盖
        isLocalFile = true;
        docname = file.name;
        console.log("file.name:", docname);
        isDragOpenFile = true;

        // 保存file引用到main标签页
        var mainTab = TabManager.tabs.find(function (t) {
          return t.id === "main";
        });
        if (mainTab) {
          mainTab.file = file;
          mainTab.sourceId = TabManager.generateSourceId(file);
          mainTab.title = file.name || "未命名文档";
          mainTab.isLoaded = false;
          mainTab.closable = true;
          console.log("[handleFileSelect] 保存file引用到main标签页");
          TabManager.renderTabs();
          TabManager.show();
        }
        // 确保activeTabId为main
        if (!TabManager.activeTabId) {
          TabManager.activeTabId = "main";
          console.log("[handleFileSelect] 重置activeTabId为main");
        }

        // 隐藏 openfile 区域
        console.log("开始加载本地文件...");
        window.hideOpenfile();

        // 更新文档名为文件名
        var titleElement = document.querySelector(".pdf-header-left .title");
        if (titleElement) {
          titleElement.textContent = file.name;
          console.log("已更新本地文件名:", file.name);
        }

        (async function openSelectedFile() {
          console.log("开始处理选中的PDF...");
          try {
            if (pdfui && typeof pdfui.getCurrentPDFDoc === "function") {
              var currentDoc = await pdfui
                .getCurrentPDFDoc()
                .catch(function () {
                  return null;
                });
              if (currentDoc) {
                console.log(
                  "[handleFileSelect] 检测到已有文档，先关闭后再打开新文件"
                );
                await pdfui.close();
              }
            }
            await pdfui.openPDFByFile(file);
            console.log("✅ PDF打开成功");
          } catch (error) {
            console.error("❌ PDF打开失败:", error);
            window.showOpenfile();
          }
        })();

        // 清空文件输入，保证再次选择同一文件也能触发 change 事件
        if (evt && evt.target && typeof evt.target.value !== "undefined") {
          evt.target.value = "";
          console.log("[handleFileSelect] 已重置文件输入值");
        } else if (fileInput) {
          fileInput.value = "";
        }
      }
    }
  }

  // 初始化入口 - 简单的PC/手机端分离
  var isMobile = UIExtension.PDFViewCtrl.DeviceInfo.isMobile;
  var basePath =
    window.location.href.substring(0, window.location.href.lastIndexOf("/")) +
    "/";
  var templatePath =
    basePath +
    (isMobile
      ? "tpl/built-in-mobile-layout-template.tpl" // 手机端使用原生模板
      : "tpl/built-in-pc-layout-template.tpl"); // PC端保持现有模板    console.log("设备类型:", isMobile ? "手机端" : "PC端", "- 加载模板:", templatePath);

  fetch(templatePath)
    .then(function (response) {
      console.log("模板响应状态:", response.status);
      return response.text();
    })
    .then(function (templateText) {
      console.log("模板加载成功，长度:", templateText.length);
      setup(templateText);
    })
    .catch(function (error) {
      console.error("加载模板文件失败:", error);
    });

  // iframe 模式下，监听父页面的打开指令
  if (isInIframe) {
    window.addEventListener('message', function(e) {
      var data = e.data;
      handleOpenMessage(data);
    });
  }
}

// 加载 license 和 worker,然后启动 PDF 查看器
(function () {
  var basePath =
    window.location.href.substring(0, window.location.href.lastIndexOf("/")) +
    "/";
  console.log("脚本基础路径:", basePath);

  // 先加载 license-key.js
  var licenseScript = document.createElement("script");
  licenseScript.src = basePath + "lib/license-key.js";
  licenseScript.async = false;

  licenseScript.onload = function () {
    console.log("License key 加载完成");

    // 确保 licenseSN 和 licenseKey 已定义
    if (
      typeof window.licenseSN === "undefined" ||
      typeof window.licenseKey === "undefined"
    ) {
      console.error("License 信息未正确加载");
      return;
    }

    // license 加载完成后再加载 preload-jr-worker.js
    var workerScript = document.createElement("script");
    workerScript.src = basePath + "lib/preload-jr-worker.js";
    workerScript.async = false;

    workerScript.onload = function () {
      console.log("Preload worker 脚本加载完成");
      // 启动 PDF 查看器
      initPDFViewer();
    };

    workerScript.onerror = function () {
      console.error("加载 preload-jr-worker.js 失败");
    };

    document.head.appendChild(workerScript);
  };

  licenseScript.onerror = function () {
    console.error("加载 license-key.js 失败");
  };

  document.head.appendChild(licenseScript);
})();
