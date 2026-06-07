// Drive Aware configuration: thresholds, weights, cooldowns and critical
// trigger rules are kept separate from the core logic so they can be tuned
// without touching the analysis engine.

export const FATIGUE_WEIGHTS = {
  eyeActivity: 0.35,
  laneDeviation: 0.25,
  reactionTime: 0.2,
  drivingDuration: 0.1,
  steeringGrip: 0.1,
} as const;

// Valid physical ranges used by the validation layer. Values outside these
// ranges are treated as corrupted/invalid and rejected.
export const VALID_RANGES = {
  drivingDuration: { min: 0, max: 1000 }, // minutes
  blinkRate: { min: 0, max: 60 }, // blinks per minute
  eyeClosureDuration: { min: 0, max: 10 }, // seconds
  laneDeviation: { min: 0, max: 20 }, // events in window
  reactionTime: { min: 100, max: 5000 }, // milliseconds
  steeringGripPressure: { min: 0, max: 100 }, // percent
  steeringStability: { min: 0, max: 100 }, // percent
} as const;

// Classification thresholds for the weighted fatigue score (0-100).
export const FATIGUE_LEVELS = {
  normalMax: 39,
  warningMax: 69,
} as const;

// Risk-score classification (per sensor, 0-100) into normal/warning/high.
export const RISK_BANDS = {
  normalMax: 39,
  warningMax: 69,
} as const;

// Critical trigger thresholds — immediate dangerous situations that should
// raise an alert even before the weighted score becomes high.
export const CRITICAL_TRIGGERS = {
  drivingDurationWarning: 120, // minutes
  drivingDurationCritical: 240, // minutes
  eyeClosureCritical: 1.5, // seconds
  laneDeviationCritical: 4, // events
  reactionTimeCritical: 1500, // milliseconds
  gripWeakThreshold: 40, // percent pressure
  stabilityWeakThreshold: 50, // percent stability
} as const;

// Alert manager configuration.
export const ALERT_CONFIG = {
  // Minimum score that produces an alert at all.
  warningScore: 40,
  highScore: 70,
  // Cooldown (ms) before a re-acknowledged non-critical alert can reappear.
  cooldownMs: 15000,
} as const;

// Baseline sensor values for each adjustable condition option. These map the
// sandbox controls onto the virtual-sensor layer and are kept here so the
// risk tuning is configurable without touching the generation logic.
export const CONDITION_PROFILES = {
  drivingDuration: {
    normal: 30, // minutes (low risk)
    long: 180, // medium risk
    extended: 300, // high risk
  },
  eyeActivity: {
    normal: { blinkRate: 16, eyeClosureDuration: 0.2 }, // low risk
    "abnormal-blink": { blinkRate: 9, eyeClosureDuration: 0.6 }, // medium risk
    "long-closure": { blinkRate: 6, eyeClosureDuration: 2.6 }, // high / critical
  },
  reactionTime: {
    normal: 580, // ms (low risk)
    delayed: 950, // medium risk
    "very-slow": 1650, // high / critical
  },
  steeringGrip: {
    strong: { steeringGripPressure: 92, steeringStability: 95 }, // low risk
    normal: { steeringGripPressure: 72, steeringStability: 82 }, // normal risk
    weak: { steeringGripPressure: 28, steeringStability: 44 }, // high risk
  },
} as const;

// Corrupt readings injected when the invalid-data condition is active. They are
// deliberately outside VALID_RANGES so the validation layer rejects them.
export const INVALID_DATA_INJECTION = {
  reactionTime: 99999,
  laneDeviation: -5,
} as const;

// Default (all-normal) condition state used on startup and "Reset to Normal".
export const DEFAULT_CONDITIONS = {
  drivingDuration: "normal",
  eyeActivity: "normal",
  laneDeviationCount: 0,
  reactionTime: "normal",
  steeringGrip: "strong",
  sensorFailure: false,
  invalidData: false,
  communicationFailure: false,
} as const;

// High-fatigue demo shortcut: a single click that drives every sensor into a
// dangerous condition at once.
export const HIGH_FATIGUE_CONDITIONS = {
  drivingDuration: "extended",
  eyeActivity: "long-closure",
  laneDeviationCount: 5,
  reactionTime: "very-slow",
  steeringGrip: "weak",
  sensorFailure: false,
  invalidData: false,
  communicationFailure: false,
} as const;

// How often the simulation engine recomputes (ms).
export const TICK_INTERVAL_MS = 1000;

// How often a routine heartbeat snapshot is written to the event log (ms).
export const HEARTBEAT_INTERVAL_MS = 15000;
