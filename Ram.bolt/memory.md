# Project memory

## Product intent & audience

- **Queueless** is a queue-management web app with three role-based experiences: admin dashboard, staff workspace (hospital-style branch), and customer-facing booking/queue tracking.
- Users sign in via demo accounts per role (admin, staff, customer) to access role-specific dashboards.

## Brand personality & voice

- Modern, production-quality SaaS product feel; "Queue Intelligence" positioning for the agent/admin side.

## Visual design & UX direction

- Vite + React (JSX), Tailwind CSS, lucide-react icons; modules imported via `@/` alias.
- Global theming via `src/index.css` with light/dark mode support and custom typography.
- App structure: routing in App.tsx with per-role layouts (e.g., `StaffLayout`) wrapping role pages; admin dashboard uses dynamic imports (lazy-loaded charts).
- Notification center exists as a shared feature.
- Charts used in admin/dashboard views (charting library property APIs must match installed package typings).

## Decisions, constraints & rationale

- All pages must exist and typecheck; Vite error overlay failures treated as release blockers (fix build + `tsc` before finishing).
- Common error patterns encountered: JSX elements both self-closed and wrapped (double closing tags), missing page module imports, nullable timestamp typing, guard logic in profile pages, missing imports in booking flow.
- Demo authentication credentials exist for role testing; store only references, never values.

## Open questions & assumptions

- Exact feature scope per role (admin vs staff vs customer) beyond dashboards/booking is still being defined.
- Charting library and its typing quirks may need verification if upgraded.
- Theming tokens (specific palette) are in place but final brand palette not confirmed.