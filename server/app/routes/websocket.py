"""WebSocket routes for real-time communication"""
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from typing import Optional
import base64

from app.models.room import User
from app.services.room_service import room_service
from app.services.connection_manager import connection_manager
from app.core.logger import logger, log_websocket_event, log_error

router = APIRouter()


@router.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    """
    WebSocket endpoint for real-time DOM synchronization
    
    Args:
        websocket: WebSocket connection
        user_id: Unique user identifier
    """
    current_room_id: Optional[str] = None
    user_role: Optional[str] = None
    
    # Accept connection
    await connection_manager.connect(user_id, websocket)
    
    try:
        while True:
            # Receive message
            data = await websocket.receive_json()
            message_type = data.get("type")
            
            log_websocket_event("MESSAGE_RECEIVED", user_id, current_room_id,
                              message_type=message_type)
            logger.debug(f"Message from {user_id}: type={message_type}")
            
            # Handle different message types
            if message_type == "create_room":
                room_id = await handle_create_room(websocket, user_id, data)
                if room_id:
                    current_room_id = room_id
                    user_role = "host"
                
            elif message_type == "join_room":
                room_id = await handle_join_room(websocket, user_id, data)
                if room_id:
                    current_room_id = room_id
                    user_role = "viewer"
                    
            elif message_type == "dom_update":
                await handle_dom_update(user_id, current_room_id, data)
                
            elif message_type == "dom_mutation":
                await handle_dom_mutation(user_id, current_room_id, data)
                
            elif message_type == "scroll_update":
                await handle_scroll_update(user_id, current_room_id, data)
                
            elif message_type == "mouse_move":
                await handle_mouse_move(user_id, current_room_id, data)
                
            elif message_type == "viewer_interaction":
                await handle_viewer_interaction(user_id, current_room_id, data)
                
            elif message_type == "interaction_result":
                await handle_interaction_result(user_id, current_room_id, data)
                
            elif message_type == "resource_response":
                await handle_resource_response(user_id, current_room_id, data)
                
            elif message_type == "leave_room":
                await handle_leave_room(user_id, current_room_id)
                current_room_id = None
                user_role = None
                
            else:
                logger.warning(f"Unknown message type: {message_type} from {user_id}")
    
    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: {user_id}")
        await handle_disconnect(user_id, current_room_id)
    
    except Exception as e:
        log_error("WEBSOCKET_ERROR", e, user_id=user_id, room_id=current_room_id)
        await handle_disconnect(user_id, current_room_id)
    
    finally:
        connection_manager.disconnect(user_id)


async def handle_create_room(websocket: WebSocket, user_id: str, data: dict) -> Optional[str]:
    """Handle room creation"""
    try:
        room = room_service.create_room(host_id=user_id)
        
        # Add host as user
        host_user = User(user_id=user_id, websocket=websocket, role="host")
        room_service.add_user_to_room(room.room_id, host_user)
        
        # Send confirmation
        await websocket.send_json({
            "type": "room_created",
            "room_id": room.room_id,
            "user_id": user_id,
            "role": "host"
        })
        
        logger.info(f"Room created: {room.room_id} by {user_id}")
        return room.room_id
        
    except ValueError as e:
        log_error("CREATE_ROOM_ERROR", e, user_id=user_id)
        await websocket.send_json({
            "type": "error",
            "message": str(e)
        })
        return None

