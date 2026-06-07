---
name: Design subagent sensor-risk mapping
description: A silent frontend bug pattern from delegated DESIGN work in Drive Aware
---

The DESIGN subagent built the Drive Aware dashboard and looked up per-sensor risk
contributions from `fatigue.sensorRisks` using `sensor.sensorType` (e.g. "vision",
"duration"), but the backend keys are camelCase domain names (`eyeActivity`,
`drivingDuration`, etc.). The lookup always missed, silently rendering "RISK: 0"
on every sensor card even in High Fatigue.

**Why:** sensorStatuses carry both `sensorId` (hyphenated, e.g. `eye-activity`) and
`sensorType` (a category). Neither equals the sensorRisks key, so a direct index
returns undefined → 0 with no error.

**How to apply:** After a DESIGN/subagent delegation, spot-check that data
lookups by key actually resolve (especially when a contract uses one naming
convention and the UI another). Map `sensorId` → camelCase risk key explicitly.
Fixed in `artifacts/drive-aware/src/pages/home.tsx`.
