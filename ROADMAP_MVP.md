# MVP Roadmap: Secure Professional-Practice Web App

## Product Goal

Build a secure MVP for a professional-practice web app where:

- Clients can sign up and sign in
- Clients can view near-real-time availability
- Clients can book video consultations
- Admins can manage working hours, blocked time, and appointments

This roadmap assumes a greenfield implementation.

## Confirmed Technical Direction

- Frontend: React + Vite + TypeScript
- Backend: Fastify + TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Auth: secure session cookies
- Availability updates: polling first
- Video provider: Zoom
- Security target: strong production baseline
- Client access model: open signup

## MVP Scope

### In Scope

- Client email/password signup
- Client sign in and sign out
- Password reset flow
- Client dashboard for upcoming appointments
- Availability calendar with bookable slots
- Booking flow for video consultations
- Zoom meeting creation per appointment
- Admin schedule management
- Admin appointment management
- Email confirmations and password reset emails
- Audit logging for key actions

### Out of Scope

- Payments and invoicing
- Multi-practitioner matching
- Intake forms and file uploads
- SMS notifications
- Waitlists
- Mobile app
- Advanced analytics and reporting

## Recommended Architecture

Use a small monorepo:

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

- React + Vite + TypeScript
- React Router for routing
- TanStack Query for server state
- React Hook Form + Zod for forms and validation
- Tailwind CSS for UI styling

### Backend

- Fastify + TypeScript
- Prisma for database access and migrations
- Cookie-based session auth
- Zod or Fastify schema validation on all routes

## Core Roles

- `client`
- `admin`

For MVP, assume one practitioner schedule managed by admins. The schema should avoid blocking future multi-practitioner support, but the product flow should stay simple.

## Core User Flows

### Client

1. Sign up with email and password
2. Sign in securely
3. View available consultation slots
4. Book a slot
5. Receive confirmation and Zoom meeting details
6. View upcoming appointments
7. Cancel appointment if policy allows

### Admin

1. Sign in to admin area
2. Create and edit recurring availability
3. Add blocked or exception times
4. View all appointments
5. Cancel or reschedule appointments
6. Review audit trail for key changes

## Scheduling Model

### Principles

- Store all timestamps in UTC
- Track user-facing timezone separately
- Generate bookable slots from availability rules minus exceptions and existing appointments
- Re-check slot availability during booking inside a transaction
- Do not rely on the frontend to prevent double-booking

### MVP Booking Rules

- Start with fixed consultation durations
- Recommended initial durations: 30 minutes and 60 minutes
- Poll for updated availability every 15 to 30 seconds
- Revalidate the slot on submit before creating the appointment

## Minimal Database Model

### `users`

- `id`
- `email` unique
- `password_hash`
- `role` enum: `client | admin`
- `created_at`
- `updated_at`

### `sessions`

- `id`
- `user_id`
- `expires_at`
- `created_at`

### `availability_rules`

- `id`
- `admin_user_id`
- `weekday`
- `start_time`
- `end_time`
- `timezone`
- `is_active`
- `created_at`

### `availability_exceptions`

- `id`
- `admin_user_id`
- `start_at`
- `end_at`
- `type` enum: `block | open`
- `reason`
- `created_at`

### `appointments`

- `id`
- `client_user_id`
- `admin_user_id`
- `start_at`
- `end_at`
- `status` enum: `booked | cancelled | completed`
- `reason`
- `zoom_meeting_id`
- `join_url_client`
- `join_url_admin`
- `created_at`
- `updated_at`

### `audit_logs`

- `id`
- `actor_user_id`
- `action`
- `entity_type`
- `entity_id`
- `metadata`
- `created_at`

## API Surface

### Auth