async def handle_join_room(websocket: WebSocket, user_id: str, data: dict) -> Optional[str]:
    """Handle joining a room"""
    room_id = data.get("room_id")
    
    if not room_id:
        await websocket.send_json({
            "type": "error",
            "message": "Room ID is required"
        })
        return None
    
    room = room_service.get_room(room_id)
    
    if not room:
        logger.warning(f"User {user_id} tried to join non-existent room: {room_id}")
        await websocket.send_json({
            "type": "error",
            "message": "Room not found"
        })
        return None
    
    # Add user to room
    viewer_user = User(user_id=user_id, websocket=websocket, role="viewer")
    success = room_service.add_user_to_room(room_id, viewer_user)
    
    if not success:
        logger.warning(f"Failed to add user {user_id} to room {room_id}")
        await websocket.send_json({
            "type": "error",
            "message": "Could not join room (may be full)"
        })
        return None
    
    # Notify user they joined
    await websocket.send_json({
        "type": "joined_room",
        "room_id": room_id,
        "user_id": user_id,
        "role": "viewer",
        "host_id": room.host_id
    })
    logger.info(f"Sent joined_room confirmation to {user_id}")
    
    # Send initial state if available
    if room.current_dom:
        logger.info(f"Room {room_id} has DOM (length: {len(room.current_dom)}), sending to {user_id}")
        await websocket.send_json({
            "type": "initial_state",
            "dom": room.current_dom,
            "url": room.current_url
        })
        logger.info(f"Sent initial DOM to {user_id} in room {room_id}")
    else:
        logger.warning(f"Room {room_id} has no DOM to send to {user_id}")
        # 通知主持人需要发送DOM
        if room.host_id in room.connections:
            logger.info(f"Requesting DOM from host {room.host_id}")
            await room.send_to_host({
                "type": "request_dom",
                "message": "New viewer joined, please send DOM"
            })
    
    # Notify others
    await room.broadcast({
        "type": "user_joined",
        "user_id": user_id
    }, exclude_user_id=user_id)
    
    logger.info(f"User {user_id} joined room {room_id}")
    return room_id


async def handle_dom_update(user_id: str, room_id: Optional[str], data: dict):
    """Handle DOM update from host"""
    if not room_id:
        logger.error(f"DOM update from {user_id} but no room_id - user may not be in a room yet")
        # 尝试查找该用户是否在任何房间中
        for rid, room in room_service.rooms.items():
            if user_id in room.connections:
                logger.warning(f"Found user {user_id} in room {rid}, but current_room_id was not set!")
                room_id = rid
                break
        if not room_id:
            logger.error(f"User {user_id} is not in any room, ignoring DOM update")
            return
    
    room = room_service.get_room(room_id)
    if not room:
        logger.warning(f"DOM update for non-existent room {room_id}")
        return
    
    if user_id != room.host_id:
        logger.warning(f"Unauthorized DOM update from {user_id} in room {room_id} (host is {room.host_id})")
        return
    
    # Update room state
    dom = data.get("dom")
    url = data.get("url")
    
    if dom:
        room.current_dom = dom
        room.current_url = url
        logger.info(f"Updated DOM in room {room_id}: length={len(dom)}, url={url}, viewers={room.viewer_count}")
    else:
        logger.warning(f"DOM update in room {room_id} has no DOM content")
    
    # Broadcast to viewers
    sent_count = await room.broadcast({
        "type": "dom_update",
        "dom": room.current_dom,
        "url": room.current_url,
        "timestamp": data.get("timestamp")
    }, exclude_user_id=user_id)
    
    logger.info(f"DOM update broadcasted in room {room_id} to {sent_count} viewers")


async def handle_dom_mutation(user_id: str, room_id: Optional[str], data: dict):
    """Handle incremental DOM mutation from host"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room or user_id != room.host_id:
        logger.warning(f"Unauthorized DOM mutation from {user_id} in room {room_id}")
        return
    
    mutations = data.get("mutations", [])
    
    # Broadcast mutations
    sent_count = await room.broadcast({
        "type": "dom_mutation",
        "mutations": mutations,
        "timestamp": data.get("timestamp")
    }, exclude_user_id=user_id)
    
    logger.debug(f"DOM mutations ({len(mutations)}) broadcasted in room {room_id} to {sent_count} viewers")


async def handle_scroll_update(user_id: str, room_id: Optional[str], data: dict):
    """Handle scroll position update from host"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room or user_id != room.host_id:
        return
    
    await room.broadcast({
        "type": "scroll_update",
        "scrollX": data.get("scrollX"),
        "scrollY": data.get("scrollY")
    }, exclude_user_id=user_id)
    
    logger.debug(f"Scroll update broadcasted in room {room_id}")


