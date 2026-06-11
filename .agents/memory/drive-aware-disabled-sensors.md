---
name: Drive Aware per-sensor disable
description: Where a disabled sensor must be excluded so it pollutes nothing — the validation-skip rule.
---

# Disabling a sensor must happen at the validation layer

A per-sensor ON/OFF switch disables one sensor independently. The disabled
sensor must contribute nothing to: the fatigue score, per-sensor risk, critical
triggers, alerts, the validation/confidence summary, AND every event/heartbeat
record.

## Rule: exclude disabled fields *inside* validation, not after
The controller maps each disabled sensorId to its raw field key(s) and passes
that `skip` set to `validate()`. Skipped fields are nulled in `cleaned` and never
produce offline/error/rejected entries. A single `cleaned` then feeds the whole
pipeline (score, triggers, reading, statuses, heartbeat, fatigue-change log).

**Why:** the first attempt nulled disabled fields in a *copy* made AFTER
`validate()`. That left two leaks an architect review caught: (1) corrupt
readings from a disabled sensor (e.g. `invalidData` injecting out-of-range
values) still raised validation errors and bumped `invalidDataCount`, and
(2) event/heartbeat snapshots were built from the pre-mask `cleaned`, so disabled
data still appeared in the log. Masking before/inside validation closes both.

**How to apply:** never reach for a post-validation "calc copy" to exclude a
sensor. Exclude it at the validation boundary so there is one cleaned view and no
downstream consumer can accidentally see the disabled sensor's data.

## Verification that proves it
With `invalidData` ON (injects reactionTime=99999, laneDeviation=-5), validation
shows both rejection errors. Disabling reaction-time makes ONLY its error vanish
while lane-deviation's error remains — confirming exclusion + independence.

## Display tradeoff
Because disabled fields are null in `cleaned`, a disabled card shows `—` (not its
last value) plus DISABLED/OFFLINE. The spec allowed value-or-OFFLINE, and the
single-cleaned-view simplicity was judged worth the `—`.
