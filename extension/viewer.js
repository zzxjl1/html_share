// 观看模式页面脚本
(function() {
  'use strict';

  // 从URL获取房间ID
  const urlParams = new URLSearchParams(window.location.search);
  const roomId = urlParams.get('room');
  const wsBaseUrl = urlParams.get('ws') || 'ws://localhost:8000/ws';
  
  let ws = null;
  let userId = 'viewer-' + Math.random().toString(36).substr(2, 9);
  
  // 构建完整的WebSocket URL，包含user_id
  const wsUrl = wsBaseUrl + '/' + userId;

  const viewerFrame = document.getElementById('viewer-frame');
  const roomInfo = document.getElementById('room-info');
  const exitBtn = document.getElementById('exit-btn');
  const loading = document.getElementById('loading');
  const errorDiv = document.getElementById('error');
  const errorMessage = document.getElementById('error-message');
  const statusIndicator = document.getElementById('status-indicator');

  // 检查房间ID
  if (!roomId) {
    showError('缺少房间ID参数');
    return;
  }

  // 更新UI
  roomInfo.textContent = `观看房间: ${roomId}`;

  // 退出按钮
  exitBtn.addEventListener('click', () => {
    if (ws) {
      ws.close();
    }
    window.close();
  });

  // 连接WebSocket
  connectWebSocket();

  function connectWebSocket() {
    try {
      ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        console.log('[Viewer] WebSocket连接成功');
        statusIndicator.style.background = '#4caf50';
        
        // 加入房间
        sendMessage({
          type: 'join_room',
          room_id: roomId,
          user_id: userId
        });
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
      };

      ws.onerror = (error) => {
        console.error('[Viewer] WebSocket错误:', error);
        statusIndicator.style.background = '#f44336';
        showError('WebSocket连接错误');
      };

      ws.onclose = () => {
        console.log('[Viewer] WebSocket连接关闭');
        statusIndicator.style.background = '#999';
      };
    } catch (error) {
      console.error('[Viewer] 连接失败:', error);
      showError('无法连接到服务器: ' + error.message);
    }
  }

  function sendMessage(message) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function handleMessage(data) {
    console.log('[Viewer] 收到消息:', data.type, data);

    try {
      switch (data.type) {
        case 'joined_room':
          console.log('[Viewer] 成功加入房间');
          roomInfo.textContent = `观看房间: ${roomId} ✓`;
          break;

        case 'initial_state':
          console.log('[Viewer] 收到初始DOM', {
            hasDom: !!data.dom,
            domLength: data.dom?.length || 0,
            url: data.url
          });
          loading.style.display = 'none';
          // 保存base URL用于解析相对路径
          if (data.url) {
            setBaseUrl(data.url);
          }
          applyInitialDOM(data.dom, data.url);
          setupIframeInteraction();
          break;

        case 'dom_update':
          console.log('[Viewer] 收到DOM更新');
          updateDOM(data.dom);
          // DOM更新后需要重新设置交互监听器
          setupIframeInteraction();
          break;

        case 'dom_mutation':
          console.log('[Viewer] 收到DOM变化:', data.mutations.length);
          applyMutations(data.mutations);
          break;

        case 'scroll_update':
          syncScroll(data.scrollX, data.scrollY);
          break;

        case 'mouse_move':
          // 使用共享工具函数
          if (viewerFrame.contentDocument) {
            DOMSyncUtils.updateRemoteCursor(
              viewerFrame.contentDocument,
              data.user_id,
              data.x,
              data.y,
              data.elementPath
            );
          }
          break;

        case 'error':
          showError(data.message);
          break;
      }
    } catch (error) {
      console.error('[Viewer] Error handling message:', error, data);
      showError('处理消息失败: ' + error.message);
    }
  }

  function applyInitialDOM(html, url) {
    console.log('[Viewer] applyInitialDOM called', {
      hasFrame: !!viewerFrame,
      hasContentDocument: !!viewerFrame?.contentDocument,
      htmlLength: html?.length || 0
    });
    
    if (!viewerFrame) {
      console.error('[Viewer] viewerFrame not found');
      return;
    }
    
    if (!viewerFrame.contentDocument) {
      console.error('[Viewer] contentDocument not available');
      return;
    }

    try {
      // 使用共享工具函数注入CSP
      const modifiedHtml = DOMSyncUtils.injectCSP(html);
      console.log('[Viewer] CSP injected, writing to iframe');
      
      viewerFrame.contentDocument.open();
      viewerFrame.contentDocument.write(modifiedHtml);
      viewerFrame.contentDocument.close();

      console.log('[Viewer] HTML written to iframe');

      // 注入样式
      const style = viewerFrame.contentDocument.createElement('style');
      style.textContent = '* { pointer-events: auto; }';
      if (viewerFrame.contentDocument.head) {
        viewerFrame.contentDocument.head.appendChild(style);
        console.log('[Viewer] Style injected');
      }

      // 设置资源拦截
      setupResourceRelay();
      
      // DOM被完全重写后，需要重置交互设置标记
      iframeInteractionSetup = false;

      console.log('[Viewer] 初始DOM已应用');
    } catch (error) {
      console.error('[Viewer] Error applying initial DOM:', error);
      showError('应用DOM失败: ' + error.message);
    }
  }

  // 设置资源中继（仅拦截图片、JS、CSS加载失败）
  function setupResourceRelay() {
    if (!viewerFrame.contentDocument) {
      console.warn('[Viewer] Cannot setup resource relay: no contentDocument');
      return;
    }

    const doc = viewerFrame.contentDocument;
    
    // 拦截特定资源加载失败的情况
    doc.addEventListener('error', async (event) => {
      const target = event.target;
      
      // 判断是否是需要中继的资源类型
      const shouldRelay = isRelayableResource(target);
      
      if (!shouldRelay) {
        return; // 不是需要中继的资源，忽略
      }
      
      const originalUrl = getResourceUrl(target);
      
      if (!originalUrl || originalUrl.startsWith('data:') || originalUrl.startsWith('blob:')) {
        return; // 跳过data URL和blob URL
      }
      
      console.log('[Viewer] 资源加载失败，尝试中继:', {
        type: target.tagName,
        url: originalUrl
      });
      
      try {
        // 构建中继URL
        const relayUrl = `http://localhost:8000/relay/${roomId}/resource?url=${encodeURIComponent(originalUrl)}`;
        
        console.log('[Viewer] 请求中继资源:', relayUrl);
        
        // 通过服务端中继获取资源
        const response = await fetch(relayUrl);
        
        if (!response.ok) {
          console.error('[Viewer] 中继失败:', response.status, response.statusText);
          return;
        }
        
        // 转换为blob URL
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        
        // 更新元素
        applyRelayedResource(target, blobUrl);
        
        console.log('[Viewer] 资源中继成功:', originalUrl);
        
      } catch (error) {
        console.error('[Viewer] 资源中继错误:', error, originalUrl);
      }
    }, true); // 使用捕获阶段
    
    console.log('[Viewer] 资源中继已设置（仅图片、JS、CSS）');
  }

  // 判断是否是需要中继的资源类型
  function isRelayableResource(element) {
    if (!element || !element.tagName) {
      return false;
    }
    
    const tag = element.tagName.toUpperCase();
    
    // 图片资源
    if (tag === 'IMG' || tag === 'SOURCE') {
      return true;
    }
    
    // CSS样式表
    if (tag === 'LINK') {
      const rel = element.getAttribute('rel');
      return rel === 'stylesheet';
    }
    
    // JavaScript脚本
    if (tag === 'SCRIPT') {
      const src = element.getAttribute('src');
      return !!src; // 只处理外部脚本，不处理内联脚本
    }
    
    return false;
  }

  // 获取资源URL
  function getResourceUrl(element) {
    const tag = element.tagName.toUpperCase();
    
    if (tag === 'IMG' || tag === 'SOURCE' || tag === 'SCRIPT') {
      // 优先使用getAttribute获取原始URL，避免浏览器解析成chrome-extension://
      const attrUrl = element.getAttribute('src');
      if (attrUrl) {
        // 如果是相对URL，需要基于原始页面URL转换为绝对URL
        return resolveUrl(attrUrl);
      }
      return element.src;
    }
    
    if (tag === 'LINK') {
      const attrUrl = element.getAttribute('href');
      if (attrUrl) {
        return resolveUrl(attrUrl);
      }
      return element.href;
    }
    
    return null;
  }

  // 将相对URL转换为绝对URL（基于原始页面的URL）
  function resolveUrl(url) {
    if (!url) return null;
    
    // 已经是绝对URL（http://, https://, data:, blob:）
    if (/^(https?:|data:|blob:)/i.test(url)) {
      return url;
    }
    
    // chrome-extension:// 说明URL已经被浏览器错误解析
    // 这种情况下我们无法恢复原始URL，只能返回并让后续处理跳过
    if (url.startsWith('chrome-extension://')) {
      console.warn('[Viewer] Detected chrome-extension URL, skipping:', url);
      return null;
    }
    
    // 相对URL需要基于主持人页面的baseURL
    // 从initial_state消息中获取的url作为base
    const baseUrl = getBaseUrl();
    if (baseUrl) {
      try {
        return new URL(url, baseUrl).href;
      } catch (e) {
        console.warn('[Viewer] Failed to resolve URL:', url, baseUrl, e);
        return url;
      }
    }
    
    return url;
  }

  // 获取基准URL（从initial_state保存的URL）
  let savedBaseUrl = null;
  function getBaseUrl() {
    return savedBaseUrl;
  }

  function setBaseUrl(url) {
    savedBaseUrl = url;
    console.log('[Viewer] Base URL set to:', url);
  }

  // 应用中继获取的资源
  function applyRelayedResource(element, blobUrl) {
    const tag = element.tagName.toUpperCase();
    
    if (tag === 'IMG') {
      element.src = blobUrl;
    } 
    else if (tag === 'SOURCE') {
      element.src = blobUrl;
      // 重新加载父元素（video/audio/picture）
      const parent = element.parentElement;
      if (parent && (parent.tagName === 'VIDEO' || parent.tagName === 'AUDIO' || parent.tagName === 'PICTURE')) {
        parent.load();
      }
    }
    else if (tag === 'LINK') {
      // 创建新的样式表链接
      const newLink = element.cloneNode(true);
      newLink.href = blobUrl;
      element.parentNode.replaceChild(newLink, element);
    }
    else if (tag === 'SCRIPT') {
      // 创建新的脚本标签
      const newScript = document.createElement('script');
      newScript.src = blobUrl;
      // 复制其他属性
      Array.from(element.attributes).forEach(attr => {
        if (attr.name !== 'src') {
          newScript.setAttribute(attr.name, attr.value);
        }
      });
      element.parentNode.replaceChild(newScript, element);
    }
  }


  function updateDOM(html) {
    // 复用 applyInitialDOM
    applyInitialDOM(html);
  }

  function applyMutations(mutations) {
    if (!viewerFrame.contentDocument) {
      console.log('[Viewer] iframe未就绪');
      return;
    }

    mutations.forEach(mutation => {
      try {
        applyMutation(viewerFrame.contentDocument, mutation);
      } catch (e) {
        console.error('[Viewer] 应用变化失败:', e, mutation);
      }
    });
  }

  function applyMutation(doc, mutation) {
    const targetElement = findElementByPath(doc, mutation.target);
    
    if (!targetElement) {
      console.warn('[Viewer] 找不到目标元素:', mutation.target);
      return;
    }

    switch (mutation.type) {
      case 'childList':
        if (mutation.removedNodes && mutation.removedNodes.length > 0) {
          mutation.removedNodes.forEach(nodeData => {
            removeNodeFromElement(targetElement, nodeData);
          });
        }
        
        if (mutation.addedNodes && mutation.addedNodes.length > 0) {
          mutation.addedNodes.forEach(nodeData => {
            if (nodeData) {
              // 使用共享工具函数
              const newNode = DOMSyncUtils.deserializeNode(doc, nodeData);
              if (newNode) {
                targetElement.appendChild(newNode);
              }
            }
          });
        }
        break;

      case 'attributes':
        if (mutation.attributeName && mutation.newValue !== undefined) {
          targetElement.setAttribute(mutation.attributeName, mutation.newValue);
        }
        break;

      case 'characterData':
        if (mutation.newValue !== undefined) {
          targetElement.textContent = mutation.newValue;
        }
        break;
    }
  }

  function findElementByPath(doc, path) {
    try {
      if (path === 'html') {
        return doc.documentElement;
      }
      return doc.querySelector(path);
    } catch (e) {
      console.error('[Viewer] 无效的路径:', path, e);
      return null;
    }
  }

  function deserializeNode(doc, nodeData) {
    if (!nodeData) return null;

    if (nodeData.nodeType === 3) {
      return doc.createTextNode(nodeData.textContent || '');
    } else if (nodeData.nodeType === 1) {
      const element = doc.createElement(nodeData.tagName);
      
      if (nodeData.attributes) {
        nodeData.attributes.forEach(attr => {
          try {
            element.setAttribute(attr.name, attr.value);
          } catch (e) {
            console.warn('[Viewer] 设置属性失败:', attr.name, e);
          }
        });
      }
      
      if (nodeData.innerHTML) {
        element.innerHTML = nodeData.innerHTML;
      }
      
      return element;
    }

    return null;
  }

  function removeNodeFromElement(parent, nodeData) {
    if (!nodeData || !parent) return;

    if (nodeData.nodeType === 3) {
      const textNodes = Array.from(parent.childNodes).filter(n => n.nodeType === 3);
      textNodes.forEach(node => {
        if (node.textContent === nodeData.textContent) {
          parent.removeChild(node);
        }
      });
    } else if (nodeData.nodeType === 1) {
      const elements = Array.from(parent.children);
      elements.forEach(element => {
        if (element.tagName.toLowerCase() === nodeData.tagName.toLowerCase()) {
          parent.removeChild(element);
        }
      });
    }
  }

  function syncScroll(scrollX, scrollY) {
    if (viewerFrame.contentWindow) {
      viewerFrame.contentWindow.scrollTo(scrollX, scrollY);
    }
  }

  // 已移至 utils.js 的共享函数：
  // - updateRemoteCursor -> DOMSyncUtils.updateRemoteCursor
  // - highlightElement -> DOMSyncUtils.highlightElement  
  // - deserializeNode -> DOMSyncUtils.deserializeNode
  // - getElementPath -> DOMSyncUtils.getElementPath
  // - isDOMSyncElement -> DOMSyncUtils.isDOMSyncElement
  // - serializeNode -> DOMSyncUtils.serializeNode

  // 标记是否已经设置了iframe交互
  let iframeInteractionSetup = false;

  function setupIframeInteraction() {
    if (!viewerFrame.contentDocument) {
      console.warn('[Viewer] Cannot setup iframe interaction: no contentDocument');
      return;
    }

    // 如果已经设置过，先移除旧的监听器
    if (iframeInteractionSetup) {
      console.log('[Viewer] Iframe interaction already setup, skipping duplicate setup');
      return;
    }

    const doc = viewerFrame.contentDocument;

    // 定义处理函数（保存引用以便后续移除）
    const handleClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      
      // 使用共享工具函数
      const target = DOMSyncUtils.getElementPath(e.target, doc.documentElement);
      sendMessage({
        type: 'viewer_interaction',
        event_type: 'click',
        target: target,
        data: {
          clientX: e.clientX,
          clientY: e.clientY,
          button: e.button
        }
      });
    };

    const handleInput = (e) => {
      // 使用共享工具函数
      const target = DOMSyncUtils.getElementPath(e.target, doc.documentElement);
      sendMessage({
        type: 'viewer_interaction',
        event_type: 'input',
        target: target,
        data: {
          value: e.target.value
        }
      });
    };

    // 拦截点击事件
    doc.addEventListener('click', handleClick, true);

    // 拦截输入事件
    doc.addEventListener('input', handleInput, true);

    // 监听鼠标移动 - 使用共享的鼠标跟踪器
    DOMSyncUtils.createMouseTracker(doc, (x, y, elementPath) => {
      sendMessage({
        type: 'mouse_move',
        x: x,
        y: y,
        elementPath: elementPath,
        user_id: userId
      });
    }, {
      throttleInterval: 16 // 60fps，与主持人端一致
    });

    iframeInteractionSetup = true;
    console.log('[Viewer] iframe交互已设置');
  }

  // hashCode 和 getElementPath 已移至 DOMSyncUtils

  function showError(message) {
    errorMessage.textContent = message;
    errorDiv.style.display = 'block';
    loading.style.display = 'none';
  }
})();
