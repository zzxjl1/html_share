"""Logging configuration for the application"""
import logging
import sys
from pathlib import Path
from logging.handlers import RotatingFileHandler
from app.core.config import settings


def setup_logger(name: str = "dom_sync") -> logging.Logger:
    """
    Configure and return a logger with file and console handlers
    
    Args:
        name: Logger name
        
    Returns:
        Configured logger instance
    """
    logger = logging.getLogger(name)
    logger.setLevel(getattr(logging, settings.LOG_LEVEL))
    
    # Avoid duplicate handlers
    if logger.handlers:
        return logger
    
    # Format
    formatter = logging.Formatter(
        settings.LOG_FORMAT,
        datefmt="%Y-%m-%d %H:%M:%S"
    )
    
    # Console handler
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(logging.DEBUG if settings.DEBUG else logging.INFO)
    console_handler.setFormatter(formatter)
    logger.addHandler(console_handler)
    
    # File handler (rotating)
    log_file = Path(settings.LOG_FILE)
    log_file.parent.mkdir(parents=True, exist_ok=True)
    
    file_handler = RotatingFileHandler(
        log_file,
        maxBytes=settings.LOG_MAX_BYTES,
        backupCount=settings.LOG_BACKUP_COUNT,
        encoding='utf-8'
    )
    file_handler.setLevel(logging.DEBUG)
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
    
    return logger


# Global logger instance
logger = setup_logger()


def log_websocket_event(event_type: str, user_id: str, room_id: str = None, **kwargs):
    """Log WebSocket events with structured data"""
    extra_data = " | ".join(f"{k}={v}" for k, v in kwargs.items())
    log_msg = f"[WS Event] {event_type} | user={user_id}"
    
    if room_id:
        log_msg += f" | room={room_id}"
    
    if extra_data:
        log_msg += f" | {extra_data}"
    
    logger.info(log_msg)


def log_room_event(event_type: str, room_id: str, **kwargs):
    """Log room management events"""
    extra_data = " | ".join(f"{k}={v}" for k, v in kwargs.items())
    log_msg = f"[Room Event] {event_type} | room={room_id}"
    
    if extra_data:
        log_msg += f" | {extra_data}"
    
    logger.info(log_msg)


def log_error(error_type: str, error: Exception, **kwargs):
    """Log errors with context"""
    extra_data = " | ".join(f"{k}={v}" for k, v in kwargs.items())
    log_msg = f"[ERROR] {error_type}: {str(error)}"
    
    if extra_data:
        log_msg += f" | {extra_data}"
    
    logger.error(log_msg, exc_info=True)
