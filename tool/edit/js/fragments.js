// 自定义书签按钮控制器 - 用于文本选择工具栏
var AddBookmarkOnSelectedTextController = PDFViewCtrl.shared.createClass(
  {
    handle: function () {
      var tooltipLayer =
        this.component.getClosestComponentByType("tooltip-layer");
      var textSelectionTool = tooltipLayer.getCurrentSelectionTool();

      textSelectionTool.getSelectionInfo().then(function (selectionInfo) {
        console.log("✅ 文本选择监听器已挂载", selectionInfo);

        // 这里可以调用书签保存逻辑
        // 例如：将选中的文本和页码保存到书签列表
        var bookmarkData = {
          text: selectionInfo.text,
          pageIndex: selectionInfo.page.info.index,
          rectArray: selectionInfo.rectArray,
        };

        // 触发自定义事件或调用书签保存函数
        if (window.saveCustomBookmark) {
          window.saveCustomBookmark(bookmarkData);
        } else {
          // alert(
          //   "已选中文本：" +
          //     selectionInfo.text +
          //     "\n页码：" +
          //     (selectionInfo.page.info.index + 1)
          // );
        }

        // 隐藏工具栏
        tooltipLayer.hide();
      });
    },
  },
  UIExtension.Controller,
  {
    getName: function () {
      return "AddBookmarkOnSelectedTextController";
    },
  }
);

// 自定义搜索按钮控制器 - 用于文本选择工具栏
var SearchOnSelectedTextController = PDFViewCtrl.shared.createClass(
  {
    handle: function () {
      var tooltipLayer =
        this.component.getClosestComponentByType("tooltip-layer");
      var textSelectionTool = tooltipLayer.getCurrentSelectionTool();

      textSelectionTool.getSelectionInfo().then(function (selectionInfo) {
        console.log("选中的文本信息:", selectionInfo);

        // 在百度搜索选中的内容
        var searchUrl =
          "https://www.baidu.com/s?wd=" +
          encodeURIComponent(selectionInfo.text);
        window.open(searchUrl, "_blank");

        // 隐藏工具栏
        tooltipLayer.hide();
      });
    },
  },
  UIExtension.Controller,
  {
    getName: function () {
      return "SearchOnSelectedTextController";
    },
  }
);

// 自定义清除按钮控制器 - 清除铅笔墨迹
var CustomClearButtonController = PDFViewCtrl.shared.createClass(
  {
    handle: async function () {
      console.log("清除铅笔按钮被点击");

      try {
        // 获取 PDFUI 实例
        var pdfui = window.pdfui;
        if (!pdfui) {
          alert("PDF查看器未初始化");
          return;
        }

        // 清除当前页面的所有铅笔墨迹注释
        var pdfDoc = await pdfui.getCurrentPDFDoc();
        var pdfViewer = await pdfui.getPDFViewer();
        var docRender = pdfViewer.getPDFDocRender();
        var currentPageIndex = docRender.getCurrentPageIndex();
        var currentPage = await pdfDoc.getPageByIndex(currentPageIndex);
        var annots = await currentPage.getAnnots();

        // 过滤出墨迹注释（铅笔工具创建的注释）
        var inkAnnots = annots.filter(function (annot) {
          return annot.getType() === "ink";
        });

        if (inkAnnots.length === 0) {
          alert("当前页面没有铅笔墨迹可清除");
          return;
        }

        if (
          confirm(
            "确定要清除当前页面的所有铅笔墨迹吗？共 " + inkAnnots.length + " 个"
          )
        ) {
          // 逐个删除墨迹注释
          for (var i = 0; i < inkAnnots.length; i++) {
            await currentPage.removeAnnotByObjectNumber(
              inkAnnots[i].getObjectNumber()
            );
          }
          console.log("已清除当前页面的所有铅笔墨迹");
          alert("已清除当前页面的所有铅笔墨迹");
        }
      } catch (error) {
        console.error("清除铅笔墨迹失败:", error);
        alert("清除操作失败: " + error.message);
      }
    },
  },
  UIExtension.Controller,
  {
    getName: function () {
      return "CustomClearButtonController";
    },
  }
);

