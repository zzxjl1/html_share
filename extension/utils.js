// DOM Sync 共享工具函数
// 主持人和观众共用的代码

const DOMSyncUtils = {
  // 颜色配置
  COLORS: ['#ff6b6b', '#4ecdc4', '#45b7d1', '#ffa502', '#2ed573', '#a29bfe'],
  
  // 生成用户颜色
  getUserColor(userId) {
    const hash = this.hashCode(userId);
    return this.COLORS[Math.abs(hash) % this.COLORS.length];
  },
  
  // 字符串哈希函数
  hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  },
  
  // 创建或更新远程光标
  updateRemoteCursor(doc, userId, x, y, elementPath) {
    const cursorId = 'cursor-' + userId;
    let cursor = doc.getElementById(cursorId);

    if (!cursor) {
      cursor = doc.createElement('div');
      cursor.id = cursorId;
      cursor.className = 'dom-sync-remote-cursor';
      
      const color = this.getUserColor(userId);
      
      cursor.style.cssText = `
        position: absolute;
        width: 24px;
        height: 24px;
        pointer-events: none;
        z-index: 2147483646;
        transition: all 0.1s ease;
      `;
      
      cursor.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
          <path d="M5 3L19 12L12 13L9 20L5 3Z" fill="${color}" stroke="white" stroke-width="1"/>
        </svg>
        <span style="
          position: absolute;
          left: 20px;
          top: 20px;
          background: ${color};
          color: white;
          padding: 2px 6px;
          border-radius: 3px;
          font-size: 11px;
          white-space: nowrap;
          font-family: monospace;
        ">${userId.substring(0, 8)}</span>
      `;
      
      doc.body.appendChild(cursor);
    }

    cursor.style.left = x + 'px';
    cursor.style.top = y + 'px';

    // 高亮悬停元素
    if (elementPath) {
      this.highlightElement(doc, userId, elementPath);
    }
  },
  
  // 高亮元素
  highlightElement(doc, userId, elementPath) {
    const highlightId = 'highlight-' + userId;
    let highlight = doc.getElementById(highlightId);

    if (!highlight) {
      highlight = doc.createElement('div');
      highlight.id = highlightId;
      highlight.className = 'dom-sync-element-highlight';
      
      const color = this.getUserColor(userId);
      
      highlight.style.cssText = `
        position: absolute;
        pointer-events: none;
        z-index: 2147483645;
        transition: all 0.15s ease;
        border: 2px solid ${color};
        background: ${color}22;
        border-radius: 4px;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.5);
      `;
      
      doc.body.appendChild(highlight);
    }

    try {
      const element = doc.querySelector(elementPath);
      if (element && element !== doc.body && element !== doc.documentElement) {
        const rect = element.getBoundingClientRect();
        
        // 获取滚动偏移
        let scrollTop, scrollLeft;
        if (doc.defaultView) {
          scrollTop = doc.defaultView.pageYOffset || doc.documentElement.scrollTop;
          scrollLeft = doc.defaultView.pageXOffset || doc.documentElement.scrollLeft;
        } else {
          scrollTop = doc.documentElement.scrollTop;
          scrollLeft = doc.documentElement.scrollLeft;
        }
        
        highlight.style.left = (rect.left + scrollLeft) + 'px';
        highlight.style.top = (rect.top + scrollTop) + 'px';
        highlight.style.width = rect.width + 'px';
        highlight.style.height = rect.height + 'px';
        highlight.style.display = 'block';
      } else {
        highlight.style.display = 'none';
      }
    } catch (e) {
      console.warn('[DOM Sync] 高亮元素失败:', e);
      highlight.style.display = 'none';
    }
  },
  
  // 获取元素路径（CSS选择器）
  getElementPath(element, rootElement) {
    if (!element || element === rootElement) {
      return 'html';
    }
    
    const path = [];
    let current = element;
    
    while (current && current !== rootElement) {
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
  },
  
  // 检查是否是DOM Sync添加的元素
  isDOMSyncElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    
    // 检查ID
    if (node.id) {
      if (node.id.startsWith('cursor-') || 
          node.id.startsWith('highlight-') ||
          node.id === 'dom-sync-viewer-container' ||
          node.id === 'dom-sync-viewer-frame' ||
          node.id === 'dom-sync-exit') {
        return true;
      }
    }
    
    // 检查class
    if (node.className && typeof node.className === 'string') {
      if (node.className.includes('dom-sync-remote-cursor') ||
          node.className.includes('dom-sync-element-highlight') ||
          node.className.includes('dom-sync-')) {
        return true;
      }
    }
    
    return false;
  },
  
  // 序列化节点
  serializeNode(node) {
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
  },
  
  // 反序列化节点
  deserializeNode(doc, nodeData) {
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
            console.warn('[DOM Sync] 设置属性失败:', attr.name, e);
          }
        });
      }
      
      if (nodeData.innerHTML) {
        element.innerHTML = nodeData.innerHTML;
      }
      
      return element;
    }

    return null;
  },
  
  // 注入CSP meta标签
  injectCSP(html) {
    let modifiedHtml = html;
    
    // 确保有<head>标签
    if (!modifiedHtml.includes('<head>')) {
      modifiedHtml = modifiedHtml.replace('<html', '<html><head></head');
    }
    
    // 注入CSP meta标签
    const cspMeta = '<meta http-equiv="Content-Security-Policy" content="script-src \'self\' \'unsafe-inline\' \'unsafe-eval\'; style-src \'self\' \'unsafe-inline\';">';
    if (!modifiedHtml.includes('Content-Security-Policy')) {
      modifiedHtml = modifiedHtml.replace('</head>', cspMeta + '</head>');
    }
    
    return modifiedHtml;
  },
  
  // 创建鼠标移动跟踪器（节流版本）
  // callback: (x, y, elementPath, scrollX, scrollY) => void
  createMouseTracker(doc, callback, options = {}) {
    const throttleInterval = options.throttleInterval || 16; // 默认16ms，约60fps
    let lastSendTime = 0;
    
    const handleMouseMove = (e) => {
      const now = Date.now();
      
      // 节流：确保不会发送过于频繁
      if (now - lastSendTime < throttleInterval) {
        return;
      }
      
      lastSendTime = now;
      
      // 获取滚动偏移
      let scrollTop, scrollLeft;
      if (doc.defaultView) {
        scrollTop = doc.defaultView.pageYOffset || doc.documentElement.scrollTop;
        scrollLeft = doc.defaultView.pageXOffset || doc.documentElement.scrollLeft;
      } else {
        scrollTop = doc.documentElement.scrollTop;
        scrollLeft = doc.documentElement.scrollLeft;
      }
      
      // 计算页面坐标（包含滚动）
      const pageX = e.clientX + scrollLeft;
      const pageY = e.clientY + scrollTop;
      
      // 获取当前悬浮的元素路径
      const elementPath = e.target ? this.getElementPath(e.target, doc.documentElement) : null;
      
      // 调用回调
      callback(pageX, pageY, elementPath, scrollLeft, scrollTop);
    };
    
    // 添加事件监听器
    doc.addEventListener('mousemove', handleMouseMove, { passive: true });
    
    // 返回清理函数
    return () => {
      doc.removeEventListener('mousemove', handleMouseMove);
    };
  }
};

// 如果在浏览器环境中作为扩展加载
if (typeof window !== 'undefined') {
  window.DOMSyncUtils = DOMSyncUtils;
}

// 如果在Node.js环境中
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DOMSyncUtils;
}
