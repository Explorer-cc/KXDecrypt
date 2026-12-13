/**
 * 自定义目录功能模块
 * 基于 Foxit PDF SDK 的 Tree 组件实现目录列表
 * 将 PDF 文档的书签数据作为目录数据，以树结构展示
 *
 * 功能特性：
 * - 使用 SDK 内置树组件渲染目录
 * - 自动从 PDF 文档读取书签数据作为目录
 * - 支持选中跳转到对应页面
 * - 支持展开/折叠子级目录
 * - 延迟加载模式优化性能
 */

(function () {
  "use strict";

  // 模块内部变量
  let tocTreeInstance = null;
  let tocCurrentPdfui = null;
  let tocCurrentPdfDoc = null;
  let currentPageIndex = -1; // 当前页码
  let pageChangeDebounceTimer = null; // 防抖定时器
  let allBookmarkNodes = []; // 所有书签节点的扁平化数组（用于快速查找）
  let isInitialSyncLocked = false; // 初始同步锁定标志，防止重复同步
  let lastSyncedPageIndex = -1; // 上次同步的页码
  let isUserClickLocked = false; // 用户点击锁定标志，防止点击后被页面同步覆盖
  let isSyncExpanding = false; // 同步展开标志，防止展开父节点时触发页面跳转

  /**
   * 注册自定义目录树组件
   * 必须在创建 PDFUI 实例之前调用
   */
  function registerCustomTocTreeComponent() {
    if (typeof UIExtension === "undefined") {
      console.error("[自定义目录] UIExtension 未加载");
      return false;
    }

    /**
     * 自定义目录树组件类
     * 使用 Tree 组件 API 实现目录列表
     */
    class CustomTocTreeComponent extends UIExtension.SeniorComponentFactory.createSuperClass(
      {
        template: `
                <div class="custom-toc-tree-container" @var.toc_tree="$component">
                    <div class="custom-toc-tree-wrapper" @show="!toc_tree.isLoading && toc_tree.treeData.length > 0">
                        <tree
                            name="custom-toc-tree-instance"
                            selectable="true"
                            @setter.data="toc_tree.treeData"
                            @on.select="toc_tree.handleSelect($args[0])"
                        ></tree>
                    </div>
                    <div class="custom-toc-loading" @show="toc_tree.isLoading">
                        <p>加载中...</p>
                    </div>
                    <div class="custom-toc-empty" @show="!toc_tree.isLoading && toc_tree.treeData.length === 0">
                        <p>暂无目录</p>
                        <p class="custom-toc-empty-hint">该文档没有目录信息</p>
                    </div>
                </div>
            `,
      }
    ) {
      static getName() {
        return "custom-toc-tree";
      }

      // 树组件数据
      treeData = [];

      // 加载状态
      isLoading = false;

      /**
       * 组件挂载完成
       */
      mounted() {
        super.mounted && super.mounted();

        // 保存实例引用
        tocTreeInstance = this;
        tocCurrentPdfui = this.getPDFUI();

        // 自定义树节点外观
        this.customizeTreeNodes();

        // 监听文档打开事件，加载目录数据
        if (tocCurrentPdfui) {
          tocCurrentPdfui.addViewerEventListener(
            UIExtension.PDFViewCtrl.Events.openFileSuccess,
            (pdfDoc) => {
              tocCurrentPdfDoc = pdfDoc;
              this.loadTocFromDocument(pdfDoc);
            }
          );

          // 监听页面变化事件，同步目录选中状态
          // 使用多种事件确保能够捕获页面变化
          tocCurrentPdfui.addViewerEventListener(
            UIExtension.PDFViewCtrl.Events.renderPageSuccess,
            (pageRender) => {
              this.onPageChange(pageRender.index);
            }
          );

          // 额外监听 scroll 事件获取当前页码
          tocCurrentPdfui.getPDFViewer().then((viewer) => {
            // 监听页面索引变化
            viewer.eventEmitter.on("page-number-change", (data) => {
              console.log("[自定义目录] page-number-change 事件:", data);
              if (typeof data === "number") {
                this.onPageChange(data);
              } else if (data && typeof data.pageIndex === "number") {
                this.onPageChange(data.pageIndex);
              } else if (data && typeof data.index === "number") {
                this.onPageChange(data.index);
              }
            });
          });

          // 检查是否已有文档打开，如果有则立即加载目录
          tocCurrentPdfui
            .getPDFViewer()
            .then((viewer) => {
              const pdfDoc = viewer.getCurrentPDFDoc();
              if (pdfDoc) {
                tocCurrentPdfDoc = pdfDoc;
                this.loadTocFromDocument(pdfDoc);
              }
            })
            .catch((err) => {
              console.log("[自定义目录] 获取当前文档失败:", err);
            });
        }

        console.log("[自定义目录] 组件已挂载");
      }

      /**
       * 自定义树节点外观
       */
      customizeTreeNodes() {
        const treeComponent = this.querySelector("tree");
        if (treeComponent && typeof treeComponent.getTree === "function") {
          treeComponent
            .getTree()
            .then((tree) => {
              // 监听创建树节点事件
              tree.on("create-tree-node", (treeNode) => {
                this.decorateTreeNode(treeNode);
              });
            })
            .catch((err) => {
              // 树组件可能尚未完全初始化，延迟重试
              setTimeout(() => this.customizeTreeNodes(), 200);
            });
        }
      }

      /**
       * 装饰单个树节点
       */
      decorateTreeNode(treeNode) {
        if (!treeNode.element) return;

        const wrapper = treeNode.element.querySelector(
          ".fv__ui-tree-node-wrapper"
        );
        if (!wrapper) return;

        // switcher 点击事件已由 Tree 组件自动处理
        const switcher = wrapper.querySelector(".fv__ui-tree-node-switcher");

        // 添加目录图标（如果不存在）
        if (!wrapper.querySelector(".custom-toc-icon")) {
          const icon = document.createElement("span");
          icon.className = "custom-toc-icon";

          // 根据是否有子节点使用不同图标
          const hasChildren = treeNode.children && treeNode.children.length > 0;
          icon.innerHTML = hasChildren
            ? `<svg width="14" height="14" viewBox="0 0 16 16" fill="#666">
                            <path d="M1 2.5A1.5 1.5 0 0 1 2.5 1h3.879a1.5 1.5 0 0 1 1.06.44l1.122 1.12A1.5 1.5 0 0 0 9.62 3H13.5A1.5 1.5 0 0 1 15 4.5v1.384l-7.614 2.03a1.5 1.5 0 0 0-1.118 1.592L7.092 14H2.5A1.5 1.5 0 0 1 1 12.5v-10z"/>
                            <path d="M14.5 6.5H8.032a1.5 1.5 0 0 0-1.461 1.149L5.232 14h8.268A1.5 1.5 0 0 0 15 12.5V8a1.5 1.5 0 0 0-1.5-1.5h-3z"/>
                           </svg>`
            : `<svg width="14" height="14" viewBox="0 0 16 16" fill="#666">
                            <path d="M4 0h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2zm0 1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1H4z"/>
                            <path d="M4.5 10.5A.5.5 0 0 1 5 10h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5zm0-2A.5.5 0 0 1 5 8h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5zm0-2A.5.5 0 0 1 5 6h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5zm0-2A.5.5 0 0 1 5 4h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5z"/>
                           </svg>`;
          wrapper.insertBefore(icon, wrapper.firstChild);
        }

        // 添加页码显示（如果不存在）
        if (!wrapper.querySelector(".custom-toc-page") && treeNode.pageNumber) {
          const pageSpan = document.createElement("span");
          pageSpan.className = "custom-toc-page";
          pageSpan.textContent = treeNode.pageNumber;
          wrapper.appendChild(pageSpan);
        }
      }

      /**
       * 从 PDF 文档加载目录数据
       * 使用 BookmarkDataService API
       */
      async loadTocFromDocument(pdfDoc) {
        this.isLoading = true;
        this.treeData = [];
        this.digest();

        try {
          // 使用 BookmarkDataService API 获取书签数据
          // 注意: getBookmarkDataService() 返回的是 Promise，需要 await
          const bookmarkDataService =
            await tocCurrentPdfui.getBookmarkDataService();

          console.log(
            "[自定义目录] BookmarkDataService 对象:",
            bookmarkDataService
          );

          if (
            bookmarkDataService &&
            typeof bookmarkDataService.getFirstLevelBookmarks === "function"
          ) {
            // 获取第一级书签
            const firstLevelBookmarks =
              await bookmarkDataService.getFirstLevelBookmarks();

            if (firstLevelBookmarks && firstLevelBookmarks.length > 0) {
              console.log(
                "[自定义目录] 获取到第一级书签:",
                firstLevelBookmarks.length,
                "个"
              );

              // 递归转换书签数据为树数据
              this.treeData = await this.convertBookmarksToTreeData(
                bookmarkDataService,
                firstLevelBookmarks
              );
            } else {
              console.log("[自定义目录] 文档没有书签");
            }
          } else {
            console.warn("[自定义目录] 无法获取 BookmarkDataService");
          }

          console.log(
            "[自定义目录] 目录加载完成，共",
            this.countNodes(this.treeData),
            "个节点"
          );
        } catch (error) {
          console.error("[自定义目录] 加载目录失败:", error);
          this.treeData = [];
        }

        this.isLoading = false;
        this.digest();

        // 构建扁平化节点数组，用于页面同步
        allBookmarkNodes = this.flattenNodes(this.treeData);
        console.log(
          "[自定义目录] 构建扁平化节点数组，共",
          allBookmarkNodes.length,
          "个节点"
        );

        // 延迟装饰节点
        setTimeout(() => this.customizeTreeNodes(), 100);

        // PDF 加载完成后，自动打开目录侧边栏并定位到当前页
        if (this.treeData.length > 0) {
          setTimeout(() => this.openSidebarAndSyncToCurrentPage(), 300);
        }
      }

      /**
       * 打开目录侧边栏并同步到当前页
       */
      async openSidebarAndSyncToCurrentPage() {
        console.log("[自定义目录] 开始打开侧边栏...");
        try {
          if (!tocCurrentPdfui) {
            console.log("[自定义目录] tocCurrentPdfui 不存在");
            return;
          }

          // 获取根组件
          const rootComponent = await tocCurrentPdfui.getRootComponent();
          if (!rootComponent) {
            console.log("[自定义目录] rootComponent 不存在");
            return;
          }
          console.log("[自定义目录] 获取到 rootComponent");

          // 获取侧边栏组件
          const sidebarComponent = rootComponent.getComponentByName("sidebar");
          if (!sidebarComponent) {
            console.log("[自定义目录] 未找到 sidebar 组件");
            return;
          }
          console.log("[自定义目录] 获取到 sidebarComponent");

          // 获取目录面板
          const tocPanel =
            sidebarComponent.getComponentByName("custom-toc-panel");
          if (!tocPanel) {
            console.log("[自定义目录] 未找到 custom-toc-panel 面板");
            return;
          }
          console.log("[自定义目录] 获取到 tocPanel");

          // 方法1: 激活面板 (与 custom-search.js 一致)
          if (typeof sidebarComponent.active === "function") {
            sidebarComponent.active(tocPanel);
            console.log("[自定义目录] 已调用 active()");
          }

          // 方法2: 如果侧边栏是折叠的，展开它
          if (typeof sidebarComponent.isCollapsed === "function") {
            const collapsed = sidebarComponent.isCollapsed();
            console.log("[自定义目录] 侧边栏是否折叠:", collapsed);
            if (collapsed && typeof sidebarComponent.expand === "function") {
              sidebarComponent.expand();
              console.log("[自定义目录] 已调用 expand()");
            }
          } else if (typeof sidebarComponent.expand === "function") {
            // 如果没有 isCollapsed 方法，直接尝试展开
            sidebarComponent.expand();
            console.log("[自定义目录] 直接调用 expand()");
          }

          // 方法3: 也尝试 show() 方法 (与 custom-bookmark.js 一致)
          if (typeof sidebarComponent.show === "function") {
            sidebarComponent.show(tocPanel);
            console.log("[自定义目录] 已调用 show()");
          }

          console.log("[自定义目录] 已打开目录侧边栏");

          // 锁定初始同步，防止被其他事件覆盖
          // isInitialSyncLocked = true;

          // 延迟同步到当前页（给树组件时间渲染）
          setTimeout(async () => {
            // 获取当前页码
            const viewer = await tocCurrentPdfui.getPDFViewer();
            const pageIdx = viewer.getCurrentPageIndex
              ? viewer.getCurrentPageIndex()
              : 0;

            console.log("[自定义目录] 初始同步到页码:", pageIdx + 1);

            // 记录初始同步的页码
            lastSyncedPageIndex = pageIdx;
            currentPageIndex = pageIdx;

            // 同步目录到当前页
            this.syncTocWithPage(pageIdx);

            // 1秒后解除锁定
            setTimeout(() => {
              isInitialSyncLocked = false;
              console.log("[自定义目录] 初始同步锁定已解除");
            }, 1000);
          }, 500);
        } catch (err) {
          console.error("[自定义目录] 打开侧边栏失败:", err);
        }
      }

      /**
       * 将 BookmarkData 数组转换为树组件数据格式
       * BookmarkData 属性: id, title, page (optional), hasChild, deep, left, top
       */
      async convertBookmarksToTreeData(bookmarkDataService, bookmarks) {
        const treeNodes = [];

        for (const bookmark of bookmarks) {
          // 创建树节点数据
          // 注意: BookmarkData 的页码属性是 page (可选)
          const pageIndex = bookmark.page !== undefined ? bookmark.page : 0;
          const nodeData = {
            id: "toc_" + bookmark.id,
            bookmarkId: bookmark.id,
            title: bookmark.title || "未命名",
            pageIndex: pageIndex,
            pageNumber: pageIndex + 1,
            isLeaf: !bookmark.hasChild, // 注意: 是 hasChild 不是 hasChildren
            activated: false, // 默认折叠
          };

          // 如果有子节点，递归获取
          if (bookmark.hasChild) {
            try {
              const children = await bookmarkDataService.getBookmarkChildren(
                bookmark.id
              );
              if (children && children.length > 0) {
                nodeData.children = await this.convertBookmarksToTreeData(
                  bookmarkDataService,
                  children
                );
                nodeData.isLeaf = false;
              }
            } catch (err) {
              console.warn("[自定义目录] 获取子书签失败:", err);
            }
          }

          treeNodes.push(nodeData);
        }

        return treeNodes;
      }

      /**
       * 计算节点总数
       */
      countNodes(nodes) {
        let count = 0;
        for (const node of nodes) {
          count++;
          if (node.children) {
            count += this.countNodes(node.children);
          }
        }
        return count;
      }

      /**
       * 将树节点扁平化为数组，按页码排序
       * 用于快速查找当前页对应的书签
       */
      flattenNodes(nodes, result = [], parentPath = []) {
        for (const node of nodes) {
          const nodePath = [...parentPath, node.id];
          result.push({
            id: node.id,
            pageIndex: node.pageIndex,
            title: node.title,
            path: nodePath, // 从根到当前节点的路径
            hasChildren:
              !node.isLeaf && node.children && node.children.length > 0,
          });
          if (node.children && node.children.length > 0) {
            this.flattenNodes(node.children, result, nodePath);
          }
        }
        // 按页码排序
        result.sort((a, b) => a.pageIndex - b.pageIndex);
        return result;
      }

      /**
       * 页面变化处理 - 同步目录选中状态
       */
      onPageChange(pageIndex) {
        // 如果在初始同步锁定期间，忽略页面变化事件
        if (isInitialSyncLocked) {
          console.log(
            "[自定义目录] 初始同步锁定中，忽略页面变化:",
            pageIndex + 1
          );
          return;
        }

        // 如果在用户点击锁定期间，忽略页面变化事件
        if (isUserClickLocked) {
          console.log(
            "[自定义目录] 用户点击锁定中，忽略页面变化:",
            pageIndex + 1
          );
          return;
        }

        // 防抖处理，避免频繁触发
        if (pageChangeDebounceTimer) {
          clearTimeout(pageChangeDebounceTimer);
        }

        pageChangeDebounceTimer = setTimeout(() => {
          this.syncTocWithPage(pageIndex);
        }, 300);
      }

      /**
       * 同步目录与当前页面
       * 找到当前页对应的书签并选中
       */
      syncTocWithPage(pageIndex) {
        // 防止重复同步相同的页码
        if (currentPageIndex === pageIndex) {
          console.log("[自定义目录] 页面未变化，跳过同步:", pageIndex + 1);
          return;
        }

        // 再次检查锁定状态（双重保护）
        if (isUserClickLocked || isInitialSyncLocked) {
          console.log("[自定义目录] 同步被锁定，跳过:", pageIndex + 1);
          return;
        }

        currentPageIndex = pageIndex;

        if (allBookmarkNodes.length === 0) {
          console.log("[自定义目录] 没有书签节点可供同步");
          return;
        }
        console.log("[自定义目录] allBookmarkNodes:", allBookmarkNodes);

        // 找到当前页对应的书签
        // 策略：找到页码 <= 当前页的最后一个书签（已按页码排序）
        let matchedNode = null;
        for (let i = allBookmarkNodes.length - 1; i >= 0; i--) {
          const node = allBookmarkNodes[i];
          if (node.pageIndex <= pageIndex) {
            matchedNode = node;
            break;
          }
        }

        // 如果没找到，使用第一个书签
        if (!matchedNode && allBookmarkNodes.length > 0) {
          matchedNode = allBookmarkNodes[0];
        }

        if (matchedNode) {
          console.log(
            "[自定义目录] 页面同步 - 当前页:",
            pageIndex + 1,
            ", 匹配书签:",
            matchedNode.title,
            ", 书签页:",
            matchedNode.pageIndex + 1
          );
          // shouldNavigate=false 表示仅视觉高亮，不跳转页面
          this.selectAndExpandNode(matchedNode, false);
        }
      }

      /**
       * 选中并展开节点 - 使用 DOM 操作
       * @param {boolean} shouldNavigate - 是否执行页面跳转，默认 true
       */
      async selectAndExpandNode(nodeInfo, shouldNavigate = true) {
        const wrapper = this.element?.querySelector(".custom-toc-tree-wrapper");
        if (!wrapper) {
          console.warn("[自定义目录] 未找到 tree wrapper");
          return;
        }

        // 设置同步展开标志，防止展开父节点时触发页面跳转
        isSyncExpanding = true;
        console.log("[自定义目录] 🔒 开始同步展开，锁定页面跳转");

        try {
          // 构建节点ID到节点数据的映射
          const nodeMap = this.buildNodeMap(this.treeData);

          console.log(
            "[自定义目录] 开始展开路径:",
            nodeInfo.path,
            "目标:",
            nodeInfo.title
          );

          // 先展开路径上的所有父节点（不包括目标节点本身）
          for (let i = 0; i < nodeInfo.path.length - 1; i++) {
            const parentId = nodeInfo.path[i];
            const parentData = nodeMap.get(parentId);
            if (parentData) {
              console.log(
                "[自定义目录] 尝试展开父节点 [" +
                  (i + 1) +
                  "/" +
                  (nodeInfo.path.length - 1) +
                  "]:",
                parentData.title
              );

              // 等待节点出现在 DOM 中（懒加载的节点可能还未渲染）
              let attempts = 0;
              let result = null;
              while (attempts < 15) {
                result = await this.expandNodeByTitle(
                  wrapper,
                  parentData.title
                );
                if (result === null) {
                  // 节点不存在，等待后重试
                  console.log(
                    "[自定义目录] 节点未找到，等待重试 [" +
                      (attempts + 1) +
                      "/15]"
                  );
                  await new Promise((resolve) => setTimeout(resolve, 150));
                  attempts++;
                } else {
                  // 节点找到了（result = true 表示刚展开，false 表示已展开）
                  console.log(
                    "[自定义目录] 父节点展开结果:",
                    result ? "刚展开" : "已展开",
                    parentData.title
                  );
                  break;
                }
              }

              if (result === null) {
                console.warn(
                  "[自定义目录] 父节点展开失败，放弃:",
                  parentData.title
                );
                break; // 无法找到父节点，停止继续
              }

              // 如果刚刚展开了节点，等待子节点渲染
              if (result === true) {
                // 等待 DOM 更新 - 需要等待两个操作：
                // 1. select 激活节点数据（100ms）
                // 2. switcher 展开并渲染子节点（200-300ms）
                console.log("[自定义目录] 等待子节点渲染...");
                await new Promise((resolve) => setTimeout(resolve, 100));
              } else {
                // 节点已经展开，稍等一下确保 DOM 稳定
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
            }
          }

          // 再等待一下确保所有 DOM 都已渲染
          await new Promise((resolve) => setTimeout(resolve, 200));

          // 解除同步展开锁定，允许最终的目标节点选中时跳转页面
          isSyncExpanding = false;
          console.log("[自定义目录] 🔓 解除同步展开锁定，准备选中目标节点");

          // 选中目标节点 - 也需要等待节点出现
          let selectAttempts = 0;
          let selected = false;
          while (selectAttempts < 10 && !selected) {
            // 传递 shouldNavigate 参数
            selected = await this.selectNodeByTitle(
              wrapper,
              nodeInfo.title,
              shouldNavigate
            );
            if (!selected) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              selectAttempts++;
            }
          }

          if (selected) {
            console.log("[自定义目录] 节点选中成功:", nodeInfo.title);
            // 滚动到可视区域
            this.scrollSelectedIntoView(wrapper);
          } else {
            console.warn(
              "[自定义目录] 节点选中失败，尝试次数:",
              selectAttempts
            );
          }
        } catch (err) {
          console.warn("[自定义目录] 选中节点失败:", err);
        } finally {
          // 确保无论成功失败都解除锁定
          isSyncExpanding = false;
          console.log("[自定义目录] 🔓 同步展开完成，解除锁定");
        }
      }

      /**
       * 构建节点ID到节点数据的映射
       */
      buildNodeMap(nodes, map = new Map()) {
        for (const node of nodes) {
          map.set(node.id, node);
          if (node.children) {
            this.buildNodeMap(node.children, map);
          }
        }
        return map;
      }

      /**
       * 获取节点的标题文本
       */
      getNodeTitleText(nodeEl) {
        let titleText = "";

        // 方法1: .fv__ui-tree-node-content-text
        let titleEl = nodeEl.querySelector(".fv__ui-tree-node-content-text");
        if (titleEl) {
          titleText = titleEl.textContent || "";
        }

        // 方法2: .fv__ui-tree-node-content
        if (!titleText) {
          const contentEl = nodeEl.querySelector(".fv__ui-tree-node-content");
          if (contentEl) {
            titleText = contentEl.textContent || "";
          }
        }

        // 方法3: 查找 [class*="content"] 的元素
        if (!titleText) {
          const contentEl = nodeEl.querySelector('[class*="content"]');
          if (contentEl) {
            titleText = contentEl.textContent || "";
          }
        }

        // 方法4: 直接获取节点的 wrapper 内的文本
        if (!titleText) {
          const wrapperEl = nodeEl.querySelector(".fv__ui-tree-node-wrapper");
          if (wrapperEl) {
            titleText = wrapperEl.textContent || "";
          }
        }

        // 方法5: 获取第一层级的直接文本
        if (!titleText) {
          for (const child of nodeEl.children) {
            if (
              child.textContent &&
              !child.classList.contains("fv__ui-tree-node-children")
            ) {
              titleText = child.textContent || "";
              break;
            }
          }
        }

        return this.normalizeText(titleText);
      }

      /**
       * 模拟真实的鼠标点击事件（mousedown + mouseup + click）
       * 某些组件不响应简单的 click()，需要完整的事件序列
       */
      simulateRealClick(element) {
        if (!element) return;

        const rect = element.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const commonOptions = {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: centerX,
          clientY: centerY,
          button: 0,
        };

        // 按顺序触发事件
        element.dispatchEvent(new MouseEvent("mousedown", commonOptions));
        element.dispatchEvent(new MouseEvent("mouseup", commonOptions));
        element.dispatchEvent(new MouseEvent("click", commonOptions));
      }

      /**
       * 检查节点是否需要展开（考虑懒加载的情况）
       * 不仅检查 CSS 类，还检查子节点 DOM 是否真正渲染
       */
      needsExpansion(nodeEl) {
        // 如果有 fv__ui-tree-node-close 类，明确是折叠状态
        if (nodeEl.classList.contains("fv__ui-tree-node-close")) {
          return { needs: true, reason: "has-close-class" };
        }

        // 检查是否有展开按钮（说明应该有子节点）
        const switcher = nodeEl.querySelector(".fv__ui-tree-node-switcher");
        if (!switcher) {
          // 没有展开按钮，说明是叶子节点
          return { needs: false, reason: "no-switcher-leaf" };
        }

        // 检查子节点容器是否存在且有内容
        const childrenContainer = nodeEl.querySelector(
          ".fv__ui-tree-node-children"
        );
        if (!childrenContainer) {
          // 有展开按钮但没有子节点容器，说明子节点还未加载（懒加载问题）
          return { needs: true, reason: "no-children-container" };
        }

        // 检查子节点容器是否有实际的子节点
        const actualChildren = childrenContainer.querySelectorAll(
          ":scope > .fv__ui-tree-node"
        );
        if (actualChildren.length === 0) {
          // 子节点容器存在但是空的，需要触发加载
          return { needs: true, reason: "empty-children-container" };
        }

        // 子节点已经渲染，真正展开了
        return { needs: false, reason: "already-expanded" };
      }

      /**
       * 通过标题展开节点
       * 返回值：true = 成功展开, false = 已展开无需操作, null = 未找到节点
       */
      async expandNodeByTitle(wrapper, title) {
        // 重新获取 wrapper 确保是最新的 DOM
        const freshWrapper = this.element?.querySelector(
          ".custom-toc-tree-wrapper"
        );
        if (!freshWrapper) return null;

        const nodeElements = freshWrapper.querySelectorAll(".fv__ui-tree-node");
        const normalizedTitle = this.normalizeText(title);

        for (const nodeEl of nodeElements) {
          const nodeTitle = this.getNodeTitleText(nodeEl);
          if (nodeTitle === normalizedTitle) {
            // 简化检查：只看是否有 close 类（折叠状态）
            const isClosed = nodeEl.classList.contains(
              "fv__ui-tree-node-close"
            );
            console.log(
              "[自定义目录] 展开检查 -",
              title,
              ":",
              isClosed ? "折叠" : "展开"
            );

            if (isClosed) {
              // 节点是折叠状态，需要展开
              // 关键修复：必须先选中节点，激活 Tree 组件加载子节点数据
              const contentWrapper = nodeEl.querySelector(
                ".fv__ui-tree-node-content-wrapper"
              );
              const switcher = nodeEl.querySelector(
                ".fv__ui-tree-node-switcher"
              );

              if (contentWrapper && switcher) {
                console.log(
                  "[自定义目录] 展开节点 - 步骤1: 选中节点激活数据:",
                  title
                );

                // 先点击内容包装区，触发 Tree 组件的 select 事件
                // 这会让 Tree 组件将该节点的 children 加载到内部状态
                contentWrapper.click();

                // 等待 Tree 组件完成内部状态更新
                await new Promise((resolve) => setTimeout(resolve, 100));

                console.log(
                  "[自定义目录] 展开节点 - 步骤2: 点击 switcher 展开:",
                  title
                );
                // 现在点击 switcher 展开节点
                switcher.click();

                return true;
              }
            }
            // 已经是展开状态，返回 false 表示找到但无需操作
            console.log("[自定义目录] 节点已展开:", title);
            return false;
          }
        }
        // 返回 null 表示未找到节点
        console.log(
          "[自定义目录] 未找到要展开的节点:",
          title,
          "当前 DOM 节点数:",
          nodeElements.length
        );
        return null;
      }

      /**
       * 通过标题选中节点
       * @param {boolean} shouldNavigate - 是否执行页面跳转，默认 true
       */
      async selectNodeByTitle(wrapper, title, shouldNavigate = true) {
        // 重新获取 wrapper 确保是最新的 DOM
        const freshWrapper = this.element?.querySelector(
          ".custom-toc-tree-wrapper"
        );
        if (!freshWrapper) {
          console.warn("[自定义目录] selectNodeByTitle: 未找到 wrapper");
          return false;
        }

        const nodeElements = freshWrapper.querySelectorAll(".fv__ui-tree-node");
        const normalizedTitle = this.normalizeText(title);

        // 移除所有选中状态（包括我们的类和 SDK 的类）
        freshWrapper.querySelectorAll(".custom-toc-selected").forEach((el) => {
          el.classList.remove("custom-toc-selected");
        });
        freshWrapper
          .querySelectorAll(".fv__ui-tree-node-selected")
          .forEach((el) => {
            el.classList.remove("fv__ui-tree-node-selected");
          });

        for (const nodeEl of nodeElements) {
          const nodeTitle = this.getNodeTitleText(nodeEl);

          if (nodeTitle === normalizedTitle) {
            // 添加自定义选中样式（不使用 SDK 的类名避免冲突）
            nodeEl.classList.add("custom-toc-selected");

            // 只有在需要跳转时才点击节点
            if (shouldNavigate) {
              // 点击节点触发 Tree 组件的 select 事件，执行页面跳转
              const contentWrapper = nodeEl.querySelector(
                ".fv__ui-tree-node-content-wrapper"
              );
              if (contentWrapper) {
                contentWrapper.click();
              }
              console.log("[自定义目录] 选中节点并跳转:", title);
            } else {
              console.log("[自定义目录] 选中节点（仅视觉高亮）:", title);
            }

            return true;
          }
        }

        console.warn("[自定义目录] 未找到要选中的节点:", title);
        return false;
      }

      /**
       * 标准化文本 - 去除多余空白和换行
       */
      normalizeText(text) {
        return (text || "").replace(/\s+/g, " ").trim();
      }

      /**
       * 滚动选中的节点到可视区域
       */
      scrollSelectedIntoView(wrapper) {
        setTimeout(() => {
          // 使用自定义类名查找
          const freshWrapper = this.element?.querySelector(
            ".custom-toc-tree-wrapper"
          );
          if (!freshWrapper) return;

          const selectedNode = freshWrapper.querySelector(
            ".custom-toc-selected"
          );
          if (selectedNode) {
            selectedNode.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
            });
          }
        }, 100);
      }

      /**
       * 处理选中事件 - 跳转页面
       * 使用 BookmarkDataService.performAction 执行书签动作
       */
      async handleSelect(nodeId) {
        console.log(
          "[自定义目录] handleSelect 触发, nodeId:",
          nodeId,
          "isSyncExpanding:",
          isSyncExpanding
        );

        // 如果正在进行同步展开操作（展开父节点），不执行页面跳转
        if (isSyncExpanding) {
          console.log("[自定义目录] 🚫 同步展开中，跳过页面跳转（父节点激活）");
          return;
        }

        // 用户点击节点时，锁定页面同步功能 2 秒
        // 防止点击后页面跳转触发的事件又重新选中其他节点
        isUserClickLocked = true;
        setTimeout(() => {
          isUserClickLocked = false;
          console.log("[自定义目录] 用户点击锁定已解除");
        }, 2000);

        // 清除我们自定义的选中状态，让 SDK 的选中状态生效
        const freshWrapper = this.element?.querySelector(
          ".custom-toc-tree-wrapper"
        );
        if (freshWrapper) {
          freshWrapper
            .querySelectorAll(".custom-toc-selected")
            .forEach((el) => {
              el.classList.remove("custom-toc-selected");
            });
        }

        const node = this.findNodeById(nodeId, this.treeData);
        console.log("[自定义目录] 查找到的节点:", node);

        if (!node) {
          console.warn("[自定义目录] 未找到节点, nodeId:", nodeId);
          return;
        }

        if (!tocCurrentPdfui) {
          console.error("[自定义目录] tocCurrentPdfui 不存在");
          return;
        }

        // 更新当前页码，避免同步回来
        currentPageIndex = node.pageIndex;

        try {
          // 直接使用 goToPage 跳转，避免 performAction 应用书签内嵌的缩放设置（如"适合页面"）导致缩放被重置
          console.log(
            "[自定义目录] 使用 goToPage 跳转, pageIndex:",
            node.pageIndex,
            "页码:",
            node.pageNumber
          );
          await tocCurrentPdfui.goToPage(node.pageIndex);
          console.log("[自定义目录] ✅ 跳转到页面成功:", node.pageNumber);
        } catch (err) {
          console.error("[自定义目录] ❌ 跳转失败:", err);
          // 出错时尝试直接跳转页面
          try {
            await tocCurrentPdfui.goToPage(node.pageIndex);
            console.log("[自定义目录] ✅ 回退跳转成功");
          } catch (err2) {
            console.error("[自定义目录] ❌ 回退跳转也失败:", err2);
          }
        }
      }

      /**
       * 根据 ID 查找节点
       */
      findNodeById(id, nodes) {
        for (const node of nodes) {
          if (node.id === id) return node;
          if (node.children) {
            const found = this.findNodeById(id, node.children);
            if (found) return found;
          }
        }
        return null;
      }

      /**
       * 手动刷新目录
       */
      async refresh() {
        if (tocCurrentPdfDoc) {
          await this.loadTocFromDocument(tocCurrentPdfDoc);
        }
      }

      /**
       * 获取目录数据
       */
      getTocData() {
        return this.treeData;
      }

      /**
       * 设置目录数据（用于外部传入数据）
       */
      setTocData(data) {
        if (Array.isArray(data)) {
          this.treeData = data;
          this.digest();
          setTimeout(() => this.customizeTreeNodes(), 100);
        }
      }
    }

    // 注册组件
    const customTocModule = UIExtension.modular.module("custom-toc", []);
    customTocModule.registerComponent(CustomTocTreeComponent);

    console.log("[自定义目录] 组件已注册");
    return true;
  }

  /**
   * 注入组件样式
   */
  function injectCustomTocStyles() {
    if (document.getElementById("custom-toc-tree-styles")) return;

    const style = document.createElement("style");
    style.id = "custom-toc-tree-styles";
    style.textContent = `
            /* 自定义目录树容器 */
            .custom-toc-tree-container {
                display: flex;
                flex-direction: column;
                height: 100%;
                padding: 10px 0 0 10px;
                box-sizing: border-box;
            }

            .custom-toc-tree-wrapper {
                flex: 1;
                overflow-y: auto;
            }

            /* 加载状态 */
            .custom-toc-loading {
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 40px 20px;
                color: #666;
            }

            .custom-toc-loading p {
                margin: 0;
                font-size: 14px;
            }

            /* 空状态 */
            .custom-toc-empty {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                padding: 40px 20px;
                color: #999;
                text-align: center;
            }

            .custom-toc-empty p {
                margin: 5px 0;
                font-size: 14px;
            }

            .custom-toc-empty-hint {
                font-size: 12px !important;
                color: #bbb !important;
            }

            /* 树节点样式 */
            .custom-toc-tree-wrapper .fv__ui-tree-node {
                display: block !important;
                width: 100% !important;
            }

            .custom-toc-tree-wrapper .fv__ui-tree-node-wrapper {
                padding: 2px;
                margin: 2px 0;
                cursor: pointer;
                border-radius: 4px;
                transition: background-color 0.2s;
            }

            .custom-toc-tree-wrapper .fv__ui-tree-node-wrapper:hover {
                background-color: #f0f0f0;
            }

            /* 选中状态 - 使用自定义类名避免冲突 */
            .custom-toc-tree-wrapper .custom-toc-selected > .fv__ui-tree-node-wrapper,
            .custom-toc-tree-wrapper .fv__ui-tree-node-selected > .fv__ui-tree-node-wrapper {
                background-color: #e8f4ff;
            }
            
            /* 确保选中状态不影响折叠按钮显示 */
            .custom-toc-tree-wrapper .custom-toc-selected .fv__ui-tree-node-switcher,
            .custom-toc-tree-wrapper .fv__ui-tree-node-selected .fv__ui-tree-node-switcher {
                display: flex !important;
                visibility: visible !important;
            }

            /* 目录图标 */
            .custom-toc-icon {
                display: flex;
                align-items: center;
                margin-right: 8px;
                flex-shrink: 0;
            }

            /* 页码显示 */
            .custom-toc-page {
                margin-left: auto;
                padding-left: 10px;
                font-size: 12px;
                color: #999;
                flex-shrink: 0;
            }

            /* 树节点行 - 使用 CSS Grid 替代 Flex 确保一致的布局 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-wrapper {
                display: grid !important;
                grid-template-columns: auto auto 1fr !important;
                align-items: center !important;
                width: 100% !important;
            }

            /* 缩进区域 - 固定宽度 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-intent {
                display: flex !important;
                flex-shrink: 0 !important;
            }

            /* 缩进单元固定宽度 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-intent-unit {
                width: 16px !important;
                min-width: 16px !important;
                max-width: 16px !important;
                flex-shrink: 0 !important;
            }

            /* 节点内容区域 - 使用 minmax 确保一致 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-content {
                display: flex !important;
                align-items: center !important;
                min-width: 0 !important;
                overflow: hidden !important;
            }

            /* 树节点标题 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-title {
                flex: 1 1 0% !important;
                max-width: 250px !important;
                min-width: 0 !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
                white-space: nowrap !important;
                font-size: 13px;
                color: #333;
            }

            /* 第一级且可展开的节点 - 字体加粗 */
            .custom-toc-tree-wrapper > .fv__ui-tree-node:not(.fv__ui-tree-node-leaf) .fv__ui-tree-node-title {
                font-weight: bold;
            }

            /* 所有叶子节点（不可展开）- 灰色字体 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-leaf .fv__ui-tree-node-title {
                color: gray;
            }

            /* 选中状态的节点 - 蓝色字体（仅当前节点，不包括子节点） */
            .custom-toc-tree-wrapper .custom-toc-selected > .fv__ui-tree-node-wrapper .fv__ui-tree-node-title,
            .custom-toc-tree-wrapper .fv__ui-tree-node-selected > .fv__ui-tree-node-wrapper .fv__ui-tree-node-title {
                color: #0D86FF !important;
            }

            /* 展开/折叠按钮容器 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-switcher {
                   display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    margin-right: 4px;
    cursor: pointer;
    flex-direction: row;
            }

            /* 隐藏默认的 +/- 图标 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-switcher-icon {
                display: none !important;
            }

            /* 使用伪元素显示三角形图标 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-switcher::before {
                content: '';
                display: block;
                width: 0;
                height: 0;
                border-style: solid;
                transition: transform 0.2s ease;
                /* 默认折叠状态 - 向右的实心三角形 ▶ */
                border-width: 7px 4px 7px 8px;
                border-color: transparent transparent transparent #666;
            }

            /* 展开状态 - 向下的实心三角形 ▼ */
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-open > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-open > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-open .fv__ui-tree-node-switcher::before {
                border-width: 8px 7px 0 7px;
                border-color: #666 transparent transparent transparent;
            }

            /* 折叠状态 - 向右的实心三角形 ▶ */
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-close > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-close > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-close .fv__ui-tree-node-switcher::before {
                border-width: 7px 4px 7px 8px;
                border-color: transparent transparent transparent #666;
            }

            /* 叶子节点（无子节点）不显示三角形 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-leaf .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-leaf .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-leaf > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-leaf > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher::before {
                display: none !important;
                border: none !important;
                width: 0 !important;
                height: 0 !important;
            }

            /* 叶子节点的 switcher 容器也隐藏 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-leaf .fv__ui-tree-node-switcher,
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-leaf .fv__ui-tree-node-switcher,
            .custom-toc-tree-wrapper .fv__ui-tree-node.fv__ui-tree-node-leaf > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher,
            .custom-toc-tree-wrapper .fv__ui-tree-node-leaf > .fv__ui-tree-node-wrapper .fv__ui-tree-node-switcher {
                visibility: hidden;
            }

            /* 移除所有连接虚线 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-intent-unit-has-line {
                background: none !important;
                border: none !important;
            }

            .custom-toc-tree-wrapper .fv__ui-tree-node-intent-unit-has-line::before,
            .custom-toc-tree-wrapper .fv__ui-tree-node-intent-unit-has-line::after {
                display: none !important;
            }

            /* 移除缩进单元的边框线 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-intent-unit {
                border: none !important;
                background: none !important;
            }

            /* 子节点缩进 */
            .custom-toc-tree-wrapper .fv__ui-tree-node-children-wrapper {
                padding-left: 16px;
            }
        `;
    document.head.appendChild(style);
  }

  /**
   * 初始化自定义目录功能
   */
  function initCustomTocTree(pdfui) {
    tocCurrentPdfui = pdfui;
    console.log("[自定义目录] 功能已初始化");
  }

  // 暴露到全局
  window.CustomTocTree = {
    register: registerCustomTocTreeComponent,
    injectStyles: injectCustomTocStyles,
    init: initCustomTocTree,
    refresh: function () {
      if (tocTreeInstance) {
        tocTreeInstance.refresh();
      }
    },
    getTocData: function () {
      return tocTreeInstance ? tocTreeInstance.getTocData() : [];
    },
    setTocData: function (data) {
      if (tocTreeInstance) {
        tocTreeInstance.setTocData(data);
      }
    },
  };
})();