- `POST /auth/signup`
- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/password/forgot`
- `POST /auth/password/reset`
- `GET /auth/me`

### Availability

- `GET /availability/slots?from=&to=&timezone=`

### Appointments

- `POST /appointments`
- `GET /appointments/me`
- `GET /appointments/:id`
- `POST /appointments/:id/cancel`

### Admin

- `GET /admin/availability`
- `POST /admin/availability`
- `PATCH /admin/availability/:id`
- `DELETE /admin/availability/:id`
- `GET /admin/appointments`
- `PATCH /admin/appointments/:id`

## Security Baseline

### Authentication and Session Security

- Use `httpOnly`, `secure`, `sameSite` cookies
- Hash passwords with `argon2id`
- Enforce strong password rules
- Add rate limiting on login and reset endpoints
- Support password reset with expiring, single-use tokens

### API Security

- Validate all request payloads and params
- Enforce RBAC on every protected route
- Restrict CORS to the frontend origin
- Use security headers such as `helmet`
- Add CSRF protection for cookie-based auth

### Data Protection

- Store minimal personal data
- Avoid logging secrets, tokens, or sensitive notes
- Keep database and app secrets out of the repository
- Use managed secrets in each environment

### Booking Integrity

- Prevent double-booking with transactional booking logic
- Re-check appointment availability server-side before insert
- Log booking, cancellation, and admin schedule changes

## Zoom Integration Approach

- Create one Zoom meeting per appointment
- Store Zoom meeting ID and role-specific join URLs
- Send meeting details in confirmation emails and appointment views
- Handle cancellation and reschedule updates cleanly

Avoid building custom video infrastructure for MVP.

## Frontend Areas

### Public / Client

- Signup page
- Login page
- Password reset pages
- Availability calendar / slot picker
- Booking confirmation flow
- Upcoming appointments dashboard

### Admin

- Admin login
- Schedule management page
- Availability exception management
- Appointment list and detail view

## Backend Modules

- `auth`
- `users`
- `availability`
- `appointments`
- `admin`
- `zoom`
- `notifications`
- `audit`

## Delivery Phases

### Phase 1: Project Foundation

- Initialize monorepo structure
- Scaffold `apps/frontend` with React, Vite, and TypeScript
- Scaffold `apps/backend` with Fastify and TypeScript
- Add shared TypeScript config, linting, formatting, and environment validation
- Set up PostgreSQL and Prisma
- Add CI for lint, typecheck, test, and build

### Phase 2: Auth and Access Control

- Implement client signup and login
- Seed or create admin accounts securely
- Add session management with secure cookies
- Implement logout and password reset
- Add route guards and RBAC checks

### Phase 3: Scheduling Core

- Build availability rules and exceptions in the database
- Implement slot generation service
- Exclude blocked times and booked appointments
- Add admin CRUD for schedule management

### Phase 4: Client Booking Experience

- Build client availability browsing UI
- Add polling for slot refresh
- Implement booking flow with conflict-safe transaction logic
- Show confirmation state and upcoming appointments

### Phase 5: Zoom and Notifications

- Integrate Zoom meeting creation
- Store meeting metadata on appointments
- Add confirmation and reset emails
- Include meeting links where appropriate

### Phase 6: Admin Appointment Operations

- Build admin appointment list and detail views
- Add cancel and reschedule support
- Add basic audit log visibility if needed

### Phase 7: Hardening and Launch Readiness

- Add rate limiting and CSRF protection
- Add structured error handling and logging
- Add audit logs for auth and schedule changes
- Run end-to-end QA on booking and admin flows
- Deploy dev, staging, and production environments

## Testing Strategy

### Unit Tests

- Slot generation
- Timezone conversion helpers
- Booking conflict checks
- Auth utility functions

### Integration Tests

- Signup and login
- Session-protected routes
- Admin schedule CRUD
- Appointment booking with conflict prevention
- Appointment cancellation

### End-to-End Tests

- Client signs up and books a consultation
- Client views appointment details
- Admin creates availability
- Admin updates or cancels an appointment

## Deployment Plan

### Suggested Hosting

- Web: Vercel
- API: Render, Fly.io, or Railway
- Database: managed PostgreSQL

### Environment Setup

- `development`
- `staging`
- `production`

### Deployment Requirements

- Managed secrets per environment
- Automated database migrations
- Error monitoring with Sentry
- Backup and restore process for database

## Open Decisions

These should be finalized before implementation begins:

1. Fixed duration options: 30 minutes only, or 30 and 60 minutes?
2. How should admin accounts be created: manual seed, invite-only, or internal setup flow?
3. Which email provider should be used: Resend, Postmark, or SendGrid?
4. Should clients be allowed to reschedule in MVP, or only cancel?
5. Is the product strictly single-practitioner for MVP, or should the schema explicitly include a future `practitioner` entity now?

## Recommended First Build Order

1. Monorepo setup and project scaffolding
2. Database schema and Prisma setup
3. Auth flows and session handling
4. Admin schedule CRUD
5. Slot generation and availability API
6. Client booking flow
7. Zoom integration
8. Email notifications
9. Hardening, testing, and deployment

## Definition of MVP Done

The MVP is ready when:

- A new client can sign up and sign in
- A client can view available consultation slots
- A client can successfully book a Zoom consultation
- The system prevents double-booking reliably
- An admin can manage availability and appointments
- Critical flows are covered by tests
- The app is deployed with baseline production security controls
