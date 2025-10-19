// Popup Script
document.addEventListener('DOMContentLoaded', async () => {
  // 元素引用
  const createRoomBtn = document.getElementById('create-room-btn');
  const joinRoomBtn = document.getElementById('join-room-btn');
  const stopBtn = document.getElementById('stop-btn');
  const leaveRoomBtn = document.getElementById('leave-room-btn');
  const roomIdInput = document.getElementById('room-id-input');
  const copyRoomIdBtn = document.getElementById('copy-room-id');
  
  const connectionStatus = document.getElementById('connection-status');
  const currentRoom = document.getElementById('current-room');
  const currentRole = document.getElementById('current-role');
  const roomStatusContainer = document.getElementById('room-status-container');
  const roleStatusContainer = document.getElementById('role-status-container');
  const stopSection = document.getElementById('stop-section');
  
  const mainSection = document.getElementById('main-section');
  const roomSection = document.getElementById('room-section');
  const displayRoomId = document.getElementById('display-room-id');
  const displayRole = document.getElementById('display-role');
  const displayUserId = document.getElementById('display-user-id');
  
  const messageDiv = document.getElementById('message');
  
  // 标签页切换
  const tabs = document.querySelectorAll('.tab');
  const createTab = document.getElementById('create-tab');
  const joinTab = document.getElementById('join-tab');
  
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      
      const tabName = tab.getAttribute('data-tab');
      if (tabName === 'create') {
        createTab.style.display = 'block';
        joinTab.style.display = 'none';
      } else {
        createTab.style.display = 'none';
        joinTab.style.display = 'block';
      }
    });
  });
  
  // 获取当前标签页
  async function getCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }
  
  // 发送消息到content script
  async function sendToContentScript(message) {
    const tab = await getCurrentTab();
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tab.id, message, (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error:', chrome.runtime.lastError);
          resolve({ success: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(response);
        }
      });
    });
  }
  
  // 显示消息
  function showMessage(text, type = 'success') {
    messageDiv.textContent = text;
    messageDiv.className = `message show ${type}`;
    setTimeout(() => {
      messageDiv.classList.remove('show');
    }, 3000);
  }
  
  // 更新UI状态
  async function updateStatus() {
    const response = await sendToContentScript({ action: 'get_status' });
    
    if (response && response.isActive) {
      connectionStatus.textContent = '已连接';
      connectionStatus.className = 'status-value active';
      
      if (response.roomId) {
        currentRoom.textContent = response.roomId;
        roomStatusContainer.style.display = 'flex';
        
        currentRole.textContent = response.role === 'host' ? '主持人' : '观众';
        roleStatusContainer.style.display = 'flex';
        
        stopSection.style.display = 'block';
        
        // 显示房间详情界面
        mainSection.classList.remove('active');
        roomSection.classList.add('active');
        
        displayRoomId.textContent = response.roomId;
        displayRole.textContent = response.role === 'host' ? '🎙️ 主持人' : '👁️ 观众';
        displayUserId.textContent = response.userId;
      }
    } else {
      connectionStatus.textContent = '未连接';
      connectionStatus.className = 'status-value inactive';
      roomStatusContainer.style.display = 'none';
      roleStatusContainer.style.display = 'none';
      stopSection.style.display = 'none';
      
      mainSection.classList.add('active');
      roomSection.classList.remove('active');
    }
  }
  
  // 创建房间
  createRoomBtn.addEventListener('click', async () => {
    createRoomBtn.disabled = true;
    createRoomBtn.textContent = '创建中...';
    
    try {
      const response = await sendToContentScript({ action: 'create_room' });
      if (response && response.success) {
        showMessage('房间创建成功！', 'success');
        setTimeout(updateStatus, 1000);
      } else {
        showMessage('创建房间失败，请重试', 'error');
      }
    } catch (error) {
      showMessage('发生错误: ' + error.message, 'error');
    } finally {
      createRoomBtn.disabled = false;
      createRoomBtn.textContent = '📡 创建并分享房间';
    }
  });
  
  // 加入房间
  joinRoomBtn.addEventListener('click', async () => {
    const roomId = roomIdInput.value.trim();
    
    if (!roomId) {
      showMessage('请输入房间ID', 'error');
      return;
    }
    
    joinRoomBtn.disabled = true;
    joinRoomBtn.textContent = '加入中...';
    
    try {
      const response = await sendToContentScript({ 
        action: 'join_room',
        roomId: roomId
      });
      
      if (response && response.success) {
        showMessage('成功加入房间！', 'success');
        roomIdInput.value = '';
        setTimeout(updateStatus, 1000);
      } else {
        showMessage('加入房间失败，请检查房间ID', 'error');
      }
    } catch (error) {
      showMessage('发生错误: ' + error.message, 'error');
    } finally {
      joinRoomBtn.disabled = false;
      joinRoomBtn.textContent = '🚀 加入房间';
    }
  });
  
  // 停止同步
  stopBtn.addEventListener('click', async () => {
    await sendToContentScript({ action: 'stop_sync' });
    showMessage('已停止同步', 'success');
    setTimeout(updateStatus, 500);
  });
  
  // 离开房间
  leaveRoomBtn.addEventListener('click', async () => {
    await sendToContentScript({ action: 'stop_sync' });
    showMessage('已离开房间', 'success');
    setTimeout(updateStatus, 500);
  });
  
  // 复制房间ID
  copyRoomIdBtn.addEventListener('click', () => {
    const roomId = displayRoomId.textContent;
    navigator.clipboard.writeText(roomId).then(() => {
      copyRoomIdBtn.textContent = '✅ 已复制';
      setTimeout(() => {
        copyRoomIdBtn.textContent = '📋 复制房间ID';
      }, 2000);
    });
  });
  
  // 初始化状态
  updateStatus();
  
  // 定期更新状态
  setInterval(updateStatus, 3000);
});
