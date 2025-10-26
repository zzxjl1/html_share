"""HTTP API routes"""
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from datetime import datetime
from typing import Optional
import asyncio
import uuid

from app.services.room_service import room_service
from app.services.connection_manager import connection_manager
from app.core.config import settings
from app.core.logger import logger

router = APIRouter()

# 资源请求的pending状态存储 {request_id: {"future": asyncio.Future, "room_id": str, "url": str}}
pending_resource_requests = {}


@router.get("/")
async def root():
    """Root endpoint with server information"""
    logger.info("Root endpoint accessed")
    
    return {
        "message": f"{settings.APP_NAME} v{settings.APP_VERSION}",
        "status": "running",
        "timestamp": datetime.now().isoformat(),
        "stats": {
            "active_rooms": room_service.get_room_count(),
            "total_users": room_service.get_total_user_count(),
            "active_connections": connection_manager.get_connection_count()
        }
    }


@router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "timestamp": datetime.now().isoformat()
    }


@router.get("/stats")
async def get_statistics():
    """Get detailed statistics"""
    logger.info("Statistics endpoint accessed")
    
    stats = room_service.get_statistics()
    stats["connections"] = connection_manager.get_connection_count()
    stats["timestamp"] = datetime.now().isoformat()
    
    return stats


@router.get("/rooms")
async def list_rooms():
    """List all active rooms"""
    logger.info("List rooms endpoint accessed")
    
    rooms = room_service.get_all_rooms()
    
    return {
        "count": len(rooms),
        "rooms": [
            {
                "room_id": room.room_id,
                "host_id": room.host_id,
                "user_count": room.user_count,
                "viewer_count": room.viewer_count,
                "has_dom": room.current_dom is not None,
                "created_at": room.created_at.isoformat()
            }
            for room in rooms
        ]
    }


@router.get("/rooms/{room_id}")
async def get_room_info(room_id: str):
    """Get information about a specific room"""
    logger.info(f"Get room info: {room_id}")
    
    room = room_service.get_room(room_id)
    
    if not room:
        return {
            "error": "Room not found",
            "room_id": room_id
        }
    
    return {
        "room_id": room.room_id,
        "host_id": room.host_id,
        "user_count": room.user_count,
        "viewer_count": room.viewer_count,
        "has_host": room.has_host,
        "has_dom": room.current_dom is not None,
        "created_at": room.created_at.isoformat(),
        "users": [
            {
                "user_id": user.user_id,
                "role": user.role,
                "joined_at": user.joined_at.isoformat()
            }
            for user in room.get_all_users()
        ]
    }


@router.get("/relay/{room_id}/resource")
async def relay_resource(room_id: str, url: str):
    """
    资源中继端点：Viewer请求需要中继的资源（如图片）
    
    流程：
    1. Viewer发Ajax到此endpoint
    2. 服务端通过WebSocket让主持人获取该资源
    3. 主持人获取后发回服务端
    4. 服务端透传给Viewer
    
    Args:
        room_id: 房间ID
        url: 需要获取的资源URL
    
    Returns:
        资源的二进制数据（带正确的Content-Type）
    """
    logger.info(f"Resource relay request: room={room_id}, url={url}")
    
    # 检查房间是否存在
    room = room_service.get_room(room_id)
    if not room:
        logger.warning(f"Resource relay failed: room {room_id} not found")
        raise HTTPException(status_code=404, detail="Room not found")
    
    if not room.has_host:
        logger.warning(f"Resource relay failed: room {room_id} has no host")
        raise HTTPException(status_code=503, detail="Room has no host")
    
    # 生成请求ID
    request_id = str(uuid.uuid4())
    
    # 创建Future用于等待主持人响应
    future = asyncio.Future()
    pending_resource_requests[request_id] = {
        "future": future,
        "room_id": room_id,
        "url": url
    }
    
    try:
        # 向主持人发送资源请求
        await room.send_to_host({
            "type": "resource_request",
            "request_id": request_id,
            "url": url
        })
        
        logger.info(f"Resource request sent to host: request_id={request_id}")
        
        # 等待主持人响应（超时30秒）
        result = await asyncio.wait_for(future, timeout=30.0)
        
        logger.info(f"Resource received from host: request_id={request_id}, size={len(result['data'])} bytes")
        
        # 返回资源数据
        return Response(
            content=result["data"],
            media_type=result.get("content_type", "application/octet-stream"),
            headers={
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "public, max-age=3600"
            }
        )
    
    except asyncio.TimeoutError:
        logger.error(f"Resource request timeout: request_id={request_id}")
        raise HTTPException(status_code=504, detail="Resource request timeout")
    
    except Exception as e:
        logger.error(f"Resource relay error: request_id={request_id}, error={e}")
        raise HTTPException(status_code=500, detail=f"Resource relay failed: {str(e)}")
    
    finally:
        # 清理pending请求
        pending_resource_requests.pop(request_id, None)


def complete_resource_request(request_id: str, data: bytes, content_type: Optional[str] = None):
    """
    完成资源请求（由WebSocket handler调用）
    
    Args:
        request_id: 请求ID
        data: 资源的二进制数据
        content_type: MIME类型
    """
    if request_id in pending_resource_requests:
        future = pending_resource_requests[request_id]["future"]
        if not future.done():
            future.set_result({
                "data": data,
                "content_type": content_type
            })
            logger.info(f"Resource request completed: request_id={request_id}")
    else:
        logger.warning(f"Unknown resource request ID: {request_id}")
