"""Universal Role-Based Access Control (RBAC) matrix for the FastAPI service.
Matches server/rbac.mjs 1-to-1 so Node, Vercel, and FastAPI stay consistent.
"""

from fastapi import HTTPException, status

ASSIGNABLE_ROLES = ["user", "pro", "sponsor", "moderator", "admin"]

ROLE_PERMISSIONS: dict[str, list[str]] = {
    "guest": ["sites:read", "categories:read", "sites:submit", "ads:submit"],
    "user": [
        "sites:read", "categories:read", "sites:submit", "ads:submit",
        "saved:write", "collections:write", "tokens:manage",
    ],
    "pro": [
        "sites:read", "categories:read", "sites:submit", "ads:submit",
        "saved:write", "collections:write", "tokens:manage",
        "assets:read", "templates:read", "collections:unlimited",
    ],
    "sponsor": [
        "sites:read", "categories:read", "sites:submit", "ads:submit",
        "ads:own:read", "saved:write", "collections:write", "tokens:manage",
    ],
    "moderator": [
        "sites:read", "categories:read", "sites:submit", "ads:submit",
        "saved:write", "collections:write", "tokens:manage",
        "sites:moderate", "assets:read", "templates:read", "audit:read",
    ],
    "admin": [
        "sites:read", "categories:read", "sites:submit", "ads:submit",
        "ads:own:read", "ads:manage", "saved:write", "collections:write",
        "collections:unlimited", "tokens:manage", "assets:read", "templates:read",
        "sites:moderate", "sites:manage", "categories:manage", "users:manage",
        "audit:read", "export:read",
    ],
}


def get_permissions(role: str) -> list[str]:
    return list(ROLE_PERMISSIONS.get(role, ROLE_PERMISSIONS["guest"]))


def require_permission(user: dict | None, permission: str) -> dict:
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    role = user.get("role", "guest")
    if permission not in ROLE_PERMISSIONS.get(role, []):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Missing required permission: {permission} (current role: {role})",
        )
    return user
