# Architecture: Secure Professional-Practice Web App

## Purpose

This document defines the recommended application architecture for the MVP professional-practice platform.

The app must support:

- Client signup and authentication
- Near-real-time availability browsing
- Booking video consultations
- Admin schedule management
- Zoom-backed video sessions
- Auditability and production-grade baseline security

## Recommendation

Use `Fastify` over `Express`.

### Why Fastify

- Better TypeScript support in a greenfield backend
- Strong plugin architecture for clean module boundaries
- Built-in schema-driven request validation and response serialization
- Cleaner route typing than a typical Express stack
- Better default performance and lower middleware drift over time

### Why Not Express

Express is still viable, but it usually requires more manual structure and more middleware choices to arrive at the same level of consistency. For this app, the main concern is correctness, typed validation, and maintainable service boundaries, not ecosystem breadth.

### Final Choice

- Backend framework: `Fastify`
- ORM: `Prisma`
- Database: `PostgreSQL`
- Auth style: secure server sessions with cookies

## System Architecture

Use a small monorepo with a single frontend app and a single API service.

```text
/
  apps/
    frontend/
    backend/
  packages/
    shared/
  docs/
```

### Frontend

`apps/frontend`

- React + Vite + TypeScript
- React Router for route structure
- TanStack Query for API state
- React Hook Form + Zod for forms
- Tailwind CSS for UI

The frontend should be one app with role-based routing rather than separate client and admin deployments.

### Backend

`apps/backend`

The backend should expose a versioned JSON API under `/api/v1` and be split into modules with clear ownership.

Recommended modules:

- `auth`
- `users`
- `practitioners`
- `availability`
- `bookings`
- `video-sessions`
- `admin`
- `audit`
- `notifications`

### Shared Package

`packages/shared`

Use this package only for stable shared types, constants, and validation helpers. Keep business logic in the API, not in shared code.

## Architectural Principles

- PostgreSQL is the source of truth
- All write operations are validated server-side
- Booking correctness depends on database constraints and transactions
- All persisted timestamps use `timestamptz`
- Recurring schedule rules are stored in practitioner-local time
- Role checks happen in both route guards and service logic
- Audit events are append-only
- Availability shown in the UI is advisory until the booking transaction succeeds

## Domain Model

### Roles

Recommended role enum:

- `client`
- `admin`
- `practitioner`

Even if MVP operations are admin-managed, keep `practitioners` as a first-class entity now. This avoids schema churn when adding more than one provider.

### Key Concepts

- `user`: authenticated account
- `client`: booker / appointment owner
- `practitioner`: provider whose schedule is being booked
- `availability_rule`: recurring weekly working hours
- `availability_exception`: one-off block or extra availability
- `booking`: confirmed or in-progress appointment
- `video_session`: Zoom meeting metadata for a booking
- `audit_log`: immutable business and security event record

## Runtime Flow

### Availability Read Flow

1. Client requests available slots for a practitioner and date range.
2. API loads recurring availability rules.
3. API applies exceptions.
4. API subtracts overlapping active bookings.
5. API returns computed slots in UTC plus display-friendly metadata.
6. Frontend polls every 15 to 30 seconds.

### Booking Write Flow

1. Client submits selected practitioner, session type, and slot.
2. API authenticates user and validates payload.
3. API opens a database transaction.
4. API re-checks practitioner availability for that time window.
5. API checks for overlapping active bookings.
6. API inserts the booking.
7. API inserts an audit event.
8. API creates or queues Zoom session creation.
9. API commits transaction.
10. API returns booking details.

If Zoom provisioning fails after booking creation, the booking should remain valid and the video session state should be marked for retry rather than rolling back the appointment unnecessarily.

## API Design

Use a resource-oriented JSON API under `/api/v1`.

### API Conventions

- Use nouns for resources
- Use `camelCase` in JSON
- Use server-generated `uuid` identifiers
- Return timestamps in ISO 8601 UTC format
- Use a consistent `data` envelope for successful responses
- Use a consistent `error` envelope for failures
- Require `Idempotency-Key` on booking mutations

### Success Response Shape

```json
{
  "data": {
    "id": "2d8d9c4d-4f3c-4b31-a72a-0f7b5397a111",
    "type": "booking",
    "attributes": {
      "status": "confirmed",
      "startsAt": "2026-05-02T10:00:00Z",
      "endsAt": "2026-05-02T10:30:00Z"
    }
  }
}
```

### Error Response Shape

```json
{
  "error": {
    "code": "BOOKING_SLOT_UNAVAILABLE",
    "message": "The selected slot is no longer available.",
    "details": {
      "startsAt": "2026-05-02T10:00:00Z"
    },
    "requestId": "req_123"
  }
}
```

### Recommended Route Groups

#### Auth

