# Drive Aware

An AI-based driver fatigue detection simulation: a real-time cockpit dashboard backed by a simulation engine that reads virtual sensors, validates them, scores fatigue, raises alerts, and persists an event log.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API contract (source of truth): `lib/api-spec/openapi.yaml` → generates `@workspace/api-client-react` hooks and `@workspace/api-zod` schemas.
- Backend simulation engine: `artifacts/api-server/src/drive-aware/` (config, sensors, validation, communication, aiEngine, criticalTriggers, alertManager, eventLog, controller).
- Backend routes: `artifacts/api-server/src/routes/driveaware.ts` (registered in `routes/index.ts`).
- Frontend dashboard: `artifacts/drive-aware/src/pages/home.tsx`.
- Event log file: `artifacts/api-server/data/event_log.json` (file-based JSON storage, no database).

## Architecture decisions

- No database — events are persisted to a JSON file per the simulation spec. All disk writes flow through a single serialized chain that snapshots the cache at execution time (prevents stale writes resurrecting cleared records) and uses atomic temp-file + rename.
- The simulation is a singleton controller running a 1s tick loop that holds all live state in memory; routes are thin and call into it.
- The AI fatigue engine renormalizes sensor weights over only the available (non-null) sensors, so offline or validation-rejected sensors are ignored rather than dragging the score down.
- Critical triggers fire independently of the weighted average so a single dangerous signal (e.g. prolonged eye closure) escalates immediately.
- `clear-log` audits via the structured logger only — it must never write a "log_cleared" event back into the store it just cleared.

## Product

Real-time driver fatigue cockpit: a centerpiece fatigue score/level, per-sensor cards (driving duration, eye activity, lane deviation, reaction time, steering grip) with risk contributions, an active-alert panel with acknowledge, a system health strip (validation + communication), a live event history, and a simulation sandbox with 10 scenarios plus reset/clear controls.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Frontend must map sensor cards to `fatigue.sensorRisks` by `sensorId` (hyphenated) → camelCase key, not by `sensorType`. A mismatch silently shows RISK: 0.
- Hyphenated scenario keys (e.g. `"high-fatigue"`) must be quoted in TS object literals.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
