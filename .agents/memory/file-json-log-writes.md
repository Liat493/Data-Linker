---
name: File-based JSON log write safety
description: How to safely persist an append/clear JSON store without a database
---

Drive Aware persists events to a JSON file (no DB). Two pitfalls a code review
caught:

1. **Stale-snapshot resurrection.** The first version captured `cache.slice()`
   *before* enqueuing an async write, and `clear` wrote to disk outside the
   queue. A queued stale write could land after a clear and resurrect deleted
   records. Fix: route every mutation (append, clear) through one serialized
   promise chain, and compute the snapshot *inside* the queued step so it always
   reflects current state. Use atomic temp-file + rename to avoid partial JSON on
   crash.

2. **Clearing then auditing into the same store.** `clear-log` originally wrote a
   "log_cleared" event back into the log it just cleared, so `/events` was never
   actually empty. Audit such actions via the structured logger (or a separate
   file), never back into the cleared store.

**Why:** these are non-obvious concurrency/semantics bugs that pass a quick happy-
path test but fail under the 1s tick loop racing with operator actions.
