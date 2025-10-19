# DOM Sync - 快速开始指南

## ⚡ 5分钟快速部署

### 步骤1️⃣: 启动服务器

**Windows:**
```powershell
cd c:\Users\edenfwu\Desktop\html_share
.\start_server.bat
```

**手动启动:**
```powershell
cd server
pip install -r requirements.txt
python main.py
```

✅ 看到 "Uvicorn running on http://0.0.0.0:8000" 表示成功

### 步骤2️⃣: 安装浏览器插件

1. 打开Chrome浏览器
2. 地址栏输入: `chrome://extensions/`
3. 右上角启用 **"开发者模式"**
4. 点击 **"加载已解压的扩展程序"**
5. 选择文件夹: `c:\Users\edenfwu\Desktop\html_share\extension`
6. ✅ 完成！

### 步骤3️⃣: 测试功能

#### 作为主持人（A用户）：
1. 打开 `test_page.html` 或任意网页
2. 点击浏览器工具栏的插件图标
3. 点击 **"创建并分享房间"**
4. 复制显示的房间ID（如：`a1b2c3d4`）
5. 尝试操作页面元素

#### 作为观众（B用户）：
1. 打开新的浏览器窗口（或无痕模式）
2. 点击插件图标
3. 切换到 **"加入房间"** 标签
4. 输入主持人的房间ID
5. 点击 **"加入房间"**
6. 现在可以看到主持人的页面了！

## 🎯 功能演示

### 测试DOM同步
- 主持人操作测试页面的按钮
- 观众窗口实时看到变化

### 测试鼠标同步
- 移动鼠标
- 其他用户可以看到您的鼠标指针

### 测试交互转发
- 观众点击按钮或输入文本
- 操作在主持人端执行
- 结果同步回所有观众

## 📊 项目结构

```
html_share/
├── server/                    # 后端服务器
│   ├── main.py               # FastAPI主程序
│   └── requirements.txt      # Python依赖
│
├── extension/                 # Chrome插件
│   ├── manifest.json         # 插件配置
│   ├── background.js         # 后台脚本
│   ├── content.js            # 内容脚本（核心）
│   ├── content.css           # 样式
│   ├── popup.html            # 弹出界面
│   ├── popup.js              # 界面逻辑
│   └── icons/                # 图标文件夹
│
├── test_page.html            # 测试页面
├── start_server.bat          # Windows启动脚本
├── README.md                 # 完整文档
├── INSTALL.md                # 安装指南
└── QUICKSTART.md             # 本文件
```

## 🔥 核心技术

- **后端**: FastAPI + WebSocket
- **前端**: Chrome Extension API
- **DOM监听**: MutationObserver API
- **通信协议**: WebSocket (双向实时)

## 💡 使用提示

1. **最佳体验**: 使用两个不同的浏览器窗口或无痕模式测试
2. **网络要求**: 确保防火墙允许8000端口
3. **性能**: DOM变化频繁时会有轻微延迟（正常现象）
4. **安全**: 当前版本仅用于开发测试，生产环境需要额外配置

## ❓ 常见问题

**Q: 插件图标不显示？**
- A: 正常现象，图标是可选的，不影响功能

**Q: WebSocket连接失败？**
- A: 确保服务器正在运行，检查地址是否为 `ws://localhost:8000/ws/`

**Q: DOM不同步？**
- A: 尝试刷新页面，某些动态内容可能需要完全重新加载

**Q: 鼠标指针看不到？**
- A: 移动鼠标，指针会在其他用户的屏幕上显示

## 🚀 下一步

- 查看 `README.md` 了解完整功能
- 查看 `INSTALL.md` 了解部署细节
- 修改 `content.js` 自定义功能
- 配置HTTPS部署到生产环境

## 📝 开发计划

- [ ] 添加聊天功能
- [ ] 支持音视频通话
- [ ] 添加画笔标注
- [ ] 录制回放功能
- [ ] 用户权限管理

---

🎉 **现在开始享受多用户实时协作的乐趣吧！**

如有问题，请查看控制台日志或提交Issue。
