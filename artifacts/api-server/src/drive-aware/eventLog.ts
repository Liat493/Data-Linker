import { promises as fs } from "node:fs";
import path from "node:path";
import { logger } from "../lib/logger";
import type { EventRecord } from "./types";

// Resolve a stable path to the JSON event store regardless of whether the
// process runs from the artifact dir (dev) or the workspace root (prod).
const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

const dataDir = path.resolve(workspaceRoot, "artifacts/api-server/data");
const logFile = path.resolve(dataDir, "event_log.json");

// In-memory cache plus a single-writer queue so concurrent appends never
// clobber the file. Writes are serialized and the newest records are kept
// first so the dashboard can render them directly.
let cache: EventRecord[] = [];
let loaded = false;
let writeChain: Promise<void> = Promise.resolve();

const MAX_RECORDS = 2000;

async function ensureDir(): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
}

export async function loadEventLog(): Promise<void> {
  try {
    const raw = await fs.readFile(logFile, "utf8");
    const parsed = JSON.parse(raw);
    cache = Array.isArray(parsed) ? (parsed as EventRecord[]) : [];
  } catch (err) {
    // Missing file is expected on first run.
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      logger.warn({ err }, "Failed to read event log, starting fresh");
    }
    cache = [];
  }
  loaded = true;
}

// All disk writes flow through this single serialized chain. The snapshot is
// computed inside the queued step (at execution time), so writes always
// reflect the current cache and a stale queued write can never resurrect
// cleared or outdated records. Atomic temp-file + rename avoids partial JSON
// if the process crashes mid-write.
function schedulePersist(): Promise<void> {
  writeChain = writeChain
    .then(async () => {
      await ensureDir();
      const snapshot = JSON.stringify(cache.slice(0, MAX_RECORDS), null, 2);
      const tmpFile = `${logFile}.${process.pid}.tmp`;
      await fs.writeFile(tmpFile, snapshot, "utf8");
      await fs.rename(tmpFile, logFile);
    })
    .catch((err) => {
      logger.error({ err }, "Failed to persist event log");
    });
  return writeChain;
}

export function appendEvent(record: EventRecord): EventRecord {
  if (!loaded) {
    // loadEventLog should run at startup; guard anyway.
    loaded = true;
  }
  cache.unshift(record);
  if (cache.length > MAX_RECORDS) {
    cache = cache.slice(0, MAX_RECORDS);
  }
  void schedulePersist();
  return record;
}

export function getEvents(): EventRecord[] {
  return cache;
}

export async function clearEvents(): Promise<number> {
  const count = cache.length;
  cache = [];
  await schedulePersist();
  return count;
}
