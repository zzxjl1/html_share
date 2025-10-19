# DOM Sync - 多用户页面实时同步系统

一个功能强大的浏览器插件，支持多用户实时同步DOM内容、鼠标指针和交互操作。

## 🌟 核心特性

- ✅ **实时DOM同步** - 主持人的页面变化实时同步给所有观众
- 🖱️ **多用户鼠标指针** - 所有用户的鼠标位置实时显示，彩色标识
- 🔄 **交互转发** - 观众的操作转发到主持人端执行
- 📜 **滚动同步** - 主持人的滚动操作同步给观众
- 🪟 **独立窗口观看** - 观众在新窗口中查看，不影响原页面
- 🎯 **元素高亮** - 鼠标悬停元素实时高亮显示
- ⚡ **增量更新** - 智能的DOM增量同步，节省带宽
- 🚀 **基于WebSocket** - 低延迟的实时通信
- 🎨 **现代化UI** - 简洁美观的用户界面

## 📋 系统架构

### 服务端
- **FastAPI** - 高性能的Python Web框架
- **WebSocket** - 实时双向通信协议
- **房间管理** - 支持多房间隔离

### 客户端
- **Chrome Extension** - 浏览器插件
- **MutationObserver** - DOM变化监听
- **iframe隔离** - 安全的内容渲染

## 🚀 快速开始

### 1. 启动服务端

```powershell
# 进入服务端目录
cd server

# 安装依赖
pip install -r requirements.txt

# 启动服务器
python main.py
```

服务器将在 `http://localhost:8000` 启动

### 2. 安装浏览器插件

1. 打开Chrome浏览器，访问 `chrome://extensions/`
2. 启用右上角的"开发者模式"
3. 点击"加载已解压的扩展程序"
4. 选择项目中的 `extension` 文件夹
5. 插件安装成功！

### 3. 使用说明

#### 作为主持人（分享者）：

1. 打开想要分享的网页
2. 点击浏览器工具栏中的插件图标
3. 点击"创建并分享房间"按钮
4. 复制生成的房间ID分享给其他用户
5. 您的页面变化会实时同步给所有观众

#### 作为观众（观看者）：

1. 点击浏览器工具栏中的插件图标
2. 切换到"加入房间"标签
3. 输入主持人分享的房间ID
4. 点击"加入房间"按钮
5. **自动弹出新窗口** - 显示主持人的页面内容
6. 您可以查看主持人的页面，并进行交互操作
7. 点击工具栏的"退出"按钮关闭观看窗口

## 📁 项目结构

```
html_share/
├── server/                 # 服务端
│   ├── main.py            # FastAPI WebSocket服务器
│   └── requirements.txt   # Python依赖
│
└── extension/             # 浏览器插件
    ├── manifest.json      # 插件配置文件
    ├── background.js      # 后台服务脚本
    ├── content.js         # 内容脚本（核心逻辑）
    ├── content.css        # 样式文件
    ├── popup.html         # 插件界面
    ├── popup.js           # 界面交互逻辑
    ├── viewer.html        # 独立观看窗口页面
    ├── viewer.js          # 观看窗口逻辑
    └── icons/             # 图标资源（需要自行添加）
```

## 🔧 技术实现

### WebSocket消息类型

#### 房间管理
- `create_room` - 创建房间
- `join_room` - 加入房间
- `leave_room` - 离开房间

#### DOM同步
- `dom_update` - 完整DOM更新
- `dom_mutation` - 增量DOM变化
- `initial_state` - 新用户加入时的初始状态

#### 交互同步
- `mouse_move` - 鼠标位置更新
- `scroll_update` - 滚动位置更新
- `viewer_interaction` - 观众交互操作
- `interaction_result` - 交互执行结果

### DOM捕获技术

使用 `MutationObserver` API监听DOM变化：
- 子节点的增删
- 属性的修改
- 文本内容的变化

### 安全隔离

- 观众端使用iframe隔离渲染
- 交互操作通过消息转发机制
- 服务端房间隔离

## 🎯 使用场景

- 📚 **在线教学** - 老师演示操作，学生实时观看
- 💼 **远程协作** - 团队成员共同查看和讨论页面
- 🐛 **问题调试** - 远程协助用户定位问题
- 🎮 **演示展示** - 产品演示和功能展示

## ⚙️ 配置说明

### 修改WebSocket服务器地址

**主持人端** - 在 `extension/content.js` 中修改：

```javascript
const WS_SERVER = 'ws://localhost:8000/ws/';
```

**观众端** - 在 `extension/viewer.js` 中修改：

```javascript
const wsUrl = urlParams.get('ws') || 'ws://localhost:8000/ws';
```

或在 `extension/content.js` 的 `openViewerWindow()` 函数中修改：

```javascript
const wsUrl = 'ws://localhost:8000/ws';
```

### 修改服务器端口

在 `server/main.py` 末尾修改：

```python
uvicorn.run(app, host="0.0.0.0", port=8000)
```

## 📝 待添加功能

- [ ] 添加插件图标（16x16, 48x48, 128x128）
- [ ] 支持音频/视频流
- [ ] 添加聊天功能
- [ ] 支持画笔标注
- [ ] 记录回放功能
- [ ] 用户权限管理
- [ ] HTTPS/WSS支持

## 🔒 安全建议

- 生产环境请使用HTTPS和WSS
- 添加身份认证机制
- 限制房间人数和消息频率
- 添加内容过滤和安全检查

## 🛠️ 故障排除

### WebSocket连接失败
- 确保服务端正在运行
- 检查防火墙设置
- 确认WebSocket地址配置正确

### DOM同步不完整
- 某些动态加载的内容可能需要刷新
- 跨域资源可能无法完全同步

### 插件加载失败
- 确保manifest.json格式正确
- 检查是否启用了开发者模式
- 查看浏览器控制台的错误信息

### 观看窗口没有弹出
- 检查浏览器是否拦截了弹窗
- 在地址栏右侧查看弹窗拦截提示
- 允许插件的弹窗权限

## 📄 许可证

MIT License

## 👨‍💻 开发者

Created with ❤️ for real-time collaboration

## 🙏 致谢

- FastAPI框架
- Chrome Extensions API
- MutationObserver API