- `POST /api/v1/auth/signup`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`

#### Users

- `GET /api/v1/users/me`
- `PATCH /api/v1/users/me`

#### Practitioners

- `GET /api/v1/practitioners`
- `GET /api/v1/practitioners/:practitionerId`
- `GET /api/v1/practitioners/:practitionerId/booking-slots?from=&to=&sessionTypeId=`

#### Bookings

- `GET /api/v1/bookings/me`
- `POST /api/v1/bookings`
- `GET /api/v1/bookings/:bookingId`
- `POST /api/v1/bookings/:bookingId/cancel`
- `POST /api/v1/bookings/:bookingId/reschedule`

#### Video Sessions

- `GET /api/v1/video-sessions/:videoSessionId`

#### Admin Availability

- `GET /api/v1/admin/availability-rules?practitionerId=`
- `POST /api/v1/admin/availability-rules`
- `PATCH /api/v1/admin/availability-rules/:ruleId`
- `DELETE /api/v1/admin/availability-rules/:ruleId`
- `GET /api/v1/admin/availability-exceptions?practitionerId=&from=&to=`
- `POST /api/v1/admin/availability-exceptions`
- `PATCH /api/v1/admin/availability-exceptions/:exceptionId`
- `DELETE /api/v1/admin/availability-exceptions/:exceptionId`

#### Admin Bookings

- `GET /api/v1/admin/bookings?practitionerId=&status=&from=&to=`
- `GET /api/v1/admin/bookings/:bookingId`
- `PATCH /api/v1/admin/bookings/:bookingId`

#### Audit Logs

- `GET /api/v1/admin/audit-logs?entityType=&entityId=&actorUserId=&from=&to=`

### Request Conventions

Use these headers where appropriate:

- `Content-Type: application/json`
- `Idempotency-Key: <uuid>` for create/cancel/reschedule booking requests
- `X-Request-Id` for traceability

### Error Codes

Recommended application error codes:

- `UNAUTHORIZED`
- `FORBIDDEN`
- `VALIDATION_ERROR`
- `NOT_FOUND`
- `CONFLICT`
- `BOOKING_SLOT_UNAVAILABLE`
- `BOOKING_ALREADY_CANCELLED`
- `RATE_LIMITED`
- `INTERNAL_ERROR`

### Booking Concurrency Strategy

For `POST /api/v1/bookings`:

- Require an `Idempotency-Key`
- Open a transaction
- Recompute slot validity inside the transaction
- Insert the booking only if no active overlapping booking exists
- Return `409` when the slot is no longer available

This endpoint must not trust prior availability reads from the client.

## PostgreSQL Schema Proposal

This schema is designed for an MVP that can grow into multi-practitioner scheduling without rewrites.

### Enums

```sql
user_role: client, admin, practitioner
user_status: invited, active, suspended, deleted
booking_status: pending, confirmed, cancelled, completed, no_show
availability_exception_type: unavailable, extra_availability
video_provider: zoom
video_session_status: pending, ready, failed, ended
audit_action: create, update, delete, login, logout, cancel, reschedule, book
```

### `users`

Authenticated accounts.

Columns:

- `id uuid primary key`
- `email citext not null unique`
- `password_hash text not null`
- `role user_role not null`
- `status user_status not null default 'active'`
- `first_name text`
- `last_name text`
- `phone text`
- `timezone text not null`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Indexes:

- unique index on `email`

### `clients`

Client profile row, linked one-to-one with a user account.

Columns:

- `id uuid primary key`
- `user_id uuid not null unique references users(id)`
- `created_at timestamptz not null default now()`

### `practitioners`

Provider profile and scheduling configuration.

Columns:

- `id uuid primary key`
- `user_id uuid not null unique references users(id)`
- `display_name text not null`
- `license_number text`
- `booking_buffer_before_mins integer not null default 0`
- `booking_buffer_after_mins integer not null default 0`
- `is_accepting_bookings boolean not null default true`
- `created_at timestamptz not null default now()`

Indexes:

- unique index on `user_id`

### `session_types`

Bookable consultation types for a practitioner.

Columns:

- `id uuid primary key`
- `practitioner_id uuid not null references practitioners(id)`
- `name text not null`
- `duration_mins integer not null check (duration_mins > 0)`
- `is_active boolean not null default true`
- `created_at timestamptz not null default now()`

Indexes:

- index on `(practitioner_id, is_active)`

### `availability_rules`

Recurring weekly schedule expressed in local practitioner time.

Columns:

- `id uuid primary key`
- `practitioner_id uuid not null references practitioners(id)`
- `timezone text not null`
- `day_of_week smallint not null check (day_of_week between 0 and 6)`
- `start_local time not null`
- `end_local time not null`
- `effective_from date not null`
- `effective_to date`
- `slot_granularity_mins integer not null default 15 check (slot_granularity_mins > 0)`
- `is_active boolean not null default true`
- `created_at timestamptz not null default now()`

Constraints:

- `start_local < end_local`

Indexes:

- index on `(practitioner_id, day_of_week, effective_from, effective_to)`

### `availability_exceptions`

Concrete UTC overrides such as vacations, blocked time, or extra openings.

Columns:

- `id uuid primary key`
- `practitioner_id uuid not null references practitioners(id)`
- `exception_type availability_exception_type not null`
- `starts_at timestamptz not null`
- `ends_at timestamptz not null`
- `reason text`
- `created_at timestamptz not null default now()`

Constraints:

- `starts_at < ends_at`

Indexes:

- index on `(practitioner_id, starts_at, ends_at)`

### `bookings`

The core appointment record.

Columns:

- `id uuid primary key`
- `practitioner_id uuid not null references practitioners(id)`
- `client_id uuid not null references clients(id)`
- `session_type_id uuid references session_types(id)`
- `status booking_status not null`
- `starts_at timestamptz not null`
- `ends_at timestamptz not null`
- `timezone text not null`
- `reason text`
- `booked_by_user_id uuid references users(id)`
- `cancelled_at timestamptz`
- `cancellation_reason text`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Constraints:

- `starts_at < ends_at`

Indexes:

- index on `(practitioner_id, starts_at)`
- index on `(client_id, starts_at)`
- partial index on `(practitioner_id, starts_at)` where `status in ('pending', 'confirmed')`

### `video_sessions`

Video metadata for each booking.

Columns:

- `id uuid primary key`
- `booking_id uuid not null unique references bookings(id)`
- `provider video_provider not null default 'zoom'`
- `provider_room_id text not null unique`
- `host_join_url text not null`
- `participant_join_url text not null`
- `status video_session_status not null default 'pending'`
- `started_at timestamptz`
- `ended_at timestamptz`
- `created_at timestamptz not null default now()`

Indexes:

- unique index on `booking_id`
- unique index on `provider_room_id`

### `audit_logs`

Immutable event records for security and business operations.

Columns:

- `id bigint generated always as identity primary key`
- `actor_user_id uuid references users(id)`
- `entity_type text not null`
- `entity_id uuid`
- `action audit_action not null`
- `occurred_at timestamptz not null default now()`
- `ip inet`
- `user_agent text`
- `request_id text`
- `metadata jsonb not null default '{}'::jsonb`

Indexes:

- index on `(entity_type, entity_id, occurred_at desc)`
- index on `(actor_user_id, occurred_at desc)`

## Double-Booking Prevention

Prevent overlap at the database layer, not only in application code.

Recommended approach:

1. Enable `btree_gist`
2. Add a generated time range column on `bookings`
3. Add an exclusion constraint for active bookings per practitioner

Example strategy:

```sql
create extension if not exists btree_gist;

