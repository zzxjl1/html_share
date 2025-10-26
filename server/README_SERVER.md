# DOM Sync Server

专业的实时DOM同步服务器，采用模块化架构设计。

## 🏗️ 项目结构

```
server/
├── app/                      # 应用主目录
│   ├── __init__.py          
│   ├── core/                # 核心模块
│   │   ├── __init__.py
│   │   ├── config.py        # 配置管理
│   │   └── logger.py        # 日志系统
│   ├── models/              # 数据模型
│   │   ├── __init__.py
│   │   └── room.py          # Room和User模型
│   ├── services/            # 业务逻辑
│   │   ├── __init__.py
│   │   ├── room_service.py  # 房间管理服务
│   │   └── connection_manager.py  # 连接管理
│   └── routes/              # 路由
│       ├── __init__.py
│       ├── api.py           # HTTP API路由
│       └── websocket.py     # WebSocket路由
├── logs/                    # 日志文件目录
├── main.py             # 应用入口（新）
├── main.py                 # 应用入口（旧，保留）
├── requirements.txt        # Python依赖
├── .env.example           # 环境变量示例
├── .env                   # 环境变量配置
├── start.sh              # 启动脚本（Linux/Mac）
└── README_SERVER.md      # 本文件
```

## 🚀 快速开始

### 方法1：使用启动脚本（推荐）

```bash
# Linux/Mac
chmod +x start.sh
./start.sh

# Windows
# 直接运行: python main.py
```

### 方法2：手动启动

```bash
# 1. 创建虚拟环境（可选）
python3 -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# 2. 安装依赖
pip install -r requirements.txt

# 3. 启动服务器
python main.py
```

## ⚙️ 配置说明

配置文件：`.env`

```bash
# 应用配置
DEBUG=True              # 调试模式
LOG_LEVEL=INFO         # 日志级别: DEBUG, INFO, WARNING, ERROR

# 服务器配置
HOST=0.0.0.0           # 监听地址
PORT=8000              # 监听端口

# 房间配置
MAX_ROOMS=100                # 最大房间数
MAX_USERS_PER_ROOM=50       # 每个房间最大用户数

# 日志配置
LOG_FILE=logs/dom_sync.log  # 日志文件路径
```

## 📊 日志系统

### 日志级别
- **DEBUG**: 详细的调试信息
- **INFO**: 常规操作信息
- **WARNING**: 警告信息
- **ERROR**: 错误信息

### 日志输出
- **控制台**: 实时显示日志
- **文件**: `logs/dom_sync.log`（自动轮转，最大10MB，保留5个备份）

### 日志内容
```
2025-10-26 14:30:15 - dom_sync - INFO - [Room Event] CREATED | room=a1b2c3d4 | host_id=user_123 | total_rooms=1
2025-10-26 14:30:20 - dom_sync - INFO - [WS Event] CONNECTED | user=user_456 | total_connections=2
2025-10-26 14:30:22 - dom_sync - INFO - [Room Event] USER_ADDED | room=a1b2c3d4 | user_id=user_456 | role=viewer | total_users=2
```

## 🔌 API端点

### HTTP API

#### GET /
服务器状态和统计信息
```json
{
  "message": "DOM Sync Server v1.0.0",
  "status": "running",
  "timestamp": "2025-10-26T14:30:00",
  "stats": {
    "active_rooms": 5,
    "total_users": 12,
    "active_connections": 12
  }
}
```

#### GET /health
健康检查
```json
{
  "status": "healthy",
  "timestamp": "2025-10-26T14:30:00"
}
```

#### GET /stats
详细统计信息
```json
{
  "total_rooms": 5,
  "total_users": 12,
  "connections": 12,
  "rooms": [...]
}
```

#### GET /rooms
列出所有房间
```json
{
  "count": 5,
  "rooms": [...]
}
```

#### GET /rooms/{room_id}
获取指定房间信息

### WebSocket API

#### 连接
```
ws://localhost:8000/ws/{user_id}
```

#### 消息类型

**创建房间**
```json
{
  "type": "create_room"
}
```

**加入房间**
```json
{
  "type": "join_room",
  "room_id": "a1b2c3d4"
}
```

**DOM更新**
```json
{
  "type": "dom_update",
  "dom": "<html>...</html>",
  "url": "https://example.com"
}
```

更多消息类型见代码注释。

## 🏗️ 架构设计

### 分层架构

1. **Routes层** (路由)
   - 处理HTTP请求和WebSocket连接
   - 参数验证和错误处理
   - 调用Service层

2. **Services层** (业务逻辑)
   - RoomService: 房间管理
   - ConnectionManager: 连接管理
   - 业务规则和数据处理

3. **Models层** (数据模型)
   - Room: 房间模型
   - User: 用户模型
   - 数据结构定义

4. **Core层** (核心)
   - Config: 配置管理
   - Logger: 日志系统
   - 公共工具

### 设计模式

- **单例模式**: RoomService、ConnectionManager
- **工厂模式**: Application创建
- **观察者模式**: WebSocket事件处理
- **策略模式**: 消息处理器

## 🔧 开发指南

### 添加新的消息类型

1. 在 `app/routes/websocket.py` 中添加处理函数
2. 在主消息循环中添加分发逻辑
3. 更新日志记录

### 添加新的API端点

1. 在 `app/routes/api.py` 中添加路由
2. 添加必要的日志记录
3. 更新文档

### 修改配置

1. 在 `app/core/config.py` 中添加配置项
2. 更新 `.env.example`
3. 在代码中使用 `settings.YOUR_CONFIG`

## 📝 最佳实践

1. **日志记录**
   - 使用结构化日志
   - 关键操作必须记录
   - 错误必须包含上下文

2. **错误处理**
   - 使用try-except捕获异常
   - 记录详细错误信息
   - 返回友好的错误消息

3. **代码组织**
   - 遵循单一职责原则
   - 保持函数简短
   - 添加类型注解和文档字符串

## 🐛 故障排查

### 服务器无法启动
- 检查端口是否被占用: `lsof -i :8000`
- 检查Python版本: `python --version` (需要3.7+)
- 检查依赖是否安装: `pip list`

### WebSocket连接失败
- 检查防火墙设置
- 检查客户端WebSocket地址配置
- 查看日志文件: `logs/dom_sync.log`

### 日志文件过大
- 日志会自动轮转（最大10MB）
- 手动清理: `rm logs/dom_sync.log.*`

## 📚 相关文档

- [FastAPI文档](https://fastapi.tiangolo.com/)
- [WebSocket协议](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)
- [Uvicorn文档](https://www.uvicorn.org/)

## 📄 许可证

MIT License

---

**版本**: 1.0.0  
**更新日期**: 2025-10-26
