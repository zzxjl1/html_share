// DOM Sync Content Script
(function() {
  'use strict';

  const WS_SERVER = 'ws://localhost:8000/ws/';
  let ws = null;
  let userId = generateUserId();
  let roomId = null;
  let role = null; // 'host' or 'viewer'
  let isActive = false;
  let mutationObserver = null;
  let mousePositions = new Map(); // 存储其他用户的鼠标位置

  // 生成唯一用户ID
  function generateUserId() {
    return 'user_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
  }

  // 连接WebSocket
  function connectWebSocket() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      return;
    }

    ws = new WebSocket(WS_SERVER + userId);

    ws.onopen = () => {
      console.log('[DOM Sync] WebSocket连接成功');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleMessage(data);
      } catch (e) {
        console.error('[DOM Sync] 消息解析错误:', e);
      }
    };

    ws.onerror = (error) => {
      console.error('[DOM Sync] WebSocket错误:', error);
    };

    ws.onclose = () => {
      console.log('[DOM Sync] WebSocket连接关闭');
      if (isActive) {
        // 尝试重连
        setTimeout(connectWebSocket, 3000);
      }
    };
  }

  // 处理收到的消息
  function handleMessage(data) {
    switch (data.type) {
      case 'room_created':
        roomId = data.room_id;
        role = data.role;
        notifyUser('房间创建成功！房间ID: ' + roomId);
        startHostMode();
        break;

      case 'joined_room':
        roomId = data.room_id;
        role = data.role;
        notifyUser('成功加入房间: ' + roomId);
        // 在新窗口中打开观看模式
        openViewerWindow(roomId);
        // 关闭WebSocket连接，因为新窗口会建立自己的连接
        if (ws) {
          ws.close();
          ws = null;
        }
        break;

      case 'initial_state':
        if (role === 'viewer') {
          applyInitialDOM(data.dom, data.url);
        }
        break;

      case 'dom_update':
        if (role === 'viewer') {
          updateDOM(data.dom);
        }
        break;

      case 'dom_mutation':
        if (role === 'viewer') {
          applyMutations(data.mutations);
        }
        break;

      case 'scroll_update':
        if (role === 'viewer') {
          window.scrollTo(data.scrollX, data.scrollY);
        }
        break;

      case 'mouse_move':
        // 使用共享工具函数
        DOMSyncUtils.updateRemoteCursor(document, data.user_id, data.x, data.y, data.elementPath);
        break;

      case 'viewer_interaction':
        if (role === 'host') {
          executeViewerInteraction(data);
        }
        break;

      case 'user_joined':
        console.log('[DOM Sync] 用户加入:', data.user_id);
        // 如果是主持人，重新发送DOM给新加入的用户
        if (role === 'host') {
          console.log('[DOM Sync] 检测到新用户，重新发送DOM');
          sendInitialDOM();
        }
        break;

      case 'request_dom':
        console.log('[DOM Sync] 服务器请求发送DOM:', data.message);
        if (role === 'host') {
          console.log('[DOM Sync] 响应DOM请求');
          sendInitialDOM();
        }
        break;

      case 'resource_request':
        console.log('[DOM Sync] 收到资源请求:', data.url);
        if (role === 'host') {
          handleResourceRequest(data.request_id, data.url);
        }
        break;

      case 'user_left':
        console.log('[DOM Sync] 用户离开:', data.user_id);
        removeRemoteCursor(data.user_id);
        break;

      case 'room_closed':
        notifyUser('房间已关闭: ' + data.message);
        stopSync();
        break;

      case 'error':
        notifyUser('错误: ' + data.message);
        break;
    }
  }

  // 启动主持人模式
  function startHostMode() {
    console.log('[DOM Sync] 启动主持人模式');
    
    // 延迟发送初始DOM，确保页面完全加载
    setTimeout(() => {
      console.log('[DOM Sync] 发送初始DOM');
      sendInitialDOM();
    }, 500);

    // 监听DOM变化
    observeDOM();

    // 监听滚动事件
    let scrollTimeout;
    window.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        sendMessage({
          type: 'scroll_update',
          scrollX: window.scrollX,
          scrollY: window.scrollY
        });
      }, 100);
    }, { passive: true });

    // 监听鼠标移动
    trackMousePosition();
  }

  // 在新窗口打开观看模式
  function openViewerWindow(roomId) {
    // 获取扩展的URL
    const viewerUrl = chrome.runtime.getURL('viewer.html');
    const wsUrl = 'ws://localhost:8000/ws';
    
    // 构建完整URL，包含房间ID和WebSocket地址
    const fullUrl = `${viewerUrl}?room=${roomId}&ws=${encodeURIComponent(wsUrl)}`;
    
    // 打开新窗口
    window.open(fullUrl, '_blank', 'width=1200,height=800');
    
    console.log('[DOM Sync] 观看窗口已打开:', roomId);
  }

  // 启动观众模式（已废弃，现在使用新窗口）
  function startViewerMode() {
    console.log('[DOM Sync] 启动观众模式');
    
    // 创建查看器容器
    createViewerContainer();

    // 拦截交互事件并转发
    interceptInteractions();

    // 监听鼠标移动
    trackMousePosition();
  }

  // 发送初始DOM
  function sendInitialDOM() {
    // 检查是否在房间中
    if (!roomId) {
      console.warn('[DOM Sync] 无法发送DOM：未加入房间');
      return;
    }
    
    // 检查是否为主持人
    if (role !== 'host') {
      console.warn('[DOM Sync] 无法发送DOM：只有主持人可以发送');
      return;
    }
    
    // 检查WebSocket连接
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      console.warn('[DOM Sync] 无法发送DOM：WebSocket未连接');
      return;
    }
    
    const dom = document.documentElement.outerHTML;
    const url = window.location.href;
    
    console.log('[DOM Sync] 准备发送DOM', {
      domLength: dom.length,
      url: url,
      roomId: roomId,
      role: role
    });
    
    if (!dom || dom.length < 100) {
      console.warn('[DOM Sync] DOM内容太短，可能还未加载完成:', dom.length);
      return;
    }
    
    sendMessage({
      type: 'dom_update',
      dom: dom,
      url: url,
      timestamp: Date.now()
    });
    
    console.log('[DOM Sync] DOM已发送');
  }

  // 使用共享工具函数代替本地函数
  // isDOMSyncElement -> DOMSyncUtils.isDOMSyncElement
  const isDOMSyncElement = DOMSyncUtils.isDOMSyncElement;

  // 监听DOM变化
  function observeDOM() {
    if (mutationObserver) {
      mutationObserver.disconnect();
    }

    let mutationBuffer = [];
    let mutationTimeout = null;

    mutationObserver = new MutationObserver((mutations) => {
      // 过滤掉DOM Sync自己添加的元素变化
      const filteredMutations = mutations.filter(mutation => {
        const target = mutation.target;
        
        // 检查目标元素是否是DOM Sync的元素
        if (isDOMSyncElement(target)) {
          return false;
        }
        
        // 检查添加的节点中是否包含DOM Sync元素
        if (mutation.addedNodes && mutation.addedNodes.length > 0) {
          const hasOnlyDOMSyncNodes = Array.from(mutation.addedNodes).every(node => 
            isDOMSyncElement(node)
          );
          if (hasOnlyDOMSyncNodes) {
            return false;
          }
        }
        
        // 检查删除的节点中是否包含DOM Sync元素
        if (mutation.removedNodes && mutation.removedNodes.length > 0) {
          const hasOnlyDOMSyncNodes = Array.from(mutation.removedNodes).every(node => 
            isDOMSyncElement(node)
          );
          if (hasOnlyDOMSyncNodes) {
            return false;
          }
        }
        
        return true;
      });

      if (filteredMutations.length === 0) return;

      const serializedMutations = filteredMutations.map(mutation => ({
        type: mutation.type,
        target: getElementPath(mutation.target),
        addedNodes: Array.from(mutation.addedNodes)
          .filter(node => !isDOMSyncElement(node))
          .map(node => serializeNode(node)),
        removedNodes: Array.from(mutation.removedNodes)
          .filter(node => !isDOMSyncElement(node))
          .map(node => serializeNode(node)),
        attributeName: mutation.attributeName,
        attributeValue: mutation.attributeName ? 
          mutation.target.getAttribute(mutation.attributeName) : null,
        oldValue: mutation.oldValue,
        newValue: mutation.type === 'characterData' ? mutation.target.textContent : null
      })).filter(mutation => {
        // 过滤掉空的变化（添加和删除的节点都被过滤后）
        if (mutation.type === 'childList') {
          return mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0;
        }
        return true;
      });

      // 批量发送变化（防止过于频繁）
      if (serializedMutations.length > 0) {
        mutationBuffer.push(...serializedMutations);
      }
      
      clearTimeout(mutationTimeout);
      mutationTimeout = setTimeout(() => {
        if (mutationBuffer.length > 0) {
          console.log('[DOM Sync] 发送DOM变化:', mutationBuffer.length);
          sendMessage({
            type: 'dom_mutation',
            mutations: mutationBuffer,
            timestamp: Date.now()
          });
          mutationBuffer = [];
        }
      }, 100); // 100ms批量发送
    });

    mutationObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeOldValue: true,
      characterDataOldValue: true
    });
  }

  // 获取元素路径
  function getElementPath(element) {
    if (!element || element === document.documentElement) {
      return 'html';
    }
    
    const path = [];
    let current = element;
    
    while (current && current !== document.documentElement) {
      let selector = current.tagName.toLowerCase();
      
      if (current.id) {
        selector += '#' + current.id;
        path.unshift(selector);
        break;
      } else {
        let sibling = current;
        let nth = 1;
        while (sibling.previousElementSibling) {
          sibling = sibling.previousElementSibling;
          if (sibling.tagName === current.tagName) nth++;
        }
        selector += `:nth-of-type(${nth})`;
        path.unshift(selector);
      }
      
      current = current.parentElement;
    }
    
    return path.join(' > ');
  }

  // 序列化节点
  function serializeNode(node) {
    if (!node) return null;
    
    if (node.nodeType === Node.TEXT_NODE) {
      return {
        nodeType: 3,
        textContent: node.textContent
      };
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      return {
        nodeType: 1,
        tagName: node.tagName,
        attributes: Array.from(node.attributes || []).map(attr => ({
          name: attr.name,
          value: attr.value
        })),
        innerHTML: node.innerHTML
      };
    }
    
    return null;
  }

  // 应用初始DOM
  function applyInitialDOM(html, url) {
    const viewerFrame = document.getElementById('dom-sync-viewer-frame');
    if (viewerFrame && viewerFrame.contentDocument) {
      // 在HTML中注入CSP meta标签以允许内联脚本
      let modifiedHtml = html;
      
      // 如果HTML中没有<head>标签，添加一个
      if (!modifiedHtml.includes('<head>')) {
        modifiedHtml = modifiedHtml.replace('<html', '<html><head></head');
      }
      
      // 在<head>中注入CSP meta标签
      const cspMeta = '<meta http-equiv="Content-Security-Policy" content="script-src \'self\' \'unsafe-inline\' \'unsafe-eval\'; style-src \'self\' \'unsafe-inline\';">';
      modifiedHtml = modifiedHtml.replace('</head>', cspMeta + '</head>');
      
      viewerFrame.contentDocument.open();
      viewerFrame.contentDocument.write(modifiedHtml);
      viewerFrame.contentDocument.close();
      
      // 注入样式，禁用指针事件（观众无法直接交互）
      const style = viewerFrame.contentDocument.createElement('style');
      style.textContent = '* { pointer-events: auto; }';
      if (viewerFrame.contentDocument.head) {
        viewerFrame.contentDocument.head.appendChild(style);
      }
    }
  }

  // 处理资源请求（主持人端）
  async function handleResourceRequest(requestId, url) {
    console.log('[DOM Sync] 处理资源请求:', { requestId, url });
    
    // 检测并过滤无效URL
    if (!url || url.startsWith('chrome-extension://')) {
      console.error('[DOM Sync] 无效的资源URL（chrome-extension）:', url);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'resource_response',
          request_id: requestId,
          error: 'Invalid URL: chrome-extension not supported'
        }));
      }
      return;
    }
    
    try {
      // 如果是相对URL，基于当前页面URL解析为绝对URL
      let absoluteUrl = url;
      if (!/^(https?:|data:|blob:)/i.test(url)) {
        absoluteUrl = new URL(url, window.location.href).href;
        console.log('[DOM Sync] 相对URL转绝对URL:', url, '→', absoluteUrl);
      }
      
      // 获取资源
      const response = await fetch(absoluteUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      // 获取二进制数据
      const blob = await response.blob();
      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      
      // 转换为base64
      const reader = new FileReader();
      reader.onloadend = function() {
        const base64Data = reader.result.split(',')[1]; // 移除 data:xxx;base64, 前缀
        
        // 发送资源响应
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'resource_response',
            request_id: requestId,
            data: base64Data,
            content_type: contentType
          }));
          console.log('[DOM Sync] 资源响应已发送:', {
            requestId,
            size: base64Data.length,
            contentType
          });
        }
      };
      
      reader.readAsDataURL(blob);
      
    } catch (error) {
      console.error('[DOM Sync] 资源获取失败:', error);
      
      // 发送错误响应
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'resource_response',
          request_id: requestId,
          error: error.message
        }));
      }
    }
  }


  // 更新DOM
  function updateDOM(html) {
    const viewerFrame = document.getElementById('dom-sync-viewer-frame');
    if (viewerFrame && viewerFrame.contentDocument) {
      // 在HTML中注入CSP meta标签以允许内联脚本
      let modifiedHtml = html;
      
      // 如果HTML中没有<head>标签，添加一个
      if (!modifiedHtml.includes('<head>')) {
        modifiedHtml = modifiedHtml.replace('<html', '<html><head></head');
      }
      
      // 在<head>中注入CSP meta标签
      const cspMeta = '<meta http-equiv="Content-Security-Policy" content="script-src \'self\' \'unsafe-inline\' \'unsafe-eval\'; style-src \'self\' \'unsafe-inline\';">';
      modifiedHtml = modifiedHtml.replace('</head>', cspMeta + '</head>');
      
      viewerFrame.contentDocument.open();
      viewerFrame.contentDocument.write(modifiedHtml);
      viewerFrame.contentDocument.close();
    }
  }

  // 应用DOM变化
  function applyMutations(mutations) {
    const viewerFrame = document.getElementById('dom-sync-viewer-frame');
    if (!viewerFrame || !viewerFrame.contentDocument) {
      console.log('[DOM Sync] iframe未就绪');
      return;
    }

    console.log('[DOM Sync] 应用DOM变化:', mutations.length);
    
    mutations.forEach(mutation => {
      try {
        applyMutation(viewerFrame.contentDocument, mutation);
      } catch (e) {
        console.error('[DOM Sync] 应用变化失败:', e, mutation);
      }
    });
  }

  // 应用单个DOM变化
  function applyMutation(doc, mutation) {
    const targetElement = findElementByPath(doc, mutation.target);
    
    if (!targetElement) {
      console.warn('[DOM Sync] 找不到目标元素:', mutation.target);
      return;
    }

    switch (mutation.type) {
      case 'childList':
        // 处理子节点的添加和删除
        if (mutation.removedNodes && mutation.removedNodes.length > 0) {
          mutation.removedNodes.forEach(nodeData => {
            removeNodeFromElement(targetElement, nodeData);
          });
        }
        
        if (mutation.addedNodes && mutation.addedNodes.length > 0) {
          mutation.addedNodes.forEach(nodeData => {
            if (nodeData) {
              const newNode = deserializeNode(doc, nodeData);
              if (newNode) {
                targetElement.appendChild(newNode);
              }
            }
          });
        }
        break;

      case 'attributes':
        // 处理属性变化
        if (mutation.attributeName) {
          if (mutation.attributeValue === null) {
            targetElement.removeAttribute(mutation.attributeName);
          } else {
            targetElement.setAttribute(mutation.attributeName, mutation.attributeValue);
          }
        }
        break;

      case 'characterData':
        // 处理文本内容变化
        if (targetElement.nodeType === Node.TEXT_NODE) {
          targetElement.textContent = mutation.newValue || '';
        }
        break;
    }
  }

  // 根据路径查找元素
  function findElementByPath(doc, path) {
    if (!path || path === 'html') {
      return doc.documentElement;
    }
    
    try {
      // 尝试直接使用querySelector
      return doc.querySelector(path);
    } catch (e) {
      console.warn('[DOM Sync] 选择器无效:', path, e);
      return null;
    }
  }

  // 从元素中移除节点
  function removeNodeFromElement(element, nodeData) {
    if (!nodeData) return;
    
    // 根据节点类型和内容查找并移除
    if (nodeData.nodeType === 3) {
      // 文本节点
      const textNodes = Array.from(element.childNodes).filter(n => n.nodeType === Node.TEXT_NODE);
      const matchingNode = textNodes.find(n => n.textContent === nodeData.textContent);
      if (matchingNode) {
        element.removeChild(matchingNode);
      }
    } else if (nodeData.nodeType === 1) {
      // 元素节点
      const childElements = Array.from(element.children);
      const matchingElement = childElements.find(el => 
        el.tagName === nodeData.tagName && el.innerHTML === nodeData.innerHTML
      );
      if (matchingElement) {
        element.removeChild(matchingElement);
      }
    }
  }

  // 反序列化节点（从序列化数据创建DOM节点）
  function deserializeNode(doc, nodeData) {
    if (!nodeData) return null;
    
    if (nodeData.nodeType === 3) {
      // 文本节点
      return doc.createTextNode(nodeData.textContent || '');
    } else if (nodeData.nodeType === 1) {
      // 元素节点
      const element = doc.createElement(nodeData.tagName);
      
      // 设置属性
      if (nodeData.attributes && Array.isArray(nodeData.attributes)) {
        nodeData.attributes.forEach(attr => {
          try {
            element.setAttribute(attr.name, attr.value);
          } catch (e) {
            console.warn('[DOM Sync] 设置属性失败:', attr, e);
          }
        });
      }
      
      // 设置innerHTML（包含子节点）
      if (nodeData.innerHTML) {
        try {
          element.innerHTML = nodeData.innerHTML;
        } catch (e) {
          console.warn('[DOM Sync] 设置innerHTML失败:', e);
        }
      }
      
      return element;
    }
    
    return null;
  }

  // 创建观众容器
  function createViewerContainer() {
    // 创建全屏iframe来显示共享的页面
    const container = document.createElement('div');
    container.id = 'dom-sync-viewer-container';
    container.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      z-index: 2147483647;
      background: white;
    `;

    const frame = document.createElement('iframe');
    frame.id = 'dom-sync-viewer-frame';
    frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals';
    frame.style.cssText = `
      width: 100%;
      height: calc(100% - 40px);
      border: none;
    `;

    const toolbar = document.createElement('div');
    toolbar.style.cssText = `
      height: 40px;
      background: #333;
      color: white;
      display: flex;
      align-items: center;
      padding: 0 15px;
      font-family: Arial, sans-serif;
    `;
    toolbar.innerHTML = `
      <span style="flex: 1;">🔴 观看模式 - 房间: ${roomId}</span>
      <button id="dom-sync-exit" style="
        background: #f44336;
        color: white;
        border: none;
        padding: 5px 15px;
        border-radius: 4px;
        cursor: pointer;
      ">退出</button>
    `;

    container.appendChild(toolbar);
    container.appendChild(frame);
    document.body.appendChild(container);

    // 退出按钮
    document.getElementById('dom-sync-exit').addEventListener('click', () => {
      stopSync();
    });

    // 为iframe设置鼠标追踪（当iframe加载完成后）
    frame.addEventListener('load', () => {
      setupIframeMouseTracking(frame);
    });
  }

  // 拦截交互事件
  function interceptInteractions() {
    const viewerFrame = document.getElementById('dom-sync-viewer-frame');
    if (!viewerFrame) return;

    viewerFrame.addEventListener('load', () => {
      const doc = viewerFrame.contentDocument;
      if (!doc) return;

      // 拦截点击事件
      doc.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const target = getElementPath(e.target);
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
      }, true);

      // 拦截输入事件
      doc.addEventListener('input', (e) => {
        const target = getElementPath(e.target);
        sendMessage({
          type: 'viewer_interaction',
          event_type: 'input',
          target: target,
          data: {
            value: e.target.value
          }
        });
      }, true);

      // 拦截滚动事件
      doc.addEventListener('scroll', (e) => {
        sendMessage({
          type: 'viewer_interaction',
          event_type: 'scroll',
          target: 'window',
          data: {
            scrollX: doc.documentElement.scrollLeft || doc.body.scrollLeft,
            scrollY: doc.documentElement.scrollTop || doc.body.scrollTop
          }
        });
      }, true);
    });
  }

  // 为iframe设置鼠标追踪
  function setupIframeMouseTracking(iframe) {
    const doc = iframe.contentDocument;
    if (!doc) return;

    let mouseTimeout;
    
    // 监听iframe内部的鼠标移动
    doc.addEventListener('mousemove', (e) => {
      clearTimeout(mouseTimeout);
      mouseTimeout = setTimeout(() => {
        // 使用iframe内的页面坐标
        const x = e.pageX || (e.clientX + doc.documentElement.scrollLeft);
        const y = e.pageY || (e.clientY + doc.documentElement.scrollTop);
        
        // 获取当前悬浮的元素路径
        const elementPath = e.target ? getElementPath(e.target) : null;
        
        sendMessage({
          type: 'mouse_move',
          x: x,
          y: y,
          elementPath: elementPath,
          scrollX: doc.documentElement.scrollLeft,
          scrollY: doc.documentElement.scrollTop
        });
      }, 50);
    }, { passive: true });
  }

  // 执行观众的交互操作
  function executeViewerInteraction(data) {
    try {
      const element = document.querySelector(data.target);
      if (!element) return;

      switch (data.event_type) {
        case 'click':
          element.click();
          break;
        case 'input':
          element.value = data.data.value;
          element.dispatchEvent(new Event('input', { bubbles: true }));
          break;
        case 'scroll':
          window.scrollTo(data.data.scrollX, data.data.scrollY);
          break;
      }
    } catch (e) {
      console.error('[DOM Sync] 执行交互失败:', e);
    }
  }

  // 追踪鼠标位置
  // 跟踪鼠标位置（主持人端）
  function trackMousePosition() {
    // 使用共享工具函数创建鼠标跟踪器
    DOMSyncUtils.createMouseTracker(document, (x, y, elementPath, scrollX, scrollY) => {
      sendMessage({
        type: 'mouse_move',
        x: x,
        y: y,
        elementPath: elementPath,
        scrollX: scrollX,
        scrollY: scrollY
      });
    }, {
      throttleInterval: 16 // 60fps
    });
  }

  // 更新远程光标（使用共享工具函数）
  function updateRemoteCursor(userId, x, y, elementPath) {
    DOMSyncUtils.updateRemoteCursor(document, userId, x, y, elementPath);
  }

  // 移除远程光标
  function removeRemoteCursor(userId) {
    const cursor = document.getElementById('cursor-' + userId);
    if (cursor) {
      cursor.remove();
      mousePositions.delete(userId);
    }
    
    // 同时移除高亮元素
    const highlight = document.getElementById('highlight-' + userId);
    if (highlight) {
      highlight.remove();
    }
  }

  // 发送消息
  function sendMessage(message) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  // 通知用户
  function notifyUser(message) {
    console.log('[DOM Sync]', message);
    
    const notification = document.createElement('div');
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #323232;
      color: white;
      padding: 15px 20px;
      border-radius: 4px;
      z-index: 2147483647;
      font-family: Arial, sans-serif;
      box-shadow: 0 4px 6px rgba(0,0,0,0.3);
    `;
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
      notification.remove();
    }, 3000);
  }

  // 停止同步
  function stopSync() {
    isActive = false;
    
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }

    if (ws) {
      sendMessage({ type: 'leave_room' });
      ws.close();
      ws = null;
    }

    // 移除观众容器
    const container = document.getElementById('dom-sync-viewer-container');
    if (container) {
      container.remove();
    }

    // 移除所有远程光标和高亮
    mousePositions.forEach((cursor, userId) => {
      removeRemoteCursor(userId);
      // 移除对应的高亮元素
      const highlight = document.getElementById('highlight-' + userId);
      if (highlight) {
        highlight.remove();
      }
    });

    roomId = null;
    role = null;
  }

  // 监听来自popup的消息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'create_room') {
      isActive = true;
      connectWebSocket();
      
      // 等待连接建立后创建房间
      const checkConnection = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          clearInterval(checkConnection);
          sendMessage({ type: 'create_room' });
          sendResponse({ success: true });
        }
      }, 100);
      
      return true;
    } else if (message.action === 'join_room') {
      isActive = true;
      connectWebSocket();
      
      const checkConnection = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          clearInterval(checkConnection);
          sendMessage({
            type: 'join_room',
            room_id: message.roomId
          });
          sendResponse({ success: true });
        }
      }, 100);
      
      return true;
    } else if (message.action === 'stop_sync') {
      stopSync();
      sendResponse({ success: true });
    } else if (message.action === 'get_status') {
      sendResponse({
        isActive: isActive,
        roomId: roomId,
        role: role,
        userId: userId
      });
    }
    
    return true;
  });

  console.log('[DOM Sync] Content script loaded');
})();
