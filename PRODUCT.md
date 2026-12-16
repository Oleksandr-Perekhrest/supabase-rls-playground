# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, weighted equally:

- **Developers and tech leads** arriving from GitHub or a link. They know roughly what Postgres and
  Row Level Security are and want to see, within a minute or two, RLS rejecting or filtering real
  requests, then jump into the policies and code.
- **Recruiters and hiring managers** (non-technical or semi-technical). They need to understand in
  the first screen what the app is and come away with the impression of a carefully built, real
  product.

The first screen must be legible to the second group; the depth (RLS panel, policy names, error
codes) sits one step further for the first.

Secondary: people who sign up for real and use the board for their own team.

## Product Purpose

A small team Kanban board that demonstrates Supabase, above all Row Level Security, in one deployed
app. All authorization lives in Postgres policies; the React frontend uses only the anon key and
holds no security logic. It is a public portfolio piece and a hands-on learning project for its
author.

Success: a visitor logs in as a demo user in one click, lands on a live board, sees other "people"
working on it, tries a forbidden action, and understands what RLS did and why, without reading docs.

## Positioning

Most RLS explanations are docs and diagrams. This one is a working multi-tenant product where you can
switch identity (owner, member, viewer, outsider, logged-out visitor) and watch the same database say
yes, say no with an error, or silently return nothing, with the deciding policy named next to it.
Ghost users act on the shared board as normal authenticated users, so their actions pass through RLS
too, including denied attempts.

## Operating Context

- Visitors open the live demo (`*.cloudfront.net` URL) from the README, a CV or a message, usually on
  desktop, sometimes on a phone.
- Demo sessions are per browser tab; a common move is two tabs side by side (for example Alice and
  Eve) to compare what each sees in real time.
- The shared demo world is reset daily at 03:01 UTC; ghosts act on a schedule.
- Developers move between the app, the README's generated RLS table, and the SQL migrations.

## Capabilities and Constraints

- Auth: email + password, GitHub OAuth, one-click demo users (Alice owner, Bob member, Victor viewer,
  Eve outsider) through the `demo-login` Edge Function.
- Teams, boards (private or public), columns, cards with assignee, description, attachments and
  comments; drag-and-drop between columns; activity feed; invites by link.
- RLS panel: current role, a capability table, a "Try forbidden actions" mode that shows every button
  and sends the real request, and a "Last attempt" result (rejected with 42501, or filtered to zero
  rows) with the likely policy from a map generated from `pg_policy`.
- Public boards readable by logged-out visitors.
- Realtime (Postgres Changes) for cards, columns, comments and activity; Realtime applies RLS.
- Ghost users Dan (member) and Olena (viewer) act on the demo board on a schedule.
- Stack (existing): React 19 + Vite + TypeScript, Tailwind CSS v4, TanStack Query, React Router,
  dnd-kit. Hosted on S3 + CloudFront; Supabase free plan.
- Everything must stay on free tiers. No custom domain, no email delivery.
- All UI text is English.
- Frontend role-based hiding is a convenience only; the database decides.

## Brand Commitments

None binding. The name "Team Kanban" and the current look can change. Supabase is credited as the
technology, without adopting Supabase's own branding.

## Evidence on Hand

- Seeded demo content: "Acme Demo Team" with boards "Product Launch" and "Public Roadmap", "Eve's
  Side Project", realistic card titles, comments and activity.
- The README's generated RLS rules table (from `pg_policy` comments) and pgTAP tests per role.
- No testimonials, metrics, or user counts exist; do not invent them.

## Product Principles

1. The database decides; the UI explains. Every denial shown is a real response from Postgres.
2. One click to the interesting part: demo users land on a live board, not on menus.
3. Make invisible things visible: other people's work, denied requests, and the policy behind them.
4. Feel like a real product, not a tutorial; the explanation layer sits beside the work, not over it.
5. Honest about trade-offs: limitations are documented, not hidden.

## Accessibility & Inclusion

WCAG 2.2 AA: contrast, full keyboard operation (including drag-and-drop alternatives already
provided by moving cards via the card dialog), visible focus, reduced-motion support.
