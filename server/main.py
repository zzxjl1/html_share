from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Set
import json
import uuid
from datetime import datetime

app = FastAPI(title="DOM Sync Server")

# 启用CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 房间管理
class Room:
    def __init__(self, room_id: str, host_id: str):
        self.room_id = room_id
        self.host_id = host_id
        self.connections: Dict[str, WebSocket] = {}
        self.current_dom = None
        self.current_url = None
        
    async def broadcast(self, message: dict, exclude_id: str = None):
        """广播消息给房间内所有用户（可排除某个用户）"""
        disconnected = []
        for user_id, websocket in self.connections.items():
            if user_id != exclude_id:
                try:
                    await websocket.send_json(message)
                except:
                    disconnected.append(user_id)
        
        # 清理断开的连接
        for user_id in disconnected:
            del self.connections[user_id]

rooms: Dict[str, Room] = {}

@app.get("/")
async def root():
    return {
        "message": "DOM Sync WebSocket Server",
        "active_rooms": len(rooms),
        "timestamp": datetime.now().isoformat()
    }

@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    await websocket.accept()
    current_room_id = None
    
    try:
        while True:
            data = await websocket.receive_json()
            message_type = data.get("type")
            
            # 创建房间
            if message_type == "create_room":
                room_id = str(uuid.uuid4())[:8]
                room = Room(room_id, user_id)
                room.connections[user_id] = websocket
                rooms[room_id] = room
                current_room_id = room_id
                
                await websocket.send_json({
                    "type": "room_created",
                    "room_id": room_id,
                    "user_id": user_id,
                    "role": "host"
                })
            
            # 加入房间
            elif message_type == "join_room":
                room_id = data.get("room_id")
                if room_id in rooms:
                    room = rooms[room_id]
                    room.connections[user_id] = websocket
                    current_room_id = room_id
                    
                    # 通知新用户加入成功
                    await websocket.send_json({
                        "type": "joined_room",
                        "room_id": room_id,
                        "user_id": user_id,
                        "role": "viewer",
                        "host_id": room.host_id
                    })
                    
                    # 如果有当前DOM和URL，发送给新用户
                    if room.current_dom:
                        await websocket.send_json({
                            "type": "initial_state",
                            "dom": room.current_dom,
                            "url": room.current_url
                        })
                    
                    # 通知房间内其他人有新用户加入
                    await room.broadcast({
                        "type": "user_joined",
                        "user_id": user_id
                    }, exclude_id=user_id)
                else:
                    await websocket.send_json({
                        "type": "error",
                        "message": "Room not found"
                    })
            
            # DOM更新（只有主持人可以发送）
            elif message_type == "dom_update":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    if user_id == room.host_id:
                        room.current_dom = data.get("dom")
                        room.current_url = data.get("url")
                        
                        # 广播给所有观众
                        await room.broadcast({
                            "type": "dom_update",
                            "dom": room.current_dom,
                            "url": room.current_url,
                            "timestamp": data.get("timestamp")
                        }, exclude_id=user_id)
            
            # DOM增量更新
            elif message_type == "dom_mutation":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    if user_id == room.host_id:
                        # 广播DOM变化
                        await room.broadcast({
                            "type": "dom_mutation",
                            "mutations": data.get("mutations"),
                            "timestamp": data.get("timestamp")
                        }, exclude_id=user_id)
            
            # 滚动同步（主持人）
            elif message_type == "scroll_update":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    if user_id == room.host_id:
                        await room.broadcast({
                            "type": "scroll_update",
                            "scrollX": data.get("scrollX"),
                            "scrollY": data.get("scrollY")
                        }, exclude_id=user_id)
            
            # 鼠标位置更新（所有用户）
            elif message_type == "mouse_move":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    await room.broadcast({
                        "type": "mouse_move",
                        "user_id": user_id,
                        "x": data.get("x"),
                        "y": data.get("y"),
                        "elementPath": data.get("elementPath"),
                        "scrollX": data.get("scrollX"),
                        "scrollY": data.get("scrollY")
                    }, exclude_id=user_id)
            
            # 交互操作转发（观众->主持人）
            elif message_type == "viewer_interaction":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    # 只发送给主持人
                    if room.host_id in room.connections:
                        try:
                            await room.connections[room.host_id].send_json({
                                "type": "viewer_interaction",
                                "user_id": user_id,
                                "event_type": data.get("event_type"),
                                "target": data.get("target"),
                                "data": data.get("data")
                            })
                        except:
                            pass
            
            # 交互结果回传（主持人->观众）
            elif message_type == "interaction_result":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    if user_id == room.host_id:
                        target_user = data.get("target_user_id")
                        if target_user in room.connections:
                            try:
                                await room.connections[target_user].send_json({
                                    "type": "interaction_result",
                                    "success": data.get("success"),
                                    "data": data.get("data")
                                })
                            except:
                                pass
            
            # 离开房间
            elif message_type == "leave_room":
                if current_room_id and current_room_id in rooms:
                    room = rooms[current_room_id]
                    if user_id in room.connections:
                        del room.connections[user_id]
                    
                    # 通知其他用户
                    await room.broadcast({
                        "type": "user_left",
                        "user_id": user_id
                    })
                    
                    # 如果是主持人离开，关闭房间
                    if user_id == room.host_id:
                        await room.broadcast({
                            "type": "room_closed",
                            "message": "Host has left the room"
                        })
                        del rooms[room_id]
                    
                    current_room_id = None
    
    except WebSocketDisconnect:
        # 处理连接断开
        if current_room_id and current_room_id in rooms:
            room = rooms[current_room_id]
            if user_id in room.connections:
                del room.connections[user_id]
            
            await room.broadcast({
                "type": "user_left",
                "user_id": user_id
            })
            
            # 如果是主持人断开，关闭房间
            if user_id == room.host_id:
                await room.broadcast({
                    "type": "room_closed",
                    "message": "Host disconnected"
                })
                del rooms[current_room_id]

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
