# Project memory

## Product intent & audience

- **Queueless** is a queue-management web app with three role-based experiences: admin dashboard, staff workspace, and customer-facing booking/queue tracking; sign-in via demo accounts per role.
- Positioning: "Queue Intelligence" — AI-augmented queue operations.
- Core features built: live digital token generation, AI wait-time prediction, real-time queue monitoring, smart notifications, automatic queue prioritization, multi-counter management.
- **AI Intelligence** admin module: no-show risk prediction, 24-hour peak-hour/arrival forecasting, anomaly detection, crowd analytics, and CV-based crowd estimation.
- **Multi-camera monitoring**: camera switcher with three waiting-area angles (CAM-ENT entrance/walkway, CAM-SEA seating area, CAM-COU counter lanes), each with distinct scene layout and its own share of building occupancy; switching re-runs detection immediately.
- **Crowd alert rules**: staff-defined thresholds (name, utilization % 50–100, delivery channel in-app/email/SMS/WhatsApp, cooldown 5–60 min) with a live evaluation loop that warns all staff/admins of the center when occupancy crosses a threshold, suggesting they open another counter.

## Brand personality & voice

- Modern, production-quality SaaS feel; AI features presented with honesty (transparent scoring/methods labeled as such, no fabricated "trained" models).

## Visual design & UX direction

- Vite + React (JSX), Tailwind CSS, lucide-react icons; modules imported via `@/` alias.
- Global theming in `src/index.css` with light/dark mode and custom typography; final brand palette not yet confirmed.
- Routing in App.tsx with per-role layouts (e.g., `StaffLayout`); admin pages use lazy-loaded chart components; notification center is shared across roles.
- AI Intelligence page layout: weekday/arrival analytics on top, then interactive simulated camera panel (canvas feed) with detection overlay (bounding boxes, pixel area, per-frame processing time) and live smoothed-count vs. ground-truth readouts; camera ID badge updates per angle (CAM-ENT/CAM-SEA/CAM-COU). Alert-rules panel sits below the camera.
- Camera controls: frame rate (2–30 fps), detection sensitivity, min blob size, overlay toggle, pause/resume — apply to whichever angle is active; sensitivity trade-offs (blob merging/splitting) demonstrable.

## Decisions, constraints & rationale

- All pages must typecheck (`tsc`) and pass production build; Vite error overlay failures are release blockers.
- Recurring error patterns to guard against: double closing JSX tags, missing page module imports (e.g., `useAuth`), nullable timestamp typing, guard logic in profile pages, awkward JSX expressions.
- Charting library property APIs must match installed package typings.
- No-show predictor is a transparent rule-based risk score (wait far exceeding estimate, queue depth, late-day slot, priority mismatch) — demo history has zero cancellations to train on; documented on-page.
- Forecasting: hourly seasonal profiles + Holt trend smoothing on daily volume; anomaly detection flags hours deviating >2.5σ from seasonal profile over a trailing week.
- CV crowd estimation runs real image processing (luma thresholding → connected-component blob labelling → area filter) on rendered canvas pixels of the simulated feed; detector never reads simulation state — honest pixel-based measurement. Scene occupancy tracks live queue tokens for consistent ground truth; per-angle views are realistic subsets of total occupancy.
- Alert rules stored in DB with RLS-style access: all staff can view; only creator or admin can modify/delete. Double dedup on alerts: per-rule cooldown window + database unique-key dedup, so notifications are idempotent and non-spammy.
- Seam documented for swapping in real camera frames later.
- Demo authentication credentials exist for role testing; store only references, never values.
- Suggested external stack (Python/FastAPI/PostgreSQL/Redis/Scikit-learn/OpenCV) noted by user; current build stays within Vite/React + DB; server-side ML is a future migration.
- Advisor: 26 pre-existing warnings on older queue functions (search paths/role checks reviewed earlier) — no new findings on the alert-rules table.

## Open questions & assumptions

- Exact feature scope per role beyond dashboards/booking still being defined.
- Charting library typing quirks may need re-verification if upgraded.
- Final brand palette unconfirmed.
- Real camera feed integration for crowd estimation still TBD (simulated feed is placeholder).
- Alert evaluation currently runs client-side only while the AI Intelligence page is open; a scheduled server-side background job is the next step for 24/7 coverage.
- Whether no-show model should become a fitted ML model once real labeled history accumulates.