"""
VaultFlow.ai — Google sign-in
Verifies Google's ID token, then issues our own login token. Google's token
expires after an hour, so it is only used once, at sign-in.
"""
import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel

import database as db
from config import GOOGLE_CLIENT_ID, LOGIN_TTL_DAYS

router = APIRouter(prefix="/auth")


class GoogleSignIn(BaseModel):
    credential: str


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _bearer_token(authorization: str | None = Header(None)) -> str | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    return authorization.removeprefix("Bearer ").strip()


async def get_current_user(token: str | None = Depends(_bearer_token)) -> dict | None:
    """Return the signed-in user, or None for anonymous requests. Rejects bad tokens."""
    if token is None:
        return None
    user = await db.get_user_by_token(hash_token(token))
    if not user:
        raise HTTPException(status_code=401, detail="Your login is invalid or has expired. Please sign in again.")
    return user


async def require_user(user: dict | None = Depends(get_current_user)) -> dict:
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in first.")
    return user


@router.post("/google")
async def sign_in_with_google(body: GoogleSignIn):
    """Exchange a Google ID token for a VaultFlow login token."""
    # Without a client ID, Google's library would accept tokens issued to any app
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Sign-in is not set up: GOOGLE_CLIENT_ID is missing.")
    try:
        claims = await asyncio.to_thread(
            id_token.verify_oauth2_token,
            body.credential, google_requests.Request(), GOOGLE_CLIENT_ID, clock_skew_in_seconds=10,
        )
    except google_exceptions.TransportError as e:
        raise HTTPException(status_code=503, detail="Could not reach Google to verify your login.") from e
    except (ValueError, google_exceptions.GoogleAuthError) as e:
        raise HTTPException(status_code=401, detail="Google sign-in could not be verified.") from e

    user = await db.upsert_user(claims["sub"], claims.get("email"), claims.get("name"), claims.get("picture"))
    token = secrets.token_urlsafe(32)
    await db.store_login_token(hash_token(token), user["id"], datetime.now(timezone.utc) + timedelta(days=LOGIN_TTL_DAYS))
    return {"token": token, "user": user}


@router.get("/me")
async def me(user: dict = Depends(require_user)):
    return user


@router.post("/logout", status_code=204)
async def logout(token: str | None = Depends(_bearer_token)):
    if token:
        await db.delete_login_token(hash_token(token))
