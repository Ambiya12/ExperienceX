# Authentication and Security Design

## Purpose

This document defines the recommended secure authentication model for the professional-practice MVP.

It covers:

- `client` and `admin` roles
- secure signup and login
- password reset
- session protection
- rate limiting
- CSRF guidance
- secure cookie handling
- frontend and backend responsibilities

This design assumes:

- `React + Vite + TypeScript` frontend
- `Fastify + TypeScript` backend
- `PostgreSQL + Prisma`
- cookie-based server sessions

## Recommended Auth Model

Use server-managed sessions with opaque session tokens stored in secure cookies.

Do not use JWT access tokens for the MVP.

### Why

- Easier revocation than JWTs
- Better fit for admin/client role changes
- Simpler password reset invalidation
- Safer default for a browser-based professional app

## Roles and Authorization

### Roles

- `client`
- `admin`

### Authorization Rules

- `client` can only access their own profile, bookings, and related resources
- `admin` can manage practitioner availability, view all bookings, and perform operational actions
- frontend route protection is for UX only
- backend authorization is the real enforcement layer

### Backend Authorization Pattern

Recommended Fastify guards:

- `authenticate` for any signed-in route
- `requireRole('admin')` for admin-only routes
- ownership checks in services for client-scoped resources

Examples:

- `GET /api/v1/bookings/me`: authenticated client or admin
- `GET /api/v1/admin/bookings`: admin only
- `POST /api/v1/bookings/:bookingId/cancel`: client can cancel own booking, admin can cancel any allowed booking

## Login and Signup Design

### Signup

Recommended MVP rules:

- open self-signup is allowed for `client`
- `admin` accounts are created manually or through a controlled seed/internal flow
- email is normalized to lowercase before lookup and storage
- password is hashed with `argon2id`

Signup flow:

1. User submits email, password, and minimal profile fields.
2. Backend validates payload with strict schema validation.
3. Backend creates a `users` row with `role = 'client'`.
4. Backend creates a linked `clients` row.
5. Backend creates a fresh session.
6. Backend sets the secure session cookie.
7. Backend returns minimal user/session metadata.

### Login

Login flow:

1. User submits email and password.
2. Backend normalizes the email.
3. Backend loads the user by email.
4. Backend verifies the password with `argon2.verify()`.
5. Backend rejects suspended, deleted, or locked accounts.
6. Backend generates a new session identifier.
7. Backend stores the new session server-side.
8. Backend sets the secure session cookie.
9. Backend returns minimal auth state.

### Login Security Rules

- Always return a generic login error such as `Invalid email or password`
- Do not reveal whether the email exists
- Use similar response timing for invalid email and invalid password cases
- Regenerate the session identifier on every successful login
- Record login success and failure in audit/security logs

## Password Hashing

Use `argon2id`.

Recommended baseline:

- memory cost: tune to roughly `64-128 MB`
- time cost: `2-4`
- parallelism: `1-2`

Tune this on production-like hardware so verification remains slow enough to resist brute force while still being acceptable for login UX.

### Password Policy

- minimum length: `12`
- allow passphrases
- avoid brittle composition rules unless required by policy
- optionally add breached-password screening later

## Session Design

Use opaque server-side sessions.

### Session Behavior

- store only an opaque session token in the cookie
- store the session record in PostgreSQL
- hash the session token before storing it server-side
- validate session existence, expiry, and revocation on every authenticated request

### Recommended Session Table

`sessions`

- `id uuid primary key`
- `user_id uuid not null references users(id)`
- `session_token_hash text not null unique`
- `created_at timestamptz not null default now()`
- `last_seen_at timestamptz not null default now()`
- `expires_at timestamptz not null`
- `revoked_at timestamptz`
- `ip_hash text`
- `user_agent_hash text`
- `rotated_from_session_id uuid references sessions(id)`

### Session Lifetimes

Recommended baseline for MVP:

- idle timeout: `15-30 minutes` for admin sessions
- idle timeout: `24 hours` max for client sessions if you want a gentler UX
- absolute timeout: `8-24 hours` for admin, `7-30 days` max for clients depending on business risk

If you want one shared default for MVP simplicity:

- idle timeout: `24 hours`
- absolute timeout: `7 days`

Admin routes can later enforce shorter session lifetimes or recent-auth requirements.

### Session Rotation and Revocation

Rotate session IDs on:

- successful login
- password reset completion
- password change
- privilege or account status changes

Revoke sessions on:

- logout
- password reset
- account suspension
- suspicious activity

Recommended endpoint:

- `POST /api/v1/auth/logout-all`

This should revoke all active sessions for the current user.

