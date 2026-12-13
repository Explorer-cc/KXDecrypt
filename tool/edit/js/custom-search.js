/**
 * 自定义PDF搜索功能模块
 * 用于Foxit PDF SDK for Web的自定义搜索侧边栏
 */

// 存储上一次高亮的页面索引
let lastHighlightPageIndex = -1;
// 存储上一次创建的搜索注释对象
let lastSearchAnnot = null;

// 搜索注释的特殊标识（用于区分用户注释和搜索注释）
const SEARCH_ANNOT_SUBJECT = '__SEARCH_HIGHLIGHT__';
const SEARCH_ANNOT_TITLE = '__TEMP_SEARCH__';


// 递归收集所有match
async function recursion(textSearch, results, resultsContainer, searchKeyword) {
    await textSearch.findNext().then(async function (match) {
        if (!match) {
            // 递归结束，渲染结果
            renderSearchResults(results, resultsContainer, searchKeyword);
            return;
        } else {
            results.push(match);
            await recursion(textSearch, results, resultsContainer, searchKeyword);
        }
    });
}

// 高亮搜索关键词
function highlightSearchKeyword(text, keyword) {
    if (!keyword) return escapeHtml(text);
    
    // 转义HTML
    text = escapeHtml(text);
    keyword = escapeHtml(keyword);
    
    // 使用正则替换关键词，添加高亮样式
    const regex = new RegExp('(' + keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return text.replace(regex, '<span class="search-highlight">$1</span>');
}

// 渲染结果到结果列表
function renderSearchResults(results, resultsContainer, searchKeyword) {
    if (!resultsContainer) return;
    
    const resultsHeader = document.getElementById('search-results-header');
    const resultsCount = document.getElementById('search-results-count');
    
    if (!results || results.length === 0) {
        resultsContainer.innerHTML = '<div class="search-no-results">未找到匹配内容</div>';
        if (resultsHeader) resultsHeader.style.display = 'none';
        return;
    }
    
    // 显示结果数量
    if (resultsHeader && resultsCount) {
        resultsCount.textContent = `共 ${results.length} 条结果`;
        resultsHeader.style.display = 'block';
    }
    
    // 清空容器
    resultsContainer.innerHTML = '';
    
    // 为每个结果创建元素并绑定点击事件
    results.forEach(function(item, index) {
        const match = item.match;
        
        // 创建结果项元素
        const resultItem = document.createElement('div');
        resultItem.className = 'search-result-item';
        resultItem.title = match.sentence;
        
        // 使用innerHTML来支持HTML高亮标签
        resultItem.innerHTML = highlightSearchKeyword(match.sentence, searchKeyword);
        
        // 绑定点击事件
        resultItem.addEventListener('click', function() {
            // 移除其他项的active类
            document.querySelectorAll('.search-result-item').forEach(function(item) {
                item.classList.remove('active');
            });
            // 添加active类到当前项
            resultItem.classList.add('active');
            handleSearchResultClick(match, index);
        });
        
        resultsContainer.appendChild(resultItem);
    });
}

// 搜索结果点击事件处理函数
async function handleSearchResultClick(match, index) {
    console.log('点击了搜索结果:', {
        index: index,
        pageIndex: match.pageIndex,
        sentence: match.sentence,
        startCharIndex: match.startCharIndex,
        endCharIndex: match.endCharIndex,
        rectArray: match.rectArray
    });

    try {
        // 1. 获取 PDFViewer 实例
        const pdfViewer = await window.pdfui.getPDFViewer();
        if (!pdfViewer) {
            console.error('PDFViewer 未初始化');
            return;
        }
        
        // 2. 获取当前 PDF 文档
        const pdfDoc = pdfViewer.getCurrentPDFDoc();
        if (!pdfDoc) {
            console.error('PDF 文档未加载');
            return;
        }
        
        // 3. 清除上一次的搜索高亮（只删除搜索注释，保留用户注释）
         if (lastHighlightPageIndex >= 0) {
             try {
               console.log('清除第', lastHighlightPageIndex + 1, '页的搜索高亮');
                 const lastPage = await pdfDoc.getPageByIndex(lastHighlightPageIndex);
                 if (lastPage) {
                    // 获取该页面的所有注释
                    const allAnnots = await lastPage.getAnnots();
                    console.log('该页面共有', allAnnots.length, '个注释');                    
                    // 遍历注释，找到并删除搜索注释
                    for (let i = 0; i < allAnnots.length; i++) {
                        const annot = allAnnots[i];
                        const annotInfo = annot.info || {};
                        
                        // 检查是否是搜索注释
                        if (annotInfo.subject === SEARCH_ANNOT_SUBJECT || annotInfo.title === SEARCH_ANNOT_TITLE) {
                            console.log('找到搜索注释，准备删除:', {
                                subject: annotInfo.subject,
                                title: annotInfo.title
                            });
                            
                            // 删除该注释
                            await lastPage.removeAnnot(annot);
                            console.log('已清除搜索注释');
                            break; // 找到并删除后退出循环
                        }
                    }
                 }
             } catch (error) {
                console.warn('清除搜索高亮失败:', error);
             }
            // 无论删除成功与否，都重置变量
            lastSearchAnnot = null;
            lastHighlightPageIndex = -1;
         }

        
        // 4. 跳转到目标页面
        const targetPageIndex = match.pageIndex;
        console.log('跳转到第', targetPageIndex + 1, '页');
        
        // 使用 rectArray 的第一个坐标作为跳转位置
        const firstRect = match.rectArray && match.rectArray.length > 0 ? match.rectArray[0] : null;
        if (firstRect) {
            // 跳转到匹配位置
            await pdfViewer.goToPage(targetPageIndex, {
                x: firstRect.left.toString(),
                y: firstRect.top.toString()
            }, true);
        } else {
            // 如果没有坐标信息，跳转到页面顶部
            await pdfViewer.goToPage(targetPageIndex, {
                x: "0",
                y: "0"
            }, true);
        }
        
        // 等待页面渲染完成
        await new Promise(resolve => setTimeout(resolve, 300));
        
        // 5. 获取目标页面对象
        const currentPage = await pdfDoc.getPageByIndex(targetPageIndex);
        if (!currentPage) {
            console.error('无法获取目标页面');
            return;
        }
        
        // 6. 在目标位置添加高亮注释
        if (match.rectArray && match.rectArray.length > 0) {
            console.log('添加高亮注释，坐标数量:', match.rectArray.length);
            
            // 计算整体边界框（用于 rect 参数）
            const allRects = match.rectArray;
            const boundingRect = {
                left: Math.min(...allRects.map(r => r.left)),
                right: Math.max(...allRects.map(r => r.right)),
                top: Math.max(...allRects.map(r => r.top)),
                bottom: Math.min(...allRects.map(r => r.bottom))
            };
            
            // 添加高亮注释
            const highlightAnnot = await currentPage.addAnnot({
                flags: 1,
                type: 'highlight',
                rect: boundingRect,
                coords: match.rectArray,
                color: 0xFA8134,  // #fa8134 转换为十六进制
                opacity: 0.5,       // 透明度
                subject: SEARCH_ANNOT_SUBJECT,  // 特殊标识：subject
                title: SEARCH_ANNOT_TITLE        // 特殊标识：title

            });
            
            console.log('高亮注释已添加', highlightAnnot);
            
            // 7. 记录当前高亮的页面索引
            lastHighlightPageIndex = targetPageIndex;
            lastSearchAnnot = highlightAnnot;

        } else {
            console.warn('没有坐标信息，无法添加高亮');
        }
        
    } catch (error) {
        console.error('处理搜索结果点击时出错:', error);
    }
}

// 简单转义，防止XSS
function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (s) {
        return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[s]);
    });
}

