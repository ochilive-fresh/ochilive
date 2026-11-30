# Admin API contract

> **Status: implemented** in `ochilive-backend` (`src/routes/adminRoutes.js`, `src/controllers/adminController.js`). All endpoints below are live under `/api/admin`.

The admin console (`/admin`) calls endpoints under `/api/admin`.

## Authentication & authorization

- All `/api/admin/*` routes require a valid `Authorization: Bearer <token>` header (same session tokens as the rest of the API).
- The authenticated user must be an admin. The backend checks `user.role === 'admin'` (also accepts `isAdmin`/`accountType === 'admin'`).
- Admin accounts get `role: 'admin'` automatically when their email is listed in the backend `ADMIN_EMAILS` env var (comma-separated) — applied at registration, Google signup, and promoted on next login for existing accounts. Alternatively set `role: 'admin'` directly on the user document in MongoDB.
- `role` is included in the sanitized user payload returned by login/register, so it lands in `ochi_user` in localStorage.
- Non-admin authenticated requests return `403` with `{ "message": "Admin access required." }`.
- Unauthenticated requests return `401`.
- Suspended users (`status: 'suspended'`, set via `PATCH /admin/users/:id/status`) cannot log in and get `403 ACCOUNT_SUSPENDED` on authenticated routes.

## Implemented endpoints

| Method & path | Purpose |
| --- | --- |
| `GET /api/admin/overview` | Stats + recent signups + recent activity (spec below) |
| `GET /api/admin/users?q=&page=&limit=` | Paginated user search/list → `{ users, hasMore, page }` |
| `PATCH /api/admin/users/:id/status` `{ status: "active" \| "suspended" }` | Suspend/reactivate a user |
| `DELETE /api/admin/users/:id` | Delete a user account |
| `GET /api/admin/content?type=videos&page=&limit=` | Paginated video list → `{ videos, hasMore, page }` |
| `DELETE /api/admin/content/:id` | Remove a video/post |

User objects in these lists include `id`, `name`, `username`, `email`, `accountType`, `role`, `status`, `createdAt`, `profilePictureUrl` — never `password` or payout secrets.

## `GET /api/admin/overview`

Platform-wide summary for the admin dashboard.

**Response `200`:**

```json
{
  "stats": {
    "totalUsers": 1284,
    "newUsersLast7Days": 37,
    "totalPosts": 5410,
    "totalLiveRooms": 312,
    "activeLiveRooms": 4,
    "totalViews": 98230,
    "totalLikes": 15200
  },
  "recentSignups": [
    {
      "id": "user_123",
      "name": "Ada Creator",
      "username": "ada",
      "profilePictureUrl": "https://…",
      "accountType": "comedian",
      "createdAt": "2026-11-28T10:00:00.000Z"
    }
  ],
  "recentActivity": [
    {
      "id": "act_1",
      "type": "signup",
      "summary": "New creator signed up",
      "actor": "ada",
      "occurredAt": "2026-11-28T10:00:00.000Z"
    }
  ]
}
```

## Response notes

- `stats` keys are rendered as cards; missing keys display `0`. Add more keys freely — the UI only reads the ones above.
- `recentSignups`: latest ~10 users, newest first.
- `recentActivity`: latest ~15 platform events synthesized from recent signups, published posts, and live-room updates. `type` is a free-form string (`signup`, `post`, `room`) used for future filtering.
- All list fields are arrays; empty lists return `[]`, never `null`.
