"""
JWT Authentication Middleware for NLP Service

Validates JWT tokens from Authorization header using RS256 public key.
Integrates with the same JWT_PUBLIC_KEY used by other Langphy services.
"""
import hmac
import logging
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import get_settings

logger = logging.getLogger(__name__)

security = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    """
    Extract and validate JWT token from Authorization header.
    
    Returns:
        dict: User payload with at minimum 'user_id' (UUID string)
        
    Raises:
        HTTPException: 401 if token missing, invalid, or expired
    """
    settings = get_settings()
    
    if not credentials:
        logger.warning("Missing Authorization header from %s", request.client.host if request.client else "unknown")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    token = credentials.credentials
    
    try:
        payload = jwt.decode(
            token,
            settings.JWT_PUBLIC_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            audience=settings.JWT_AUDIENCE,
            issuer=settings.JWT_ISSUER,
            options={"require": ["exp", "iat", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        logger.warning("Expired token from %s", request.client.host if request.client else "unknown")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
            headers={"WWW-Authenticate": "Bearer error=\"token_expired\""},
        )
    except jwt.InvalidAudienceError:
        logger.warning("Invalid audience in token from %s", request.client.host if request.client else "unknown")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token audience",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_audience\""},
        )
    except jwt.InvalidIssuerError:
        logger.warning("Invalid issuer in token from %s", request.client.host if request.client else "unknown")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_issuer\""},
        )
    except jwt.InvalidTokenError as e:
        logger.warning("Invalid token from %s: %s", request.client.host if request.client else "unknown", e)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\""},
        )
    
    user_id = payload.get("sub")
    if not user_id:
        logger.error("Token missing 'sub' claim")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: missing user identifier",
        )
    
    request.state.user_id = user_id
    request.state.user_payload = payload
    
    return {
        "user_id": user_id,
        "payload": payload,
    }


async def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[dict]:
    """Optional authentication - returns None if no valid token."""
    if not credentials:
        return None
    
    try:
        return await get_current_user(request, credentials)
    except HTTPException:
        return None


def require_auth(user: dict = Depends(get_current_user)) -> dict:
    """Dependency that requires authentication."""
    return user


async def require_auth_or_internal_token(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    """
    Accept EITHER a valid user JWT OR the shared internal service token
    (X-Internal-Token header, compared in constant time).

    Used for backend-to-backend endpoints (e.g. evaluate-speaking called by the
    speech-worker) that cannot carry an end-user JWT. If INTERNAL_SERVICE_TOKEN
    is not configured the internal path is disabled and a valid JWT is required,
    preserving the previous behaviour.
    """
    settings = get_settings()
    internal_token = settings.INTERNAL_SERVICE_TOKEN

    if internal_token:
        supplied = request.headers.get("X-Internal-Token")
        if supplied and hmac.compare_digest(supplied, internal_token):
            request.state.internal = True
            return {"internal": True}

    return await get_current_user(request, credentials)