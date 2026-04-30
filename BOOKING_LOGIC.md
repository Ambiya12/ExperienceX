# Booking Logic Design

## Purpose

This document defines the booking logic for the professional-practice app, with a focus on preventing double booking and keeping availability authoritative on the server.

This design must satisfy these implementation rules:

- use DB transactions when creating bookings
- enforce unique constraints on reserved slots
- never trust client-side availability alone
- recompute availability on the server

## Core Principles

- Availability shown in the UI is advisory, not authoritative
- PostgreSQL is the final source of truth for reservation conflicts
- The server recomputes slot validity during booking creation
- Booking writes must happen inside a DB transaction
- Active bookings must be protected by DB-level overlap constraints
- Weekly schedule templates and one-off exceptions both affect slot generation
- Cancellation and reschedule rules are enforced on the server

## Scheduling Model

### Weekly Schedule Templates

Recurring weekly availability should be stored as templates in practitioner-local time.

Recommended table: `availability_templates`

Columns:

- `id`
- `practitioner_id`
- `day_of_week` as `0-6`
- `start_local time`
- `end_local time`
- `timezone`
- `effective_from date`
- `effective_to date nullable`
- `slot_interval_minutes`
- `is_bookable`

Purpose:

- represent normal working hours
- support future-dated schedule changes
- keep recurring schedules stable across DST changes

### Exceptions

One-off overrides should be stored separately.

Recommended table: `availability_exceptions`

Columns:

- `id`
- `practitioner_id`
- `starts_at timestamptz`
- `ends_at timestamptz`
- `kind` enum: `block | extra_availability`
- `reason`

Use cases:

- vacation or sick leave
- lunch or blocked admin time
- holiday closures
- extra clinic hours
- manually opened special slots

### Precedence Rules

Availability should be evaluated in this order:

1. weekly templates define the baseline windows
2. `block` exceptions remove time from those windows
3. `extra_availability` exceptions add additional windows
4. active bookings subtract remaining free time

## Bookable Slot Generation

Slots must be computed on the server for a specific date range.

### Server-Side Slot Generation Flow

1. Load practitioner schedule templates for the requested range.
2. Materialize those templates into concrete UTC windows.
3. Load overlapping availability exceptions.
4. Apply block and extra-availability exceptions.
5. Load overlapping active bookings.
6. Subtract those bookings from the candidate windows.
7. Slice the remaining windows into bookable slots based on service duration and slot interval.
8. Return only valid future slots.

### Important Rule

The client may send a chosen `startsAt` and `endsAt`, but the server must recompute whether that slot is still valid at booking time.

Never create a booking because the client previously saw a slot as free.

## Booking Lifecycle

Recommended booking states:

- `pending`
- `confirmed`
- `cancelled`
- `completed`
- `no_show`
- `rescheduled`

### Blocking Rules

These statuses should block availability:

- `pending`
- `confirmed`

These statuses should not block future availability:

- `cancelled`
- `completed`
- `no_show`
- `rescheduled`

### MVP Recommendation

For the current MVP, bookings can be created directly as `confirmed` if no payment or manual approval step exists.

If Zoom creation or email sending fails after confirmation, the booking should remain valid and those side effects should be retried asynchronously.

## Booking Creation Workflow

### High-Level Flow

1. Client submits `practitionerId`, requested slot, timezone, and optional reason.
2. Server validates the payload.
3. Server starts a DB transaction.
4. Server reloads practitioner schedule rules and exceptions from the database.
5. Server recomputes availability for the requested slot.
6. Server attempts to insert the booking.
7. PostgreSQL rejects overlap if another active booking already occupies that time.
8. Server writes booking event and audit rows in the same transaction.
9. Server commits the transaction.
10. After commit, asynchronous side effects may run: video session provisioning, email notifications, reminders.

### Critical Rule

The overlap check must not be only an application-level `.some()` or `SELECT` check. It must also be enforced by the database.

## Transactional Protection

### Required Transaction Boundary

Booking creation must happen inside one DB transaction covering:

1. idempotency validation
2. availability recomputation
3. booking insert
4. booking event insert
5. audit log insert
6. optional outbox insert for side effects

### Why

Without a transaction, two concurrent requests can both observe the same slot as free and create overlapping bookings.

### Required Behavior on Conflict

If the insert violates the overlap constraint:

- roll back the transaction
- return `409 Conflict`
- return a domain error such as `BOOKING_SLOT_UNAVAILABLE`

## Database Constraints for Double-Booking Prevention

### Best Protection: Exclusion Constraint

Use a PostgreSQL exclusion constraint on active bookings.

Recommended shape:

```sql
create extension if not exists btree_gist;

alter table bookings
add column slot_range tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored;

alter table bookings
add constraint bookings_no_overlap
exclude using gist (
  practitioner_id with =,
  slot_range with &&
)
where (status in ('pending', 'confirmed'));
```

Why this is preferred:

- blocks any overlapping active booking, not just exact duplicate slots
- supports variable-length appointments safely
- allows adjacent bookings because the range uses `[)`

### Additional Exact-Slot Uniqueness

If appointments are always on fixed slot boundaries, add a partial unique index as an extra fast-path:

```sql
create unique index bookings_unique_exact_slot
on bookings (practitioner_id, starts_at, ends_at)
where status in ('pending', 'confirmed');
```

This is useful, but it is not enough on its own when slot durations vary.

## Cancellation Rules

Cancellation logic must be enforced on the server.