### Session Fixation Protection

- never upgrade a pre-auth session into an authenticated session
- always create a new session identifier on login
- clear any stale anonymous state that could be reused during login

## Secure Cookie Handling

The session cookie must be configured defensively.

### Cookie Settings

- `httpOnly: true`
- `secure: true` outside local development
- `sameSite: 'lax'` by default
- `path: '/'`
- no `domain` unless cross-subdomain sharing is explicitly required

If deployment allows it, prefer the `__Host-` cookie prefix in production.

Example intent:

- `Set-Cookie: __Host-session=...; Path=/; HttpOnly; Secure; SameSite=Lax`

### Cookie Rules

- do not store role, permissions, email, or profile data in the cookie
- do not store raw reset tokens in cookies
- do not expose the session token to JavaScript

## CSRF Protection

Because authentication uses cookies, CSRF protection is required for all state-changing routes.

### Recommended Strategy

Use a layered approach:

1. `SameSite=Lax` cookies
2. CSRF token validation on `POST`, `PUT`, `PATCH`, and `DELETE`
3. `Origin` validation on browser requests

### Practical SPA Pattern

Recommended approach:

- backend issues a CSRF token via `GET /api/v1/auth/csrf` or includes it in the session bootstrap response
- frontend stores the CSRF token in memory only
- frontend sends the token in `X-CSRF-Token` on mutating requests
- backend verifies the token against session state or a double-submit cookie

### CSRF Rules

- do not exempt logout, password reset confirmation, profile updates, or booking mutations
- reject unsupported browser form content types unless explicitly needed
- validate `Origin` against the known frontend origin

## Password Reset Design

Use short-lived, single-use reset tokens.

### Reset Request Flow

1. User submits email to `POST /api/v1/auth/password-reset/request`.
2. Backend always returns the same generic success message.
3. If the user exists, backend generates a random token.
4. Backend stores only the hashed token.
5. Backend sets a short expiry such as `15-30 minutes`.
6. Backend emails the raw token in a reset link.

### Reset Confirm Flow

1. User submits token and new password to `POST /api/v1/auth/password-reset/confirm`.
2. Backend hashes the token and finds an unused, unexpired record.
3. Backend validates the new password.
4. Backend updates the password hash.
5. Backend marks the reset token as used.
6. Backend revokes all existing sessions for that user.
7. Backend returns success and requires a fresh login.

### Reset Token Table

`password_reset_tokens`

- `id uuid primary key`
- `user_id uuid not null references users(id)`
- `token_hash text not null unique`
- `created_at timestamptz not null default now()`
- `expires_at timestamptz not null`
- `used_at timestamptz`
- `requested_ip_hash text`
- `requested_user_agent_hash text`

### Reset Security Rules

- return the same public response whether the email exists or not
- store only token hashes, never raw tokens
- invalidate older unused reset tokens when issuing a new one
- revoke all sessions after a successful password reset

## Recommended Auth Endpoints

### Public

- `POST /api/v1/auth/signup`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/password-reset/request`
- `POST /api/v1/auth/password-reset/confirm`
- `GET /api/v1/auth/csrf`

### Authenticated

- `GET /api/v1/auth/session`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/logout-all`

### Endpoint Behavior

#### `POST /api/v1/auth/login`

- accepts email and password
- on success: creates session, sets cookie, returns minimal auth payload
- on failure: `401` with generic message

#### `GET /api/v1/auth/session`

- validates the current session cookie
- returns minimal user data needed by the SPA
- returns `401` if unauthenticated
- should use `Cache-Control: no-store`

#### `POST /api/v1/auth/logout`

- revokes current session
- clears session cookie
- returns `204`

#### `POST /api/v1/auth/password-reset/request`

- always returns success regardless of account existence
- should be heavily rate limited

#### `POST /api/v1/auth/password-reset/confirm`

- accepts token and new password
- returns generic `400 Invalid or expired token` when invalid

## API Security Rules

### Error Handling

Use generic auth errors:

- `401 Invalid credentials`
- `400 Invalid or expired token`
- `403 Forbidden`

Do not leak:

- account existence
- lock/suspension specifics on public endpoints
- whether a reset token was close to valid

### Headers

Recommended headers and controls:

- `Content-Type: application/json`
- `Cache-Control: no-store` on auth and reset responses
- `X-Content-Type-Options: nosniff`
- `Strict-Transport-Security` in HTTPS environments
- `Referrer-Policy: strict-origin-when-cross-origin`

### CORS

- allow only the known frontend origin
- enable credentials explicitly
- do not use wildcard origins with credentialed requests

## Rate Limiting

