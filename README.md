# Queueless

**A smart queue management platform with role-based dashboards, ML wait-time prediction, arrival forecasting, crowd monitoring and an explainable operations agent.**

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20PostgreSQL%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)

---

## Overview

Queueless replaces physical waiting lines with a digital token system for hospitals, banks, government offices, labs, restaurants and service centers. Customers discover the best center, book a token and track their turn live. Staff run counters and call customers in priority order. Admins monitor every center, train a wait-time model, forecast demand, watch crowd levels and receive operational recommendations they can act on with one click.

The platform serves three roles from one codebase:

| Role | Experience |
|---|---|
| **Customer** | Find the best center for a service, book a token, track position and predicted wait, get proactive alerts |
| **Staff** | Call, complete, skip and recall tokens, manage counters, approve priority requests, report delays |
| **Admin** | Network dashboard, ML model training and evaluation, AI Intelligence (forecasting, no-show risk, crowd monitor and alerts), live floor map with what-if simulation, operations agent |

---

## Key Features

| Area | Capabilities |
|---|---|
| **Wait-time prediction (ML)** | Gradient-boosted regression trees built from scratch in TypeScript, trained in the browser on historical queue data, with MAE, RMSE and R² evaluation on a held-out test split |
| **Prediction tracking** | Every prediction is logged and automatically reconciled with the actual outcome by a database trigger, so live accuracy can be measured |
| **Smart center recommendation** | Ranks centers by predicted wait (50%), distance via the Haversine formula (30%) and open-counter capacity (20%), with plain-language reasons |
| **Priority queueing** | Five priority classes (emergency, disability, elderly, appointment, regular) served in strict priority order, then first come first served |
| **Arrival forecasting** | 24-hour hourly arrival forecast combining a seasonal hour-of-day profile with Holt double exponential smoothing, plotted with prediction bands from residual error |
| **Arrival anomaly detection** | Flags hourly spikes and drops that deviate beyond 2.5 standard deviations from the seasonal profile |
| **No-show risk scoring** | Explainable per-token risk score (low / medium / high) built from queue-behaviour factors, with every factor and its weight shown |
| **Crowd monitor** | Three simulated camera angles (entrance, seating, counters) with a from-scratch image-processing pipeline: luma threshold, connected-component labelling and centroid tracking, with live sensitivity, minimum blob size and frame-rate controls |
| **Crowd alert rules** | Staff-defined occupancy thresholds with channel choice and cooldown windows, using idempotent notifications so repeat evaluations never double-send |
| **Operations agent** | Rule-based decision support that detects overloaded queues, stuck service sessions, idle counters, peak periods and emergency backlogs, showing evidence and a one-click action |
| **Live floor map** | Counter lanes with staff, current token and load state, plus a what-if simulation that opens a counter and shows the predicted change in average wait |
| **Proactive notifications** | "Turn approaching", "time to leave" (predicted call time minus travel buffer) and unexpected-delay alerts, with quiet hours and per-channel preferences |
| **Idempotent alerts** | A unique key per token, event and minute prevents duplicate notifications when a cycle re-runs |
| **Maps and location** | Interactive Leaflet map of centers with browser geolocation |
| **Audit trail** | Staff and admin actions such as calling, skipping and completing tokens are recorded to an audit log |
| **UX** | Light and dark themes, role-specific layouts, Framer Motion transitions and Recharts analytics |

---

## Machine Learning

The wait-time model is a custom **Gradient Boosted Regression Trees** implementation with no ML library:

- Squared-error boosting over depth-limited regression trees (up to 120 trees, learning rate 0.12, max depth 4)
- Median-initialized base prediction and candidate-threshold split search
- Five features: people ahead, active counters, hour of day, day of week and base service duration
- Training on the `waiting_time_history` table with an 80/20 train and test split when 50 or more samples exist
- Evaluation with MAE, RMSE and R², displayed on the admin AI page
- A transparent fallback formula (people ahead × base duration ÷ counters) is used when there is too little history to train

Each prediction includes a range that widens with the predicted wait, and the interface labels whether it came from the trained model or the baseline.

---

## AI Intelligence

The admin **AI Intelligence** page brings four analytics together for one center at a time:

| Module | Method |
|---|---|
| **Demand forecast** | Hourly arrivals are split into a weekly-seasonal profile and a level-and-trend component fitted with Holt smoothing (alpha 0.4, beta 0.2) over daily totals. Prediction bands use the standard deviation of recent residuals. With fewer than three days of data it falls back to a plain profile average and labels the method. |
| **Anomaly detection** | Compares each hour in the trailing week with its seasonal expectation and reports z-scores for spikes and drops. |
| **No-show risk** | A transparent weighted score from waiting far beyond the estimate, queue depth, late-day slots and booking mismatches, capped at 85%. It is deliberately not a trained model because the demo data contains no cancellations. |
| **Crowd vision** | A simulated camera scene driven by live token occupancy is analysed by a real pixel-level pipeline: luma threshold, binary mask, 4-neighbour connected-component labelling, area filter and centroids, with exponential smoothing of the count and per-frame processing time shown. |

Occupancy utilization (people in the service area against a capacity of four per open counter) feeds the crowd alert rules, which notify staff and admins when a threshold is crossed.

