/**
 * 自定义书签功能模块
 * 提供书签的添加、删除、跳转等功能
 */

// 书签数据存储
let bookmarksData = [];
let currentPdfDoc = null;
let currentPdfui = null;


// 预加载书签图标，避免切换时闪烁
const bookmarkIconNormal = new Image();
const bookmarkIconSelected = new Image();
bookmarkIconNormal.src = 'images/icons/NavBar/书签nor.svg';
bookmarkIconSelected.src = 'images/icons/NavBar/书签sel.svg';

/**
 * 从选中的文本添加书签（供 fragments.js 调用）
 * @param {Object} bookmarkData - 包含 text, pageIndex, rectArray 的对象
 */
window.saveCustomBookmark = function(bookmarkData) {
    console.log("保存自定义书签:", bookmarkData);
    
    if (!bookmarkData || !bookmarkData.text) {
        alert("未获取到选中的文本");
        return;
    }
    
    // 清理和处理文本
    const cleanText = bookmarkData.text.trim().replace(/\s+/g, ' ');
    
    if (!cleanText) {
        alert("选中的文本为空");
        return;
    }
    
    // 截取文本作为书签标题（最多50个字符用于预览）
    let bookmarkTitle = cleanText;
    if (bookmarkTitle.length > 50) {
        bookmarkTitle = bookmarkTitle.substring(0, 50) + '...';
    }
    
    // 创建书签对象
    const bookmark = {
        id: Date.now(),
        title: bookmarkTitle,
        fullText: cleanText, // 保存完整文本
        pageIndex: bookmarkData.pageIndex,
        pageNumber: bookmarkData.pageIndex + 1,
        rectArray: bookmarkData.rectArray, // 保存选中区域坐标
        createTime: new Date().toLocaleString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        })
    };
    
    // 添加到书签列表
    bookmarksData.push(bookmark);
    
    // 保存书签数据
    saveBookmarksData();
    
    // 刷新书签列表显示
    renderBookmarksList();
    
    console.log("书签添加成功:", bookmark);
    
    // 显示成功提示
    showToast(`书签已添加`, 'success');
    
    // 自动打开书签面板显示新添加的书签
    if (currentPdfui) {
        currentPdfui.getRootComponent().then(function(rootComponent) {
            openCustomBookmarkPanel(rootComponent);
        });
    }
};

/**
 * 初始化自定义书签功能
 * @param {Object} pdfui - PDF UI 实例
 */
function initCustomBookmark(pdfui) {
    console.log("初始化自定义书签功能");
    currentPdfui = pdfui;
    
    // 等待 PDF UI 准备就绪
    pdfui.getRootComponent().then(function(rootComponent) {
        console.log("PDF UI 根组件已准备就绪");
        
        // 查找自定义书签按钮
        const bookmarkButton = rootComponent.getComponentByName('custom-bookmark-btn');
        
        if (bookmarkButton) {
            console.log("找到自定义书签按钮");
            
            // 绑定按钮点击事件
            bookmarkButton.element.addEventListener('click', function(e) {
                console.log("自定义书签按钮被点击");
                e.preventDefault();
                e.stopPropagation();
                
                // 打开自定义书签侧边栏
                openCustomBookmarkPanel(rootComponent);
            });
        } else {
            console.error("未找到自定义书签按钮");
        }
    }).catch(function(error) {
        console.error("获取根组件失败:", error);
    });
    
    // 监听 PDF 文档打开成功事件
    pdfui.addViewerEventListener(UIExtension.PDFViewCtrl.Events.renderFileSuccess, function(pdfDoc) {
      console.log("PDF 文档渲染成功");
      currentPdfDoc = pdfDoc;

    //   // 加载书签数据（这里可以从 localStorage 或服务器加载）
    //   loadBookmarksData();
      // 每次打开新文档时清空书签数据
      bookmarksData = [];
      // 保存空的书签数据
      saveBookmarksData();
      // 刷新书签列表显示
      renderBookmarksList();
    });
}

/**
 * 打开自定义书签侧边栏面板
 * @param {Object} rootComponent - 根组件
 */
function openCustomBookmarkPanel(rootComponent) {
    try {
        // 获取 sidebar 组件
        const sidebar = rootComponent.getComponentByName('sidebar');
        
        if (sidebar) {
            console.log("找到 sidebar 组件");
            
            // 查找自定义书签面板
            const bookmarkPanel = sidebar.getComponentByName('custom-bookmark-panel');
            
            if (bookmarkPanel) {
                console.log("找到自定义书签面板，准备展开");
                
                // 展开侧边栏面板
                sidebar.show(bookmarkPanel);
            } else {
                console.error("未找到自定义书签面板");
            }
        } else {
            console.error("未找到 sidebar 组件");
        }
    } catch (error) {
        console.error("打开书签面板失败:", error);
    }
}

/**
 * 初始化添加书签按钮事件（暂时注释掉）
 */
