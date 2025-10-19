// Background Service Worker
let connections = new Map();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'register_connection') {
    connections.set(sender.tab.id, message.data);
    sendResponse({ success: true });
  }
  return true;
});

// 监听标签页关闭
chrome.tabs.onRemoved.addListener((tabId) => {
  connections.delete(tabId);
});

console.log('DOM Sync Extension Background Script Loaded');
