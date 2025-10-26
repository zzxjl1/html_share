"""WebSocket connection manager"""
from typing import Dict, Optional
from fastapi import WebSocket
from datetime import datetime

from app.core.logger import logger, log_websocket_event, log_error


class ConnectionManager:
    """Manage WebSocket connections"""
    
    def __init__(self):
        self.active_connections: Dict[str, WebSocket] = {}
        self.connection_times: Dict[str, datetime] = {}
        logger.info("ConnectionManager initialized")
    
    async def connect(self, user_id: str, websocket: WebSocket) -> None:
        """
        Accept and store a WebSocket connection
        
        Args:
            user_id: User identifier
            websocket: WebSocket connection
        """
        await websocket.accept()
        self.active_connections[user_id] = websocket
        self.connection_times[user_id] = datetime.now()
        
        log_websocket_event("CONNECTED", user_id, 
                           total_connections=len(self.active_connections))
        logger.info(f"WebSocket connected: user={user_id}")
    
    def disconnect(self, user_id: str) -> None:
        """
        Remove a WebSocket connection
        
        Args:
            user_id: User identifier
        """
        if user_id in self.active_connections:
            self.active_connections.pop(user_id)
            connection_time = self.connection_times.pop(user_id, None)
            
            if connection_time:
                duration = (datetime.now() - connection_time).total_seconds()
                log_websocket_event("DISCONNECTED", user_id,
                                   duration_seconds=f"{duration:.1f}",
                                   total_connections=len(self.active_connections))
            else:
                log_websocket_event("DISCONNECTED", user_id,
                                   total_connections=len(self.active_connections))
            
            logger.info(f"WebSocket disconnected: user={user_id}")
    
    def is_connected(self, user_id: str) -> bool:
        """Check if a user is connected"""
        return user_id in self.active_connections
    
    def get_connection(self, user_id: str) -> Optional[WebSocket]:
        """Get a WebSocket connection by user ID"""
        return self.active_connections.get(user_id)
    
    def get_connection_count(self) -> int:
        """Get total number of active connections"""
        return len(self.active_connections)
    
    def get_connection_duration(self, user_id: str) -> Optional[float]:
        """
        Get connection duration in seconds
        
        Args:
            user_id: User identifier
            
        Returns:
            Duration in seconds or None if not connected
        """
        if user_id not in self.connection_times:
            return None
        
        duration = (datetime.now() - self.connection_times[user_id]).total_seconds()
        return duration


# Global connection manager instance
connection_manager = ConnectionManager()