---

## Architecture

```mermaid
flowchart TD
    C[Customer app] --> API[API layer<br/>Supabase client]
    S[Staff app] --> API
    A[Admin app] --> API
    API --> DB[(PostgreSQL + RLS)]
    DB --> F[Queue functions<br/>call / complete / skip / recall]
    DB --> T[Triggers<br/>token numbering, notifications,<br/>prediction reconciliation]
    DB --> H[(waiting_time_history)]
    H --> ML[GBT regressor<br/>trained in browser]
    ML --> P[Predictions] --> R[Center recommender]
    P --> N[Notification engine]
    A --> AG[Operations agent]
    A --> SIM[Floor-map simulation]
    H --> FC[Arrival forecast<br/>seasonal + Holt]
    FC --> AN[Anomaly detection]
    DB --> NS[No-show risk score]
    DB --> CR[Crowd estimate]
    CAM[Simulated camera<br/>blob detection] --> CR
    CR --> AL[Crowd alert rules<br/>idempotent notifications]
    AL --> DB
```

- **Frontend:** React 18 and TypeScript with role-protected routes, three layouts, Leaflet maps, Recharts and Framer Motion.
- **Backend:** Supabase Auth, PostgreSQL, Row Level Security and SQL functions. Queue operations run as database functions that use `FOR UPDATE SKIP LOCKED` so two counters never call the same token.
- **Data model:** users, service centers, service categories, counters, queue tokens, service records, waiting-time history, prediction logs, notifications, notification preferences, feedback and audit logs, across 13 migrations, including staff-defined crowd alert rules.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router 7, Framer Motion, Recharts, Leaflet / React-Leaflet, date-fns, lucide-react |
| Backend | Supabase (Auth, PostgreSQL, RLS, triggers, SQL functions) |
| Machine learning and analytics | Custom gradient boosting, Holt-seasonal forecasting, z-score anomaly detection and blob-detection image processing, all in TypeScript with no ML library |
| Tooling | ESLint, TypeScript strict type-check |

---

## Getting Started

### Prerequisites

- Node.js 18+
- A Supabase project

### Setup

```bash
npm install
```

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Apply the SQL files in `supabase/migrations/` in order. They create the schema, queue functions, triggers, demo accounts and about three weeks of simulated history for model training. Then run:

```bash
npm run dev
```

Sign in with the demo accounts created by the seed migration (admin, staff and customer) to explore each role.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript compiler without emitting |

---

## Project Structure

```
.
├── src/
│   ├── pages/
│   │   ├── customer/   # Discover, Booking, TokenDisplay, LiveTracking, History, Notifications
│   │   ├── staff/      # Dashboard, QueueManagement, CounterManagement
│   │   └── admin/      # Dashboard, AIPrediction, AIIntelligence, AgentPage, FloorMap
│   ├── lib/
│   │   ├── ml/         # Gradient boosting, forecast, crowd and no-show scoring, vision
│   │   ├── crowdAlerts.ts # Alert rules, breach detection and dispatch
│   │   ├── agent.ts    # Operations agent rules
│   │   ├── recommend.ts# Center ranking and Haversine distance
│   │   ├── floormap.ts # Counter lanes and what-if simulation
│   │   ├── notify.ts   # Proactive notification engine
│   │   └── api.ts      # Data access layer
│   ├── components/     # UI primitives and the CrowdCamera simulator
│   ├── layouts/        # Customer, staff and admin shells
│   └── context/        # Auth and theme
└── supabase/migrations/ # Schema, functions, triggers, seeds
```

---

## Production Readiness Notes

This is a portfolio-grade demonstration. Before using it with real users:

- **Derive the acting user from the session.** Queue functions currently accept the actor id as a parameter and check its role. Use `auth.uid()` inside each function instead, so a caller cannot act as another user.
- **Remove demo accounts and their shared password** from the migrations.
- **Restrict token visibility.** Signed-in users can currently read all tokens, which suits the live queue view but should be narrowed for privacy.
- **Add SMS, WhatsApp and email delivery.** The notification engine writes per-channel records, but only in-app delivery is implemented. Connect a provider through an edge function.
- **Replace the simulated camera with a real frame source.** The crowd monitor renders a simulated scene from live token counts and runs real image processing on it. Occupancy used for alerts comes from token state, and the `countPeopleInFrame` function is a documented placeholder for a real vision model or edge function.
- **Deliver crowd alerts through a trusted path.** Alerts for other staff members are written from the browser, but the notifications table only allows inserts for the signed-in user's own id. Move alert dispatch to an edge function or a database function with proper role checks.
- **Add realtime updates and tests.** Screens currently poll every few seconds.

---

## Roadmap

- Real camera input with a person-detection model through an edge function
- Supabase Realtime subscriptions in place of polling
- Provider integrations for SMS, WhatsApp and email
- Scheduled model retraining and drift monitoring
- A trained no-show model once real cancellation data exists
- Appointment scheduling with slot capacity
- Automated tests for the model, recommender and agent rules

---

## Author

PALLI TULASIRAM
[LinkedIn](https://linkedin.com/in/tulasi-ram-54029a24b) · [GitHub](https://github.com/PALLITULASIRAM)
