"""Room management service"""
from typing import Dict, Optional, List
import uuid
from datetime import datetime, timedelta

from app.models.room import Room, User
from app.core.config import settings
from app.core.logger import logger, log_room_event, log_error


class RoomService:
    """Service for managing rooms and their lifecycle"""
    
    def __init__(self):
        self.rooms: Dict[str, Room] = {}
        logger.info("RoomService initialized")
    
    def create_room(self, host_id: str) -> Room:
        """
        Create a new room
        
        Args:
            host_id: User ID of the host
            
        Returns:
            Created Room object
            
        Raises:
            ValueError: If maximum room limit reached
        """
        if len(self.rooms) >= settings.MAX_ROOMS:
            logger.warning(f"Maximum room limit reached: {settings.MAX_ROOMS}")
            raise ValueError(f"Maximum room limit ({settings.MAX_ROOMS}) reached")
        
        # Generate unique room ID
        room_id = str(uuid.uuid4())[:8]
        while room_id in self.rooms:
            room_id = str(uuid.uuid4())[:8]
        
        room = Room(room_id=room_id, host_id=host_id)
        self.rooms[room_id] = room
        
        log_room_event("CREATED", room_id, host_id=host_id, total_rooms=len(self.rooms))
        logger.info(f"Room created: {room}")
        
        return room
    
    def get_room(self, room_id: str) -> Optional[Room]:
        """
        Get a room by ID
        
        Args:
            room_id: Room identifier
            
        Returns:
            Room object or None if not found
        """
        return self.rooms.get(room_id)
    
    def delete_room(self, room_id: str) -> bool:
        """
        Delete a room
        
        Args:
            room_id: Room identifier
            
        Returns:
            True if deleted, False if not found
        """
        room = self.rooms.pop(room_id, None)
        if room:
            log_room_event("DELETED", room_id, 
                          user_count=room.user_count,
                          total_rooms=len(self.rooms))
            logger.info(f"Room deleted: {room_id}")
            return True
        return False
    
    def add_user_to_room(self, room_id: str, user: User) -> bool:
        """
        Add a user to a room
        
        Args:
            room_id: Room identifier
            user: User object to add
            
        Returns:
            True if added successfully, False otherwise
        """
        room = self.get_room(room_id)
        if not room:
            logger.warning(f"Cannot add user to non-existent room: {room_id}")
            return False
        
        if room.user_count >= settings.MAX_USERS_PER_ROOM:
            logger.warning(f"Room {room_id} is full: {room.user_count}/{settings.MAX_USERS_PER_ROOM}")
            return False
        
        success = room.add_user(user)
        if success:
            log_room_event("USER_ADDED", room_id, 
                          user_id=user.user_id,
                          role=user.role,
                          total_users=room.user_count)
            logger.info(f"User {user.user_id} ({user.role}) added to room {room_id}")
        
        return success
    
    def remove_user_from_room(self, room_id: str, user_id: str) -> Optional[User]:
        """
        Remove a user from a room
        
        Args:
            room_id: Room identifier
            user_id: User identifier
            
        Returns:
            Removed User object or None
        """
        room = self.get_room(room_id)
        if not room:
            return None
        
        user = room.remove_user(user_id)
        if user:
            log_room_event("USER_REMOVED", room_id,
                          user_id=user_id,
                          role=user.role,
                          remaining_users=room.user_count)
            logger.info(f"User {user_id} removed from room {room_id}")
            
            # Delete room if host left or no users remain
            if user_id == room.host_id or not room.is_active:
                logger.info(f"Room {room_id} will be deleted: "
                          f"host_left={user_id == room.host_id}, "
                          f"no_users={not room.is_active}")
                self.delete_room(room_id)
        
        return user
    
    def get_all_rooms(self) -> List[Room]:
        """Get list of all active rooms"""
        return list(self.rooms.values())
    
    def get_room_count(self) -> int:
        """Get total number of active rooms"""
        return len(self.rooms)
    
    def get_total_user_count(self) -> int:
        """Get total number of users across all rooms"""
        return sum(room.user_count for room in self.rooms.values())
    
    def cleanup_inactive_rooms(self, max_age_minutes: int = 60) -> int:
        """
        Clean up rooms that are inactive or too old
        
        Args:
            max_age_minutes: Maximum age of a room in minutes
            
        Returns:
            Number of rooms deleted
        """
        logger.info(f"Starting room cleanup (max_age={max_age_minutes}min)")
        
        now = datetime.now()
        rooms_to_delete = []
        
        for room_id, room in self.rooms.items():
            # Check if room is inactive
            if not room.is_active:
                logger.debug(f"Room {room_id} marked for deletion: inactive")
                rooms_to_delete.append(room_id)
                continue
            
            # Check if room is too old
            age = (now - room.created_at).total_seconds() / 60
            if age > max_age_minutes:
                logger.debug(f"Room {room_id} marked for deletion: too old ({age:.1f}min)")
                rooms_to_delete.append(room_id)
        
        # Delete marked rooms
        deleted_count = 0
        for room_id in rooms_to_delete:
            if self.delete_room(room_id):
                deleted_count += 1
        
        if deleted_count > 0:
            logger.info(f"Cleanup completed: {deleted_count} rooms deleted")
        else:
            logger.debug("Cleanup completed: no rooms deleted")
        
        return deleted_count
    
    def get_statistics(self) -> dict:
        """Get statistics about rooms and users"""
        stats = {
            "total_rooms": self.get_room_count(),
            "total_users": self.get_total_user_count(),
            "rooms": []
        }
        
        for room in self.rooms.values():
            stats["rooms"].append({
                "room_id": room.room_id,
                "host_id": room.host_id,
                "user_count": room.user_count,
                "viewer_count": room.viewer_count,
                "has_dom": room.current_dom is not None,
                "created_at": room.created_at.isoformat(),
                "age_minutes": (datetime.now() - room.created_at).total_seconds() / 60
            })
        
        return stats


# Global room service instance
room_service = RoomService()
