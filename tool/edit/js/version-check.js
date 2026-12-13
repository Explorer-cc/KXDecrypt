/**
 * 版本检查和更新提示功能
 * 用于检查服务器版本信息并提示用户更新应用
 */

(function() {
    'use strict';

    const VERSION_CHECK_CONFIG = {
      // 当前应用版本号（打包时的版本）
      currentVersion: "1.1.3",
      // 版本信息JSON文件路径（测试时使用本地路径，生产环境替换为服务器URL）
    // 打包后使用相对路径，指向 app.asar 内的 testFile 目录
    // versionUrl: './testFile/version-1.json',//本地文档测试version
      //   versionUrl: "https://online-wkreader.sciencereading.cn/version-1.json",//本地服务器文档测试version
      versionUrl: "https://book.sciencereading.cn/version.json",//文库正式服务器version
      // 下载链接
      downloadUrl: "https://book.sciencereading.cn/KXReader_ForWindows.exe",
      // localStorage中存储忽略版本的key
      ignoredVersionKey: "ignoredAppVersion",
    };

    /**
     * 获取服务器版本信息
     */
    function fetchVersionInfo() {
        return fetch(VERSION_CHECK_CONFIG.versionUrl, {
            method: 'GET',
            cache: 'no-cache',
            mode: 'cors', // 明确指定 CORS 模式
            headers: {
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                'Pragma': 'no-cache',
                'Expires': '0'
            }
        })
        .then(response => {
            console.log('版本检查响应:', response.status, response.statusText);
            if (!response.ok) {
                throw new Error(`Failed to fetch version info: ${response.status}`);
            }
            return response.json();
        })
        .catch(error => {
            console.error('版本检查失败 - 详细错误:', error);
            console.error('请求URL:', VERSION_CHECK_CONFIG.versionUrl);
            // 静默失败，不影响应用正常使用
            return null;
        });
    }

    /**
     * 获取已忽略的版本号
     */
    function getIgnoredVersion() {
        try {
            return localStorage.getItem(VERSION_CHECK_CONFIG.ignoredVersionKey);
        } catch (e) {
            console.warn('无法访问localStorage:', e);
            return null;
        }
    }

    /**
     * 设置忽略的版本号
     */
    function setIgnoredVersion(version) {
        try {
            localStorage.setItem(VERSION_CHECK_CONFIG.ignoredVersionKey, version);
        } catch (e) {
            console.warn('无法保存到localStorage:', e);
        }
    }

    /**
     * 创建更新提示弹框
     */
    function createUpdateModal(versionInfo) {
        const { forceUpdate, version } = versionInfo;

        // 对比服务器版本号与当前版本号
        if (version === VERSION_CHECK_CONFIG.currentVersion) {
            console.log('当前已是最新版本:', version);
            return null;
        }

        console.log('检测到新版本 - 当前版本:', VERSION_CHECK_CONFIG.currentVersion, '服务器版本:', version);

        // 如果不是强制更新，检查是否已忽略此版本
        if (!forceUpdate) {
            const ignoredVersion = getIgnoredVersion();
            if (ignoredVersion === version) {
                console.log('用户已忽略版本:', version);
                return null;
            }
        }

        // 创建遮罩层
        const overlay = document.createElement('div');
        overlay.className = 'version-modal-overlay';
        if (forceUpdate) {
            overlay.classList.add('force-update');
        }

        // 创建弹框容器
        const modal = document.createElement('div');
        modal.className = 'version-modal';


        // 创建弹框内容
        const modalContent = document.createElement('div');
        modalContent.className = 'version-modal-content';

        // 右上角关闭按钮（仅非强制更新时显示）
        let closeBtn = null;
        if (!forceUpdate) {
            closeBtn = document.createElement('button');
            closeBtn.className = 'version-modal-close-btn';
            closeBtn.innerHTML = '&times;';
            closeBtn.title = '关闭';
            closeBtn.onclick = function(e) {
                e.stopPropagation();
                closeModal();
            };
            modal.appendChild(closeBtn);
        }

        // 标题
        const title = document.createElement('h3');
        title.className = 'version-modal-title';
        title.textContent = forceUpdate ? '发现新版本（必须更新）' : '发现新版本';

        // 消息
        const message = document.createElement('div');
        message.className = 'version-modal-message';
        if (forceUpdate) {
            message.innerHTML = `
                <p>检测到应用有新版本 <strong>v${version}</strong></p>
                <p>为了您的使用体验，必须更新到最新版本</p>
            `;
        } else {
            message.innerHTML = `
                <p>检测到应用有新版本 <strong>v${version}</strong></p>
                <p>建议您更新到最新版本以获得更好的体验</p>
            `;
        }

        // 按钮容器
        const buttonContainer = document.createElement('div');
        buttonContainer.className = 'version-modal-buttons';

        // 进度条区域（默认隐藏）
        const progressArea = document.createElement('div');
        progressArea.className = 'version-download-progress';
        progressArea.style.display = 'none';

        const progressLabel = document.createElement('div');
        progressLabel.className = 'version-download-label';
        progressLabel.textContent = '正在下载安装包...';

        const progressBarWrap = document.createElement('div');
        progressBarWrap.className = 'version-download-bar-wrap';

        const progressBar = document.createElement('div');
        progressBar.className = 'version-download-bar';

        const progressText = document.createElement('span');
        progressText.className = 'version-download-text';
        progressText.textContent = '0%';

        progressBarWrap.appendChild(progressBar);
        progressArea.appendChild(progressLabel);
        progressArea.appendChild(progressBarWrap);
        progressArea.appendChild(progressText);

        // 下载按钮
        const downloadBtn = document.createElement('button');
        downloadBtn.className = 'version-modal-btn version-modal-btn-primary';
        downloadBtn.textContent = '立即下载';
        downloadBtn.onclick = function() {
            if (downloadBtn.disabled) return;
            downloadBtn.disabled = true;
            downloadBtn.textContent = '下载中...';
            progressArea.style.display = 'block';
            progressBar.style.width = '0%';
            progressText.textContent = '0%';
            progressLabel.textContent = '正在下载安装包...';

            fetch(VERSION_CHECK_CONFIG.downloadUrl, { cache: 'no-cache' })
                .then(function(response) {
                    if (!response.ok) {
                        throw new Error('服务器返回错误（' + response.status + '），安装包可能不存在或链接已失效');
                    }

                    // 校验 Content-Type：必须是二进制/可执行文件类型
                    const contentType = (response.headers.get('Content-Type') || '').toLowerCase();
                    const validTypes = [
                        'application/octet-stream',
                        'application/x-msdownload',
                        'application/x-msdos-program',
                        'application/exe',
                        'application/x-exe',
                        'application/vnd.microsoft.portable-executable',
                        'binary/octet-stream'
                    ];
                    const isValidType = validTypes.some(function(t) { return contentType.indexOf(t) !== -1; });
                    if (!isValidType) {
                        throw new Error('安装包可能不存在或链接已失效（下载链接类型: ' + (contentType || '未知') + '）');
                    }

                    // 校验 Content-Length：安装包通常大于 1MB，排除错误页面等小文件
                    const contentLength = response.headers.get('Content-Length');
                    const total = contentLength ? parseInt(contentLength, 10) : 0;
                    if (total > 0 && total < 1024 * 1024) {
                        throw new Error('下载内容异常，文件过小（' + (total / 1024).toFixed(1) + ' KB），安装包可能不存在或链接已失效');
                    }

                    const reader = response.body.getReader();
                    const chunks = [];
                    let received = 0;

                    function pump() {
                        return reader.read().then(function(result) {
                            if (result.done) {
                                const blob = new Blob(chunks, { type: 'application/octet-stream' });
                                const url = URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = url;
                                link.download = "KXReader_ForWindows.exe";
                                link.style.display = 'none';
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);
                                setTimeout(function() { URL.revokeObjectURL(url); }, 10000);
                                progressBar.style.width = '100%';
                                progressText.textContent = '100%';
                                progressLabel.textContent = '下载完成！请打开安装包进行安装。';
                                progressLabel.style.color = '#0066FF';
                                downloadBtn.textContent = '已下载';
                                console.log('下载完成:', VERSION_CHECK_CONFIG.downloadUrl);
                                return;
                            }
                            chunks.push(result.value);
                            received += result.value.length;
                            if (total > 0) {
                                const pct = Math.round(received / total * 100);
                                progressBar.style.width = pct + '%';
                                progressText.textContent = pct + '%';
                                const mb = (received / 1024 / 1024).toFixed(1);
                                const totalMb = (total / 1024 / 1024).toFixed(1);
                                progressLabel.textContent = '正在下载安装包... ' + mb + ' MB / ' + totalMb + ' MB';
                            } else {
                                // 未知总大小时显示已下载量
                                const mb = (received / 1024 / 1024).toFixed(1);
                                progressLabel.textContent = '正在下载安装包... ' + mb + ' MB';
                                // 用动画条代替百分比
                                progressBar.style.width = '100%';
                                progressText.textContent = '';
                            }
                            return pump();
                        });
                    }
                    return pump();
                })
                .catch(function(err) {
                    console.error('下载出错:', err);
                    progressLabel.textContent = '下载失败，请稍后重试';
                    progressLabel.style.color = '#e53e3e';
                    progressBar.style.background = '#e53e3e';
                    downloadBtn.disabled = false;
                    downloadBtn.textContent = '重新下载';
                });
        };

        buttonContainer.appendChild(downloadBtn);

        // 如果不是强制更新，添加"忽略"按钮
        if (!forceUpdate) {
            const ignoreBtn = document.createElement('button');
            ignoreBtn.className = 'version-modal-btn version-modal-btn-secondary';
            ignoreBtn.textContent = '忽略当前版本';
            ignoreBtn.onclick = function() {
                setIgnoredVersion(version);
                closeModal();
            };
            buttonContainer.appendChild(ignoreBtn);
        }

        // 组装弹框
        modalContent.appendChild(title);
        modalContent.appendChild(message);
        modalContent.appendChild(progressArea);
        modalContent.appendChild(buttonContainer);
        modal.appendChild(modalContent);
        overlay.appendChild(modal);

        // 如果不是强制更新，点击遮罩层外部可以关闭
        if (!forceUpdate) {
            overlay.onclick = function(e) {
                if (e.target === overlay) {
                    closeModal();
                }
            };
        }

        function closeModal() {
            if (overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        }

        return overlay;
    }

    /**
     * 显示更新提示
     */
    function showUpdatePrompt(versionInfo) {
        const modal = createUpdateModal(versionInfo);
        if (modal) {
            document.body.appendChild(modal);
        }
    }

    /**
     * 执行版本检查
     */
    function checkVersion() {
        fetchVersionInfo().then(versionInfo => {
            if (versionInfo) {
                console.log('版本信息:', versionInfo);
                showUpdatePrompt(versionInfo);
            }
        });
    }

    // 页面加载完成后执行版本检查
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', checkVersion);
    } else {
        checkVersion();
    }

    // 暴露给全局，方便调试
    window.versionCheck = {
        check: checkVersion,
        clearIgnored: function() {
            localStorage.removeItem(VERSION_CHECK_CONFIG.ignoredVersionKey);
            console.log('已清除忽略的版本信息');
        }
    };

})();
