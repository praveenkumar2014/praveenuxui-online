"""praveenuxui.online — Python FastAPI Service (PostgreSQL / Supabase parity).

Connects to the same db/schema.sql PostgreSQL database as the Node/Vercel API
and exposes OpenAPI Swagger UI at /docs with universal RBAC checks.

Run locally:
  pip install -r requirements.txt
  DATABASE_URL=postgresql://... uvicorn main:app --host 0.0.0.0 --port 8000
"""

from __future__ import annotations

import hashlib
import os
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from rbac import ASSIGNABLE_ROLES, ROLE_PERMISSIONS, get_permissions, require_permission

DATABASE_URL = os.getenv("DATABASE_URL", "")
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://praveenuxui.online",
    "https://www.praveenuxui.online",
    "https://site-praveenuxui-online.vercel.app",
]

app = FastAPI(
    title="praveenuxui.online FastAPI Service",
    version="2.0.0",
    description="Python FastAPI backend sharing db/schema.sql and universal RBAC permissions.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def get_pool():
    if not DATABASE_URL:
        return None
    import asyncpg  # type: ignore

    if not hasattr(app.state, "pool"):
        app.state.pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=10)
    return app.state.pool


async def get_current_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, Any] | None:
    pool = await get_pool()
    if not pool:
        return None
    token = request.cookies.get("praveen_sid")
    if not token and authorization and authorization.startswith("Bearer ses_"):
        token = authorization[7:].strip()
    if not token:
        return None
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT u.id, u.email, u.name, u.role, u.subscription_status, u.created_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.id = $1 AND s.expires_at > NOW()
            """,
            token,
        )
        if not row:
            return None
        user = dict(row)
        user["permissions"] = get_permissions(user["role"])
        return user


class RoleUpdateBody(BaseModel):
    role: str = Field(..., description=f"One of: {', '.join(ASSIGNABLE_ROLES)}")


class SiteSubmitBody(BaseModel):
    title: str
    url: str
    description: str = ""
    categories: list[str] = ["websites"]


@app.get("/api/health")
async def health():
    pool = await get_pool()
    return {
        "ok": True,
        "service": "praveenuxui.online-fastapi",
        "postgres_connected": pool is not None,
        "roles": ASSIGNABLE_ROLES,
    }


@app.get("/api/config")
async def config():
    return {
        "brand": "praveenuxui.online",
        "service": "fastapi",
        "roles": ASSIGNABLE_ROLES,
        "permissionsMatrix": ROLE_PERMISSIONS,
    }


@app.get("/api/auth/me")
async def auth_me(user: dict[str, Any] | None = Depends(get_current_user)):
    if not user:
        return {"user": None, "permissions": get_permissions("guest")}
    return {"user": user, "permissions": user["permissions"]}


@app.get("/api/sites")
async def list_sites(
    category: str = Query(default="all"),
    sort: str = Query(default="recent"),
    q: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=100),
):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="DATABASE_URL not configured")
    offset = (page - 1) * limit
    order_clause = "views_count DESC, saves_count DESC" if sort == "popular" else "published_at DESC NULLS LAST"
    async with pool.acquire() as conn:
        if q.strip():
            rows = await conn.fetch(
                f"""
                SELECT id, slug, title, url, description, thumbnail_url, is_featured, views_count, saves_count, clicks_count, status, published_at
                FROM sites
                WHERE status = 'published'
                  AND search_vector @@ plainto_tsquery('english', $1)
                ORDER BY ts_rank(search_vector, plainto_tsquery('english', $1)) DESC, {order_clause}
                LIMIT $2 OFFSET $3
                """,
                q.strip(),
                limit,
                offset,
            )
        elif category != "all":
            rows = await conn.fetch(
                f"""
                SELECT s.id, s.slug, s.title, s.url, s.description, s.thumbnail_url, s.is_featured, s.views_count, s.saves_count, s.clicks_count, s.status, s.published_at
                FROM sites s
                JOIN site_categories sc ON sc.site_id = s.id
                WHERE s.status = 'published' AND sc.category_slug = $1
                ORDER BY {order_clause}
                LIMIT $2 OFFSET $3
                """,
                category,
                limit,
                offset,
            )
        else:
            rows = await conn.fetch(
                f"""
                SELECT id, slug, title, url, description, thumbnail_url, is_featured, views_count, saves_count, clicks_count, status, published_at
                FROM sites
                WHERE status = 'published'
                ORDER BY {order_clause}
                LIMIT $1 OFFSET $2
                """,
                limit,
                offset,
            )
    return {"items": [dict(r) for r in rows], "page": page, "limit": limit}


@app.get("/api/categories")
async def list_categories():
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="DATABASE_URL not configured")
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT slug, label, short, icon, heading, blurb, sort_order FROM categories ORDER BY sort_order ASC")
    return {"categories": [dict(r) for r in rows]}


@app.get("/api/resources/{kind}")
async def gated_resources(kind: str, user: dict[str, Any] | None = Depends(get_current_user)):
    if kind not in ("assets", "templates"):
        raise HTTPException(status_code=404, detail="Unknown resource kind")
    require_permission(user, f"{kind}:read")
    return {"kind": kind, "role": user["role"], "items": []}


@app.patch("/api/admin/users/{user_id}/role")
async def update_user_role(
    user_id: str,
    body: RoleUpdateBody,
    user: dict[str, Any] | None = Depends(get_current_user),
):
    admin = require_permission(user, "users:manage")
    if body.role not in ASSIGNABLE_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Allowed: {ASSIGNABLE_ROLES}")
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="DATABASE_URL not configured")
    async with pool.acquire() as conn:
        updated = await conn.fetchrow(
            "UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING id, email, name, role, subscription_status",
            body.role,
            user_id,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="User not found")
        await conn.execute(
            "INSERT INTO audit_logs (actor_id, actor_email, action, target_type, target_id, metadata) VALUES ($1, $2, 'user.role_changed', 'user', $3, jsonb_build_object('to', $4::text))",
            admin["id"],
            admin["email"],
            user_id,
            body.role,
        )
    return {"user": dict(updated)}


@app.get("/api/v1/agent/sites")
async def agent_sites(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None),
    limit: int = Query(default=25, ge=1, le=100),
):
    raw_key = authorization[7:].strip() if (authorization and authorization.startswith("Bearer ")) else (x_api_key or "").strip()
    if not raw_key:
        raise HTTPException(status_code=401, detail="Missing API key")
    token_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="DATABASE_URL not configured")
    async with pool.acquire() as conn:
        tok = await conn.fetchrow(
            "SELECT id, scopes, rate_limit_per_min FROM agent_tokens WHERE token_hash = $1 AND revoked_at IS NULL",
            token_hash,
        )
        if not tok:
            raise HTTPException(status_code=401, detail="Invalid or revoked API key")
        scopes = tok["scopes"] or []
        if "sites:read" not in scopes:
            raise HTTPException(status_code=403, detail="Token missing sites:read scope")
        rows = await conn.fetch(
            "SELECT id, slug, title, url, description, is_featured, views_count, saves_count FROM sites WHERE status = 'published' LIMIT $1",
            limit,
        )
        await conn.execute("UPDATE agent_tokens SET requests_count = requests_count + 1, last_used_at = NOW() WHERE id = $1", tok["id"])
    return {"source": "praveenuxui.online-fastapi", "count": len(rows), "items": [dict(r) for r in rows]}