// 搜索函数
async function performSearch() {
    const searchInput = document.getElementById('custom-search-input');
    const resultsContainer = document.getElementById('search-results-container');
    
    if (!searchInput || !resultsContainer) {
        console.error('搜索组件未初始化');
        return;
    }
    
    var searchText = searchInput.value.trim();
    var caseSensitiveEl = document.getElementById('search-case-sensitive');
    var wholeWordEl = document.getElementById('search-whole-word');
    var caseSensitive = caseSensitiveEl ? caseSensitiveEl.checked : false;
    var wholeWord = wholeWordEl ? wholeWordEl.checked : false;
    
    if (!searchText) {
        resultsContainer.innerHTML = '<div class="search-no-results">请输入搜索内容</div>';
        return;
    }
    
    resultsContainer.innerHTML = '<div class="search-no-results">搜索中...</div>';
    
    // 获取pdfDoc对象
    let viewer = await window.pdfui.getPDFViewer();
    let pdfDoc = viewer.getCurrentPDFDoc();
    if (!pdfDoc) {
        resultsContainer.innerHTML = '<div class="search-no-results">请先打开PDF文档</div>';
        return;
    }
    
    // 按照 Foxit SDK 标准计算 flag 值（使用按位或运算）
    // 0: 默认搜索（不区分大小写，部分匹配）
    // 1: Case-Sensitive（区分大小写）
    // 2: Whole Words Only（整词匹配）
    // 3 (1|2): 区分大小写 + 整词匹配
    let flag = 0;
    if (caseSensitive) {
        flag = flag | 1;  // 按位或运算，添加区分大小写标志
    }
    if (wholeWord) {
        flag = flag | 2;  // 按位或运算，添加整词匹配标志
    }
    
    console.log('搜索参数:', {
        keyword: searchText,
        caseSensitive: caseSensitive,
        wholeWord: wholeWord,
        flag: flag
    });
    
    let textSearch = pdfDoc.getTextSearch(searchText, flag);
    recursion(textSearch, [], resultsContainer, searchText);
}