async def handle_mouse_move(user_id: str, room_id: Optional[str], data: dict):
    """Handle mouse position update"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room:
        return
    
    await room.broadcast({
        "type": "mouse_move",
        "user_id": user_id,
        "x": data.get("x"),
        "y": data.get("y"),
        "elementPath": data.get("elementPath"),
        "scrollX": data.get("scrollX"),
        "scrollY": data.get("scrollY")
    }, exclude_user_id=user_id)


async def handle_viewer_interaction(user_id: str, room_id: Optional[str], data: dict):
    """Handle interaction from viewer"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room:
        return
    
    # Send to host
    success = await room.send_to_host({
        "type": "viewer_interaction",
        "user_id": user_id,
        "event_type": data.get("event_type"),
        "target": data.get("target"),
        "data": data.get("data")
    })
    
    if success:
        logger.debug(f"Viewer interaction forwarded to host in room {room_id}")
    else:
        logger.warning(f"Failed to forward interaction to host in room {room_id}")


async def handle_interaction_result(user_id: str, room_id: Optional[str], data: dict):
    """Handle interaction result from host"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room or user_id != room.host_id:
        return
    
    target_user = data.get("target_user_id")
    if target_user:
        await room.send_to_user(target_user, {
            "type": "interaction_result",
            "success": data.get("success"),
            "data": data.get("data")
        })


async def handle_leave_room(user_id: str, room_id: Optional[str]):
    """Handle user leaving room"""
    if not room_id:
        return
    
    room = room_service.get_room(room_id)
    if not room:
        return
    
    # Notify others
    await room.broadcast({
        "type": "user_left",
        "user_id": user_id
    })
    
    # Remove user
    user = room_service.remove_user_from_room(room_id, user_id)
    
    if user and user.role == "host":
        # Notify remaining users that room is closing
        await room.broadcast({
            "type": "room_closed",
            "message": "Host has left the room"
        })
        logger.info(f"Room {room_id} closed: host left")


async def handle_resource_response(user_id: str, room_id: Optional[str], data: dict):
    """
    处理主持人返回的资源响应
    
    Args:
        user_id: 用户ID（必须是主持人）
        room_id: 房间ID
        data: 包含request_id和资源数据的消息
    """
    if not room_id:
        logger.warning(f"Resource response from {user_id} but no room_id")
        return
    
    room = room_service.get_room(room_id)
    if not room or user_id != room.host_id:
        logger.warning(f"Unauthorized resource response from {user_id} in room {room_id}")
        return
    
    request_id = data.get("request_id")
    if not request_id:
        logger.warning(f"Resource response missing request_id from {user_id}")
        return
    
    # 解码base64数据
    try:
        base64_data = data.get("data")
        if not base64_data:
            logger.error(f"Resource response missing data: request_id={request_id}")
            return
        
        # 解码base64
        resource_data = base64.b64decode(base64_data)
        content_type = data.get("content_type", "application/octet-stream")
        
        logger.info(f"Received resource from host: request_id={request_id}, size={len(resource_data)} bytes, type={content_type}")
        
        # 导入complete_resource_request函数
        from app.routes.api import complete_resource_request
        
        # 完成资源请求
        complete_resource_request(request_id, resource_data, content_type)
        
    except Exception as e:
        logger.error(f"Error processing resource response: request_id={request_id}, error={e}")


async def handle_disconnect(user_id: str, room_id: Optional[str]):
    """Handle user disconnection"""
    if room_id:
        room = room_service.get_room(room_id)
        if room:
            # Notify others
            await room.broadcast({
                "type": "user_left",
                "user_id": user_id
            })
            
            # Remove user
            user = room_service.remove_user_from_room(room_id, user_id)
            
            if user and user.role == "host":
                # Notify remaining users
                await room.broadcast({
                    "type": "room_closed",
                    "message": "Host disconnected"
                })
                logger.info(f"Room {room_id} closed: host disconnected")