/*
function initAddBookmarkButton() {
    // 使用延迟确保 DOM 已加载
    setTimeout(function() {
        const addButton = document.getElementById('add-bookmark-btn');
        
        if (addButton) {
            console.log("找到添加书签按钮");
            
            addButton.addEventListener('click', function() {
                console.log("添加书签按钮被点击");
                addBookmark();
            });
        } else {
            console.log("未找到添加书签按钮，稍后重试");
            // 如果未找到，再次尝试
            setTimeout(initAddBookmarkButton, 500);
        }
    }, 100);
}
*/

/**
 * 添加书签（暂时注释掉）
 */
/*
async function addBookmark() {
    if (!currentPdfui || !currentPdfDoc) {
        alert("请先打开 PDF 文档");
        return;
    }
    
    try {
        // 获取当前页码
        const pdfViewer = await currentPdfui.getPDFViewer();
        const docRender = pdfViewer.getPDFDocRender();
        const currentPageIndex = docRender.getCurrentPageIndex();
        const currentPageNumber = currentPageIndex + 1;
        
        // 提示用户输入书签名称
        const bookmarkTitle = prompt(`请输入书签名称（当前页码：第 ${currentPageNumber} 页）:`, `书签 - 第 ${currentPageNumber} 页`);
        
        if (bookmarkTitle && bookmarkTitle.trim()) {
            // 创建书签对象
            const bookmark = {
                id: Date.now(),
                title: bookmarkTitle.trim(),
                pageIndex: currentPageIndex,
                pageNumber: currentPageNumber,
                createTime: new Date().toLocaleString()
            };
            
            // 添加到书签列表
            bookmarksData.push(bookmark);
            
            // 保存书签数据
            saveBookmarksData();
            
            // 刷新书签列表显示
            renderBookmarksList();
            
            console.log("书签添加成功:", bookmark);
        }
    } catch (error) {
        console.error("添加书签失败:", error);
        alert("添加书签失败，请重试");
    }
}
*/

/**
 * 渲染书签列表
 */
function renderBookmarksList() {
    const bookmarkList = document.getElementById('custom-bookmark-list');
    
    if (!bookmarkList) {
        console.error("未找到书签列表容器");
        return;
    }
    
    // 清空列表
    bookmarkList.innerHTML = '';
    
    if (bookmarksData.length === 0) {
        // 显示空状态
        bookmarkList.innerHTML = `
            <div class="bookmark-empty">
                <p>暂无书签</p>
                <p style="font-size: 12px; color: #999; margin-top: 10px;">选中文字后点击书签按钮即可添加</p>
            </div>
        `;
        return;
    }
    
    // 按页码排序
    bookmarksData.sort((a, b) => a.pageIndex - b.pageIndex);
    
    // 渲染每个书签
    bookmarksData.forEach(function(bookmark) {
        const bookmarkItem = document.createElement('div');
        bookmarkItem.className = 'bookmark-item';
        bookmarkItem.dataset.bookmarkId = bookmark.id;
        
        // 显示完整文本内容（如果有）或标题
        const displayText = bookmark.fullText || bookmark.title;
        
        bookmarkItem.innerHTML = `
            <div class="bookmark-icon">
                <img class="bookmark-icon-img" src="images/icons/NavBar/书签nor.svg" 
                     data-normal="images/icons/NavBar/书签nor.svg"
                     data-hover="images/icons/NavBar/书签sel.svg"
                     width="14" height="14" alt="书签">
            </div>
            <div class="bookmark-content-wrapper">
                <div class="bookmark-text">${escapeHtml(displayText)}</div>
            </div>
            <button class="bookmark-delete-btn" data-id="${
              bookmark.id
            }" title="删除书签">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/>
                    <path fill-rule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/>
                </svg>
            </button>
        `;
        
        // 绑定点击跳转事件（只在内容区域）
        bookmarkItem.querySelector('.bookmark-content-wrapper').addEventListener('click', function() {
            selectBookmark(bookmarkItem, bookmark.id);
            jumpToBookmark(bookmark);
        });
        
        bookmarkItem.querySelector('.bookmark-icon').addEventListener('click', function() {
            selectBookmark(bookmarkItem, bookmark.id);
            jumpToBookmark(bookmark);
        });
        
        // 绑定删除事件
        bookmarkItem.querySelector('.bookmark-delete-btn').addEventListener('click', function(e) {
            e.stopPropagation();
            deleteBookmark(bookmark.id);
        });
        
        bookmarkList.appendChild(bookmarkItem);
    });
    
    console.log("书签列表渲染完成，共", bookmarksData.length, "个书签");
}

/**
 * 选中书签
 * @param {HTMLElement} bookmarkItem - 书签项DOM元素
 * @param {Number} bookmarkId - 书签ID
 */
function selectBookmark(bookmarkItem, bookmarkId) {
    // 移除所有书签的选中状态，重置图标为普通状态
    const allBookmarkItems = document.querySelectorAll('.bookmark-item');
    allBookmarkItems.forEach(function(item) {
        item.classList.remove('bookmark-selected');
        const iconImg = item.querySelector('.bookmark-icon-img');
        if (iconImg) {
            iconImg.src = bookmarkIconNormal.src;
        }
    });
    
    // 添加当前书签的选中状态
    bookmarkItem.classList.add('bookmark-selected');
    
    // 设置选中状态的图标
    const selectedIconImg = bookmarkItem.querySelector('.bookmark-icon-img');
    if (selectedIconImg) {
        selectedIconImg.src = bookmarkIconSelected.src;
    }
}


