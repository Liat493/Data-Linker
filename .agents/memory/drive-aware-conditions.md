---
name: Drive Aware centralized conditions
description: How the sandbox condition state and legacy /simulate coexist; the determinism rule for scenario presets.
---

# Centralized conditions vs legacy scenarios

The Simulation Sandbox is driven by a single `SimConditions` state held in the
controller. The frontend sends the **full** condition object with one field
changed (never a patch), which is why changing one control never resets others.

## Rule: legacy scenario presets must be deterministic
`setScenario()` (legacy `/simulate`) builds state as `{ ...DEFAULT_CONDITIONS, ...patch }`,
NOT `{ ...this.conditions, ...patch }`.

**Why:** the original `/simulate` scenarios were one-shot deterministic presets.
Merging the scenario patch onto the *current* live conditions lets prior dirty
state (e.g. a left-over `invalidData` flag) leak across `/simulate` calls, which
is a backward-compat regression. Each scenario must reset to defaults first.

**How to apply:** any time scenarios are mapped onto the centralized condition
state, start from `DEFAULT_CONDITIONS` so the named scenario fully determines the
output regardless of what was set before.

## Boolean conditions are intentionally not in the UI
`sensorFailure`, `invalidData`, `communicationFailure` exist in `SimConditions`
and are exercised by legacy scenarios, but the sandbox UI deliberately exposes
only the five sensor controls the spec asked for (driving duration, eye activity,
reaction time, steering grip, lane deviation). The frontend always sends the
booleans as false. Do not treat their absence from the UI as a bug.