Use both IP-based and account-based limits where possible.

### Recommended Baselines

#### Login

- per IP: `5-10 attempts / 15 minutes`
- per email/account: `5 attempts / 15 minutes`

#### Password Reset Request

- per IP: `10-20 attempts / hour`
- per email/account: `3-5 attempts / hour`

#### Password Reset Confirm

- per IP: `5-10 attempts / hour`
- per token: very low retry budget

#### Session Check

- `GET /api/v1/auth/session`: `60-120 requests / minute` per session or IP

#### Logout

- `30 requests / minute`

### Rate Limiting Behavior

- return `429 Too Many Requests`
- include `Retry-After` where possible
- log rate-limit hits for abuse monitoring
- consider temporary lockouts with `locked_until` after repeated login failures

## Audit Logging and Abuse Monitoring

Security events should be stored in an append-only audit table and also emitted through structured application logs.

### Events to Log

- signup success
- login success
- login failure
- logout
- logout-all
- session creation
- session rotation
- session revocation
- password reset requested
- password reset completed
- password reset failed
- role changes
- account suspension or reactivation
- CSRF validation failures
- rate-limit hits
- admin access to client data where appropriate

### Recommended Audit Fields

- `event_type`
- `actor_user_id`
- `target_user_id`
- `route`
- `request_id`
- `occurred_at`
- `ip_hash`
- `user_agent_hash`
- `outcome`
- `metadata jsonb`

### Logging Rules

- do not log passwords
- do not log raw session cookies
- do not log raw reset tokens
- redact sensitive headers and cookies
- keep metadata structured and minimal

## Suggested User Table Additions

To support secure auth operations, add these fields to `users` if not already present:

- `email_verified_at timestamptz`
- `password_changed_at timestamptz`
- `last_login_at timestamptz`
- `failed_login_count integer not null default 0`
- `last_failed_login_at timestamptz`
- `locked_until timestamptz`

These fields are optional for day one but strongly recommended.

## Frontend Security Guidance

### Auth State Handling

- treat the cookie-backed session as the source of truth
- keep auth state in memory only
- bootstrap auth with `GET /api/v1/auth/session`
- clear auth state on `401`
- show a loading state while auth status is unknown

Recommended frontend auth state:

- `unknown`
- `authenticated`
- `unauthenticated`

Minimal user data to keep in memory:

- `id`
- `email`
- `role`

### What Not to Store

Do not store these in `localStorage` or `sessionStorage`:

- session tokens
- JWTs
- refresh tokens
- CSRF tokens
- password reset tokens
- privileged role data as a security source of truth
- sensitive personal profile data

### CSRF Handling in the SPA

- fetch CSRF token on bootstrap or from a dedicated endpoint
- store CSRF token in memory only
- send `X-CSRF-Token` on mutating requests
- send all auth requests with `credentials: 'include'`
- if a CSRF failure occurs, refresh token once and retry once only

### Route Protection

- protect client and admin pages in the router for UX
- never rely on router-only security
- unauthenticated users should be redirected to login
- wrong-role users should see a `403` page

### UX Choices That Reduce Leakage

- login error: `Invalid email or password`
- reset request response: `If that account exists, we sent instructions`
- do not reveal whether an email is registered
- avoid field-level hints that disclose account state

## Fastify Implementation Guidance

Recommended packages:

- `@fastify/cookie`
- `@fastify/rate-limit`
- `@fastify/helmet`
- `argon2`
- `pino`

Implementation notes:

- attach authenticated user/session data to `request.user`
- validate all auth payloads with schemas
- use Prisma transactions for password reset and session revocation flows
- apply CSRF checks to all mutating cookie-authenticated routes
- use `Cache-Control: no-store` for auth/session endpoints

## Recommended Defaults for This MVP

- cookie-based opaque server sessions
- `argon2id` password hashing
- `client` open signup only
- `admin` manual creation only
- short-lived, hashed password reset tokens
- session rotation on login and password reset
- `SameSite=Lax` + CSRF token + `Origin` validation
- per-IP and per-account rate limiting
- append-only auth and security audit logs

## Final Recommendation

For this app, the most secure practical MVP is:

- Fastify backend with PostgreSQL-backed opaque sessions
- secure `httpOnly` cookies
- server-enforced role checks for `client` and `admin`
- strict CSRF protection for all state-changing routes
- strong rate limiting around login and reset flows
- single-use hashed password reset tokens
- frontend auth state derived from `/api/v1/auth/session`, not browser storage

This gives you a secure baseline without the complexity of JWT rotation, custom token lifecycles, or overbuilt IAM layers.