// 初始化自定义搜索侧边栏
function initCustomSearch(pdfui) {
    pdfui.getRootComponent().then(function (root) {
        // 获取侧边栏组件
        var sidebarComponent = root.getComponentByName('sidebar');
        
        // 获取自定义搜索按钮
        var searchButton = root.getComponentByName('custom-search-btn');
        
        if (searchButton && sidebarComponent) {
            // 添加点击事件监听器
            searchButton.element.addEventListener('click', function () {
                console.log('打开自定义搜索侧边栏');
                
                // 获取搜索面板
                var searchPanel = sidebarComponent.getComponentByName('custom-search-panel');
                
                if (searchPanel) {
                    // 激活搜索面板
                    sidebarComponent.active(searchPanel);
                    
                    // 如果侧边栏是关闭的，则展开它
                    if (sidebarComponent.isCollapsed()) {
                        sidebarComponent.expand();
                    }
                }
            });
            
            console.log('自定义搜索按钮事件已绑定');
        }
        
        // 绑定搜索功能
        var searchInput = document.getElementById('custom-search-input');
        
        if (searchInput) {
            // 阻止浏览器扩展干扰输入框
            searchInput.addEventListener('focus', function(e) {
                e.stopImmediatePropagation();
            }, true);
            
            searchInput.addEventListener('input', function(e) {
                e.stopImmediatePropagation();
            }, true);
            
            // 输入框回车事件触发搜索
            searchInput.addEventListener('keypress', function (e) {
                if (e.key === 'Enter') {
                    performSearch();
                }
            });
            
            console.log('搜索功能事件已绑定');
        }
    }).catch(function (error) {
        console.error('初始化自定义搜索侧边栏失败:', error);
    });
}

// 导出到全局作用域（如果需要）
if (typeof window !== 'undefined') {
    window.initCustomSearch = initCustomSearch;
    window.performSearch = performSearch;
}