### Recommended Policy Model

Store cancellation policy at the practitioner or service level, for example:

- `min_cancellation_notice_minutes`
- `min_reschedule_notice_minutes`
- `allow_client_cancellation`

### Cancellation Flow

1. Begin transaction.
2. Lock the booking row with `SELECT ... FOR UPDATE`.
3. Verify that the booking is still cancellable.
4. Verify actor permissions.
5. Update booking status to `cancelled`.
6. Set `cancelled_at` and `cancellation_reason`.
7. Insert booking event and audit log rows.
8. Commit.

Once committed, the slot becomes available again automatically because cancelled bookings no longer block availability.

## Reschedule Rules

Rescheduling must not simply overwrite the old booking time without protection.

### Recommended Approach

Treat reschedule as a transactional create-new-and-close-old operation.

Flow:

1. Begin transaction.
2. Lock the existing booking row.
3. Recompute availability for the requested new slot.
4. Insert the new booking.
5. Let PostgreSQL reject overlap if the new slot is no longer available.
6. Mark the old booking as `rescheduled`.
7. Link old and new booking records if desired.
8. Insert booking event and audit rows.
9. Commit.

If the new booking insert fails, the old booking must remain unchanged.

## Booking Confirmation and Side Effects

### Booking Confirmation

For MVP, booking confirmation can happen inside the booking transaction if there is no payment or manual review step.

Recommended row updates on successful creation:

- `status = 'confirmed'`
- `confirmed_at = now()`

### Side Effects

Do not make external API calls the critical determinant of whether a slot is reserved.

Recommended pattern:

- booking transaction creates the booking and an outbox/event row
- background worker or post-commit process creates Zoom session and sends email
- failures in external systems do not silently release the slot

## Idempotency

Booking creation should support retries safely.

### Why

Clients may retry on network failure or timeout, and the server must not create duplicate bookings for the same intent.

### Recommended Approach

Use an idempotency key on booking mutations.

Recommended table: `idempotency_keys`

Columns:

- `id`
- `scope` such as `bookings.create`
- `actor_user_id`
- `idempotency_key`
- `request_hash`
- `response_body jsonb`
- `created_at`

Behavior:

- if the same actor sends the same key and same request payload, return the saved response
- if the same key is reused with a different payload, return `409`

## Audit and Booking Events

Booking changes should be tracked in immutable event rows, not only by mutable booking columns.

### Recommended Event Table

`booking_events`

Columns:

- `id`
- `booking_id`
- `event_type` enum: `created | confirmed | cancelled | rescheduled`
- `actor_user_id`
- `payload jsonb`
- `created_at`

### Additional Audit Logs

Use `audit_logs` for broader operational visibility:

- booking created
- booking cancelled
- booking rescheduled
- admin override
- availability template changed
- availability exception changed

## Recommended Server Pseudocode

### Create Booking

```ts
await db.transaction(async (tx) => {
  await validateIdempotency(tx, actorUserId, idempotencyKey, requestHash)

  const practitioner = await tx.practitioners.findUniqueOrThrow(...)
  const service = await tx.sessionTypes.findUniqueOrThrow(...)

  const availability = await recomputeAvailability(tx, {
    practitionerId,
    startsAt,
    endsAt,
    serviceDurationMins,
  })

  if (!availability.containsRequestedSlot) {
    throw new SlotUnavailableError()
  }

  const booking = await tx.bookings.create({
    data: {
      practitionerId,
      clientId,
      startsAt,
      endsAt,
      status: 'confirmed',
    },
  })

  await tx.bookingEvents.create({
    data: {
      bookingId: booking.id,
      eventType: 'confirmed',
      actorUserId,
    },
  })

  await tx.auditLogs.create({
    data: {
      actorUserId,
      action: 'bookings.created',
      entityType: 'booking',
      entityId: booking.id,
    },
  })

  await tx.outbox.create({
    data: {
      topic: 'booking.confirmed',
      payload: { bookingId: booking.id },
    },
  })
})
```

### Cancel Booking

```ts
await db.transaction(async (tx) => {
  const booking = await tx.$queryRaw`select * from bookings where id = ${bookingId} for update`

  validateCanCancel(booking, actor)

  await tx.bookings.update({
    where: { id: bookingId },
    data: {
      status: 'cancelled',
      cancelledAt: new Date(),
      cancellationReason,
    },
  })

  await tx.bookingEvents.create(...)
  await tx.auditLogs.create(...)
})
```

## Integration With Current Scaffold

The current Fastify scaffold already does two useful things:

- computes slots on the server
- rechecks overlap before writing

But it is still not sufficient for production because it currently uses:

- in-memory data structures
- application-only overlap checks
- no real transaction boundary
- no DB constraints

When replacing the in-memory store with PostgreSQL and Prisma, the booking logic should be upgraded to:

1. compute availability from DB-backed templates and exceptions
2. wrap booking creation in a DB transaction
3. rely on PostgreSQL overlap protection for final conflict enforcement
4. add idempotency handling for create/reschedule calls
5. persist booking events and audit rows transactionally

## Final Recommendation

The safest MVP design is:

- weekly schedule templates in local time
- one-off exceptions in UTC
- server-side slot generation for all availability reads
- server-side recomputation during booking writes
- DB transaction around every booking create/cancel/reschedule
- PostgreSQL exclusion constraint to block overlapping active bookings
- immutable booking events plus audit logs

That combination is what actually prevents double booking under concurrency, retries, and stale client availability.