/**
 * 跳转到书签位置
 * @param {Object} bookmark - 书签对象
 */
function jumpToBookmark(bookmark) {
     if (!currentPdfui && window.pdfui) {
       currentPdfui = window.pdfui;
     }
    if (!currentPdfui) {
        alert("PDF 未准备就绪");
        return;
    }
    
    console.log("跳转到书签:", bookmark.title, "页码:", bookmark.pageNumber);
    
    try {
        currentPdfui.goToPage(bookmark.pageIndex);
    } catch (error) {
        console.error("跳转到书签失败:", error);
        alert("跳转失败，请重试");
    }
}

/**
 * 删除书签
 * @param {Number} bookmarkId - 书签 ID
 */
function deleteBookmark(bookmarkId) {
    if (!confirm("确定要删除这个书签吗？")) {
        return;
    }
    
    // 从数组中移除
    bookmarksData = bookmarksData.filter(function(bookmark) {
        return bookmark.id !== bookmarkId;
    });
    
    // 保存数据
    saveBookmarksData();
    
    // 刷新列表
    renderBookmarksList();
    
    console.log("书签删除成功，ID:", bookmarkId);
}

/**
 * 保存书签数据（仅保存在变量中，不使用 localStorage）
 * 后续可以通过接口保存到数据库
 */
function saveBookmarksData() {
    try {
        // 仅打印日志，数据已经在 bookmarksData 变量中
        console.log("书签数据已更新，当前共", bookmarksData.length, "个书签");
        console.log("书签数据:", bookmarksData);
        
        // 这里后续可以添加接口调用，将 bookmarksData 保存到数据库
        // 例如：
        // fetch('/api/bookmarks/save', {
        //     method: 'POST',
        //     headers: { 'Content-Type': 'application/json' },
        //     body: JSON.stringify(bookmarksData)
        // });
    } catch (error) {
        console.error("处理书签数据失败:", error);
    }
}

/**
 * 加载书签数据（仅从变量中读取）
 * 后续可以通过接口从数据库加载
 */
function loadBookmarksData() {
    try {
        // 目前数据在 bookmarksData 变量中，无需加载
        console.log("当前书签数据，共", bookmarksData.length, "个书签");
        
        // 渲染书签列表
        renderBookmarksList();
        
        // 这里后续可以添加接口调用，从数据库加载书签数据
        // 例如：
        // fetch('/api/bookmarks/load')
        //     .then(response => response.json())
        //     .then(data => {
        //         bookmarksData = data;
        //         renderBookmarksList();
        //     });
    } catch (error) {
        console.error("加载书签数据失败:", error);
        bookmarksData = [];
    }
}

/**
 * HTML 转义函数
 * @param {String} text - 需要转义的文本
 * @returns {String} - 转义后的文本
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * 显示提示消息
 * @param {String} message - 提示消息
 * @param {String} type - 消息类型 (success, error, info)
 */
function showToast(message, type = 'info') {
    // 移除已存在的提示
    const existingToast = document.querySelector('.custom-toast');
    if (existingToast) {
        existingToast.remove();
    }
    
    // 创建提示元素
    const toast = document.createElement('div');
    toast.className = `custom-toast custom-toast-${type}`;
    toast.textContent = message;
    
    // 添加样式
    toast.style.cssText = `
        position: fixed;
        top: 72px;
        right: 20px;
        padding: 12px 20px;
        background-color: ${type === 'success' ? '#28a745' : type === 'error' ? '#dc3545' : '#2d72d2'};
        color: white;
        border-radius: 4px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        z-index: 10000;
        font-size: 14px;
        animation: slideIn 0.3s ease-out;
    `;
    
    // 添加到页面
    document.body.appendChild(toast);
    
    // 3秒后自动消失
    setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease-out';
        setTimeout(() => {
            if (toast.parentNode) {
                toast.remove();
            }
        }, 300);
    }, 3000);
}

// 添加动画样式
if (!document.querySelector('#toast-animation-style')) {
    const style = document.createElement('style');
    style.id = 'toast-animation-style';
    style.textContent = `
        @keyframes slideIn {
            from {
                transform: translateX(400px);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
        
        @keyframes slideOut {
            from {
                transform: translateX(0);
                opacity: 1;
            }
            to {
                transform: translateX(400px);
                opacity: 0;
            }
        }
    `;
    document.head.appendChild(style);
}

// 提供书签数据的获取/设置方法，供其他模块（如保存/加载注释）调用
window.getBookmarksData = function() {
    return bookmarksData;
};

window.setBookmarksData = function(data) {
    try {
        if (typeof data === 'string') {
            data = JSON.parse(data);
        }
        if (Array.isArray(data)) {
            bookmarksData = data;
            renderBookmarksList();
        }
    } catch (e) {
        //console.error('解析书签数据失败:', e);
    }
};

// 将初始化函数暴露到全局作用域
window.initCustomBookmark = initCustomBookmark;
