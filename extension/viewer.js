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
    console.log('[Viewer] 收到消息:', data.type);

    switch (data.type) {
      case 'joined_room':
        console.log('[Viewer] 成功加入房间');
        roomInfo.textContent = `观看房间: ${roomId} ✓`;
        break;

      case 'initial_state':
        console.log('[Viewer] 收到初始DOM');
        loading.style.display = 'none';
        applyInitialDOM(data.dom, data.url);
        setupIframeInteraction();
        break;

      case 'dom_update':
        console.log('[Viewer] 收到DOM更新');
        updateDOM(data.dom);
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
  }

  function applyInitialDOM(html, url) {
    if (!viewerFrame.contentDocument) return;

    // 使用共享工具函数注入CSP
    const modifiedHtml = DOMSyncUtils.injectCSP(html);
    
    viewerFrame.contentDocument.open();
    viewerFrame.contentDocument.write(modifiedHtml);
    viewerFrame.contentDocument.close();

    // 注入样式
    const style = viewerFrame.contentDocument.createElement('style');
    style.textContent = '* { pointer-events: auto; }';
    if (viewerFrame.contentDocument.head) {
      viewerFrame.contentDocument.head.appendChild(style);
    }

    console.log('[Viewer] 初始DOM已应用');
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

  function setupIframeInteraction() {
    if (!viewerFrame.contentDocument) return;

    const doc = viewerFrame.contentDocument;

    // 拦截点击事件
    doc.addEventListener('click', (e) => {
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
    }, true);

    // 拦截输入事件
    doc.addEventListener('input', (e) => {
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
    }, true);

    // 监听鼠标移动
    doc.addEventListener('mousemove', (e) => {
      const scrollTop = viewerFrame.contentWindow.pageYOffset || doc.documentElement.scrollTop;
      const scrollLeft = viewerFrame.contentWindow.pageXOffset || doc.documentElement.scrollLeft;
      
      const pageX = e.clientX + scrollLeft;
      const pageY = e.clientY + scrollTop;
      
      // 使用共享工具函数
      const elementPath = DOMSyncUtils.getElementPath(e.target, doc.documentElement);
      
      sendMessage({
        type: 'mouse_move',
        x: pageX,
        y: pageY,
        elementPath: elementPath,
        user_id: userId
      });
    });

    console.log('[Viewer] iframe交互已设置');
  }

  // hashCode 和 getElementPath 已移至 DOMSyncUtils

  function showError(message) {
    errorMessage.textContent = message;
    errorDiv.style.display = 'block';
    loading.style.display = 'none';
  }
})();