// 自定义保存注释按钮控制器
var SaveAnnotationController = PDFViewCtrl.shared.createClass(
  {
    handle: async function () {
      console.log("保存注释按钮被点击");

      try {
        // 调用pdf-viewer-init.js中的sendAnnot方法
        if (typeof window.sendAnnot === "function") {
          await window.sendAnnot(0); // 0表示手动保存，显示用户反馈
        } else {
          console.error("sendAnnot方法未找到");
          alert("保存注释功能未初始化");
        }
      } catch (error) {
        console.error("保存注释失败:", error);
        alert("保存注释失败: " + error.message);
      }
    },
  },
  UIExtension.Controller,
  {
    getName: function () {
      return "SaveAnnotationController";
    },
  }
);
function downloadFileFunc() {
  console.log("下载文件按钮被点击，调用下载文档的接口");
}

// 定义 fragments 配置
var fragmentsConfig = [
  // 在文本选择工具栏添加自定义书签按钮
  // {
  //   target: "download-file-button",
  //   config: {
  //     callback: function () {
  //       downloadFileFunc();
  //     },
  //   },
  // },
  {
    target: "fv--text-selection-tooltip-create-bookmark",
    onselect: "ignore",
    action: "remove",
  },
  {
    target: "fv--text-selection-tooltip",
    onselect: "ignore",
    action: "append",
    template: `
      <xbutton name="add-bookmark-on-selection"
              icon-class="fv__icon-sidebar-custom-bookmark"
              @controller="AddBookmarkOnSelectedTextController"
              text="书签">
      </xbutton>
    `,
    config: {
      target: "add-bookmark-on-selection",
      callback: AddBookmarkOnSelectedTextController,
    },
  },

  // 在文本选择工具栏添加自定义搜索按钮
  {
    target: "fv--text-selection-tooltip",
    onselect: "ignore",
    action: "append",
    template: `
      <xbutton name="search-on-selection"
              icon-class="fv__icon-sidebar-search"
              @controller="SearchOnSelectedTextController"
              text="搜索">
      </xbutton>
    `,
    config: {
      target: "search-on-selection",
      callback: SearchOnSelectedTextController,
    },
  },

  // 自定义文本选择工具栏 - 复制按钮
  {
    target: "fv--text-selection-tooltip-copy",
    config: {
      "icon-class": "custom-icon-copy",
      text: "复制",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "复制",
      },
    },
  },

  // 自定义文本选择工具栏 - 高亮按钮
  {
    target: "fv--text-selection-tooltip-create-highlight",
    config: {
      "icon-class": "custom-icon-highlight",
      text: "高亮",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "高亮",
      },
    },
  },

  // 自定义文本选择工具栏 - 删除线按钮
  {
    target: "fv--text-selection-tooltip-create-strikeout",
    config: {
      "icon-class": "custom-icon-strikeout",
      text: "删除线",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "删除线",
      },
    },
  },

  // 自定义文本选择工具栏 - 下划线按钮
  {
    target: "fv--text-selection-tooltip-create-underline",
    config: {
      "icon-class": "custom-icon-underline",
      text: "下划线",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "下划线",
      },
    },
  },

  {
    target: "hand-tool",
    config: {
      "icon-class": "hand-tool-icon-class",
      text: "文本框",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "手型工具",
      },
    },
  },
  {
    target: "select-text-image",
    config: {
      "icon-class": "select-text-image-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "选择文本",
      },
    },
  },
  {
    target: "select-annotation",
    config: {
      "icon-class": "select-annotation-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "选择注释",
      },
    },
  },
  {
    target: "zoom-in",
    config: {
      "icon-class": "zoom-in-icon-class",
      text: "放大",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "放大",
      },
    },
  },
  {
    target: "zoom-out",
    config: {
      "icon-class": "zoom-out-icon-class",
      text: "缩小",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "缩小",
      },
    },
  },
  {
    target: "goto-first-page",
    config: {
      "icon-class": "goto-first-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "首页",
      },
    },
  },
  {
    target: "goto-prev-page",
    config: {
      "icon-class": "goto-prev-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "返回上一页",
      },
    },
  },
  {
    target: "goto-next-page",
    config: {
      "icon-class": "goto-next-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "前进下一页",
      },
    },
  },
  {
    target: "goto-last-page",
    config: {
      "icon-class": "goto-last-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "末页",
      },
    },
  },
  {
    target: "change-color-dropdown",
    config: {
      "icon-class": "change-color-dropdown-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "修改颜色",
      },
    },
  },

  ///
  {
    target: "single-page",
    config: {
      "icon-class": "single-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "单页",
      },
    },
  },
  {
    target: "continuous-page",
    config: {
      "icon-class": "continuous-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "连续",
      },
    },
  },
  {
    target: "facing-page",
    config: {
      "icon-class": "facing-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "对开",
      },
    },
  },
  {
    target: "continuous-facing-page",
    config: {
      "icon-class": "continuous-facing-page-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "连续对开",
      },
    },
  },
  {
    target: "h-continuous-button",
    config: {
      "icon-class": "h-continuous-button-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "水平连续",
      },
    },
  },
  {
    target: "create-text",
    config: {
      "icon-class": "create-text-icon-class",
      text: "备注",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "备注",
      },
    },
  },

  ////
  {
    target: "create-underline",
    config: {
      "icon-class": "create-underline-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "下划线",
      },
    },
  },
  {
    target: "create-squiggly",
    config: {
      "icon-class": "create-squiggly-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "波浪线",
      },
    },
  },
  {
    target: "create-strikeout",
    config: {
      "icon-class": "create-strikeout-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "删除线",
      },
    },
  },
  {
    target: "create-highlight",
    config: {
      "icon-class": "create-highlight-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "高亮",
      },
    },
  },
  {
    target: "create-caret",
    config: {
      "icon-class": "create-caret-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "插入文本",
      },
    },
  },
  {
    target: "create-replace",
    config: {
      "icon-class": "create-replace-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "替换",
      },
    },
  },

  {
    target: "freetext-typewriter",
    config: {
      "icon-class": "freetext-typewriter-icon-class",
      text: "打字机",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "打字机",
      },
    },
  },
  {
    target: "freetext-textbox",
    config: {
      "icon-class": "freetext-textbox-icon-class",
      text: "文本框",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "文本框",
      },
    },
  },
  {
    target: "freetext-callout",
    config: {
      "icon-class": "freetext-callout-icon-class",
      text: "注释框",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "注释框",
      },
    },
  },
  {
    target: "create-area-highlight",
    config: {
      "icon-class": "create-area-highlight-icon-class",
      text: "区域高亮",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "区域高亮",
      },
    },
  },
  {
    target: "pencil-tool",
    config: {
      "icon-class": "pencil-tool-icon-class",
      text: "铅笔",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "铅笔",
      },
    },
  },
  {
    target: "eraser-tool",
    config: {
      "icon-class": "eraser-tool-icon-class",
      text: "橡皮",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "橡皮",
      },
    },
  },

  // 在橡皮擦按钮后添加自定义清除铅笔按钮
  {
    target: "eraser-tool",
    onselect: "ignore",
    action: "after",
    template: `
      <xbutton name="custom-clear-button"
              icon-class="custom-clear-button-icon-class"
              @controller="CustomClearButtonController"
              text=""
              @tooltip
              tooltip-title="清除铅笔">
      </xbutton>
    `,
    config: {
      target: "custom-clear-button",
      callback: CustomClearButtonController,
    },
  },
  // 清除按钮图标配置
  {
    target: "custom-clear-button",
    config: {
      "icon-class": "custom-clear-button-icon-class",
      text: "",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "清除铅笔",
      },
    },
  },

  {
    target: "fv--commentlist-import-comment-ribbon-button",
    config: {
      "icon-class": "fv--commentlist-import-comment-ribbon-button-icon-class",
      text: "导入注释",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "导入注释",
      },
    },
  },
  {
    target: "commentlist-export-comment",
    config: {
      "icon-class": "commentlist-export-comment-icon-class",
      text: "导出注释",
      attrs: {
        "@tooltip": "",
        "tooltip-title": "导出注释",
      },
    },
  },
  // 保存注释按钮配置
  // {
  //   target: "commentlist-export-comment",
  //   action: "after",
  //   template: `
  //     <xbutton name="save-annotation-button"
  //             icon-class="save-annotation-button-icon-class" 
  //             @controller="SaveAnnotationController"
  //             text="">
  //     </xbutton>
  //   `,
  //   config: {
  //     target: "save-annotation-button",
  //     callback: SaveAnnotationController,
  //   },
  // },
  // {
  //   target: "save-annotation-button",
  //   config: {
  //     "icon-class": "save-annotation-button-icon-class",
  //     text: "",
  //     attrs: {
  //       "@tooltip": "",
  //       "tooltip-title": "保存注释到服务器",
  //     },
  //   },
  // },
  // {
  //   target: "download-file-button",
  //   config: {
  //     "icon-class": "download-file-button-icon-class",
  //     text: "下载PDF",
  //     attrs: {
  //       "@tooltip": "",
  //       "tooltip-title": "下载PDF",
  //     },
  //   },
  // },
];