alter table bookings
add column time_span tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored;

alter table bookings
add constraint no_overlapping_practitioner_bookings
exclude using gist (
  practitioner_id with =,
  time_span with &&
)
where (status in ('pending', 'confirmed'));
```

This allows adjacent appointments while blocking overlapping ones.

## Timezone Strategy

- Store concrete appointment times as `timestamptz`
- Store recurring rules in local time plus IANA timezone
- Store the booking timezone snapshot for later display consistency
- Convert to practitioner-local time when evaluating weekly rules
- Never store recurring weekly rules in UTC because DST will drift them

## Auth and Session Design

Recommended approach:

- Server-managed sessions
- Session cookie flags: `httpOnly`, `secure`, `sameSite=lax`
- Password hashing: `argon2id`
- Password reset tokens: single-use, hashed at rest, short expiry

Session storage options:

- MVP: PostgreSQL-backed sessions
- Later, if scale demands it: Redis-backed session store

## Security Baseline

### Required Controls

- Strict request validation on all routes
- Role-based access checks in route and service layers
- CSRF protection on cookie-authenticated mutation routes
- CORS restricted to the deployed frontend origin
- Rate limiting on auth, password reset, and booking endpoints
- Security headers via Fastify-compatible helmet integration
- Secret management outside the repository
- Sensitive log redaction
- Audit logging for auth events and booking/schedule changes

### Logging Rules

- Log request IDs and operational metadata
- Do not log passwords, reset tokens, or raw Zoom tokens
- Keep audit metadata structured and minimal
- Avoid storing sensitive consultation notes in audit payloads

## Suggested Fastify Module Layout

```text
apps/backend/src/
  app.ts
  server.ts
  plugins/
    auth.ts
    prisma.ts
    session.ts
    security.ts
  modules/
    auth/
      routes.ts
      service.ts
      schemas.ts
    users/
      routes.ts
      service.ts
      schemas.ts
    practitioners/
      routes.ts
      service.ts
      schemas.ts
    availability/
      routes.ts
      service.ts
      schemas.ts
    bookings/
      routes.ts
      service.ts
      schemas.ts
    video-sessions/
      routes.ts
      service.ts
      schemas.ts
    admin/
      routes.ts
      service.ts
      schemas.ts
    audit/
      routes.ts
      service.ts
```

## Operational Recommendations

- Add health and readiness endpoints
- Use background job processing for email sending and Zoom retries when possible
- Treat Zoom provisioning as eventually consistent with retry support
- Monitor booking failures, Zoom failures, and auth abuse patterns
- Back up PostgreSQL and test restore procedures

## Final Recommendation

Build the MVP on:

- `React + Vite + TypeScript`
- `Fastify + TypeScript`
- `Prisma + PostgreSQL`
- secure cookie sessions
- resource-oriented REST API under `/api/v1`
- explicit `practitioners` table even if MVP starts with one provider
- transactional booking flow with PostgreSQL overlap protection

This is the smallest architecture that remains safe, maintainable, and scalable for a scheduling product.
