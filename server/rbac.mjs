/**
 * Universal Role-Based Access Control (RBAC) matrix for praveenuxui.online
 * Shared across Node API, Vercel Serverless, and frontend UI permissions.
 */

export const ROLES = ["guest", "user", "pro", "sponsor", "moderator", "admin"];

export const ASSIGNABLE_ROLES = ["user", "pro", "sponsor", "moderator", "admin"];

export const ROLE_PERMISSIONS = {
  guest: ["sites:read", "categories:read", "sites:submit", "ads:submit"],
  user: [
    "sites:read",
    "categories:read",
    "sites:submit",
    "ads:submit",
    "saved:write",
    "collections:write",
    "tokens:manage",
  ],
  pro: [
    "sites:read",
    "categories:read",
    "sites:submit",
    "ads:submit",
    "saved:write",
    "collections:write",
    "tokens:manage",
    "assets:read",
    "templates:read",
    "collections:unlimited",
  ],
  sponsor: [
    "sites:read",
    "categories:read",
    "sites:submit",
    "ads:submit",
    "ads:own:read",
    "saved:write",
    "collections:write",
    "tokens:manage",
  ],
  moderator: [
    "sites:read",
    "categories:read",
    "sites:submit",
    "ads:submit",
    "saved:write",
    "collections:write",
    "tokens:manage",
    "sites:moderate",
    "assets:read",
    "templates:read",
    "audit:read",
  ],
  admin: [
    "sites:read",
    "categories:read",
    "sites:submit",
    "ads:submit",
    "ads:own:read",
    "ads:manage",
    "saved:write",
    "collections:write",
    "collections:unlimited",
    "tokens:manage",
    "assets:read",
    "templates:read",
    "sites:moderate",
    "sites:manage",
    "categories:manage",
    "users:manage",
    "audit:read",
    "export:read",
  ],
};

export function getPermissionsForRole(role) {
  const key = ROLE_PERMISSIONS[role] ? role : "guest";
  return [...ROLE_PERMISSIONS[key]];
}

export function hasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.guest;
  return perms.includes(permission);
}

export function isValidRole(role) {
  return typeof role === "string" && ASSIGNABLE_ROLES.includes(role);
}
