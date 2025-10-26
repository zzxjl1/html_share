"""Room model and related data structures"""
from typing import Dict, Optional, List
from dataclasses import dataclass, field
from datetime import datetime
from fastapi import WebSocket


@dataclass
class User:
    """User connected to a room"""
    user_id: str
    websocket: WebSocket
    role: str  # 'host' or 'viewer'
    joined_at: datetime = field(default_factory=datetime.now)
    
    def __str__(self) -> str:
        return f"User({self.user_id}, role={self.role})"


@dataclass
class Room:
    """
    Room for real-time DOM synchronization
    
    Attributes:
        room_id: Unique room identifier
        host_id: User ID of the room host
        connections: Dictionary of user_id -> User
        current_dom: Current DOM state (HTML)
        current_url: Current URL being shared
        created_at: Room creation timestamp
    """
    room_id: str
    host_id: str
    connections: Dict[str, User] = field(default_factory=dict)
    current_dom: Optional[str] = None
    current_url: Optional[str] = None
    created_at: datetime = field(default_factory=datetime.now)
    
    @property
    def user_count(self) -> int:
        """Get current number of users in the room"""
        return len(self.connections)
    
    @property
    def viewer_count(self) -> int:
        """Get number of viewers (excluding host)"""
        return sum(1 for user in self.connections.values() if user.role == 'viewer')
    
    @property
    def is_active(self) -> bool:
        """Check if room has any active connections"""
        return len(self.connections) > 0
    
    @property
    def has_host(self) -> bool:
        """Check if host is still connected"""
        return self.host_id in self.connections
    
    def add_user(self, user: User) -> bool:
        """
        Add a user to the room
        
        Args:
            user: User object to add
            
        Returns:
            True if added successfully, False otherwise
        """
        if user.user_id in self.connections:
            return False
        
        self.connections[user.user_id] = user
        return True
    
    def remove_user(self, user_id: str) -> Optional[User]:
        """
        Remove a user from the room
        
        Args:
            user_id: User ID to remove
            
        Returns:
            Removed User object or None if not found
        """
        return self.connections.pop(user_id, None)
    
    def get_user(self, user_id: str) -> Optional[User]:
        """Get a user by ID"""
        return self.connections.get(user_id)
    
    def get_all_users(self) -> List[User]:
        """Get list of all users in the room"""
        return list(self.connections.values())
    
    def get_viewers(self) -> List[User]:
        """Get list of all viewers (excluding host)"""
        return [user for user in self.connections.values() if user.role == 'viewer']
    
    async def broadcast(self, message: dict, exclude_user_id: Optional[str] = None) -> int:
        """
        Broadcast a message to all users in the room
        
        Args:
            message: Message dictionary to send
            exclude_user_id: Optional user ID to exclude from broadcast
            
        Returns:
            Number of successful sends
        """
        sent_count = 0
        disconnected = []
        
        for user_id, user in self.connections.items():
            if user_id == exclude_user_id:
                continue
            
            try:
                await user.websocket.send_json(message)
                sent_count += 1
            except Exception as e:
                disconnected.append(user_id)
        
        # Clean up disconnected users
        for user_id in disconnected:
            self.connections.pop(user_id, None)
        
        return sent_count
    
    async def send_to_host(self, message: dict) -> bool:
        """
        Send a message to the room host
        
        Args:
            message: Message dictionary to send
            
        Returns:
            True if sent successfully, False otherwise
        """
        if self.host_id not in self.connections:
            return False
        
        try:
            await self.connections[self.host_id].websocket.send_json(message)
            return True
        except Exception:
            return False
    
    async def send_to_user(self, user_id: str, message: dict) -> bool:
        """
        Send a message to a specific user
        
        Args:
            user_id: Target user ID
            message: Message dictionary to send
            
        Returns:
            True if sent successfully, False otherwise
        """
        if user_id not in self.connections:
            return False
        
        try:
            await self.connections[user_id].websocket.send_json(message)
            return True
        except Exception:
            return False
    
    def __str__(self) -> str:
        return (f"Room({self.room_id}, host={self.host_id}, "
                f"users={self.user_count}, viewers={self.viewer_count})")
