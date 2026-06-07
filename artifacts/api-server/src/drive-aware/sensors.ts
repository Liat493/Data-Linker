import { jitter, round } from "./utils";
import type { RawSensorValues, ScenarioName } from "./types";

// Baseline sensor profile for each scenario. `null` marks a simulated
// hardware fault (offline sensor). `drivingDuration` of `null` means "keep
// accumulating the live value" — it is filled in by the sensor module.

interface Profile {
  drivingDuration: number | null;
  blinkRate: number | null;
  eyeClosureDuration: number | null;
  laneDeviation: number | null;
  reactionTime: number | null;
  steeringGripPressure: number | null;
  steeringStability: number | null;
  // Marks scenarios that intentionally emit corrupted values.
  invalid?: boolean;
}

const PROFILES: Record<ScenarioName, Profile> = {
  normal: {
    drivingDuration: 30,
    blinkRate: 16,
    eyeClosureDuration: 0.2,
    laneDeviation: 0,
    reactionTime: 580,
    steeringGripPressure: 82,
    steeringStability: 90,
  },
  "long-driving": {
    drivingDuration: 265,
    blinkRate: 14,
    eyeClosureDuration: 0.4,
    laneDeviation: 1,
    reactionTime: 760,
    steeringGripPressure: 68,
    steeringStability: 78,
  },
  "abnormal-eye-closure": {
    drivingDuration: 95,
    blinkRate: 7,
    eyeClosureDuration: 2.2,
    laneDeviation: 1,
    reactionTime: 820,
    steeringGripPressure: 70,
    steeringStability: 76,
  },
  "repeated-lane-deviation": {
    drivingDuration: 110,
    blinkRate: 15,
    eyeClosureDuration: 0.5,
    laneDeviation: 5,
    reactionTime: 900,
    steeringGripPressure: 66,
    steeringStability: 60,
  },
  "slow-reaction": {
    drivingDuration: 120,
    blinkRate: 13,
    eyeClosureDuration: 0.6,
    laneDeviation: 2,
    reactionTime: 1450,
    steeringGripPressure: 64,
    steeringStability: 70,
  },
  "weak-grip": {
    drivingDuration: 90,
    blinkRate: 15,
    eyeClosureDuration: 0.4,
    laneDeviation: 1,
    reactionTime: 720,
    steeringGripPressure: 28,
    steeringStability: 44,
  },
  "sensor-failure": {
    // Eye-tracking sensor goes offline.
    drivingDuration: 80,
    blinkRate: null,
    eyeClosureDuration: null,
    laneDeviation: 1,
    reactionTime: 700,
    steeringGripPressure: 74,
    steeringStability: 82,
  },
  "invalid-data": {
    // Out-of-range corrupt readings; validation should reject them.
    drivingDuration: 70,
    blinkRate: 16,
    eyeClosureDuration: 0.3,
    laneDeviation: -5,
    reactionTime: 99999,
    steeringGripPressure: 80,
    steeringStability: 88,
    invalid: true,
  },
  "communication-failure": {
    drivingDuration: 85,
    blinkRate: 16,
    eyeClosureDuration: 0.3,
    laneDeviation: 1,
    reactionTime: 690,
    steeringGripPressure: 78,
    steeringStability: 86,
  },
  "high-fatigue": {
    drivingDuration: 300,
    blinkRate: 6,
    eyeClosureDuration: 2.6,
    laneDeviation: 6,
    reactionTime: 1650,
    steeringGripPressure: 24,
    steeringStability: 34,
  },
} as unknown as Record<ScenarioName, Profile>;

export function getProfile(scenario: ScenarioName): Profile {
  return PROFILES[scenario];
}

export function isInvalidScenario(scenario: ScenarioName): boolean {
  return PROFILES[scenario].invalid === true;
}

function noisy(base: number | null, amount: number, min = 0): number | null {
  if (base === null) return null;
  return Math.max(min, round(base + jitter(amount)));
}

// Produce a raw reading from the active scenario profile. `liveDuration` is the
// continuously accumulated driving time so that duration always advances in
// real time regardless of the active scenario's baseline.
export function readSensors(
  scenario: ScenarioName,
  liveDuration: number,
): RawSensorValues {
  const profile = PROFILES[scenario];

  // Driving duration tracks the live accumulator but never drops below the
  // scenario baseline (so "long-driving"/"high-fatigue" jump immediately).
  const duration =
    profile.drivingDuration === null
      ? null
      : Math.max(liveDuration, profile.drivingDuration);

  if (profile.invalid) {
    // Emit the corrupt values mostly unchanged so validation can flag them.
    return {
      drivingDuration: duration,
      blinkRate: profile.blinkRate,
      eyeClosureDuration: profile.eyeClosureDuration,
      laneDeviation: profile.laneDeviation,
      reactionTime: profile.reactionTime,
      steeringGripPressure: profile.steeringGripPressure,
      steeringStability: profile.steeringStability,
    };
  }

  return {
    drivingDuration: duration === null ? null : round(duration),
    blinkRate: noisy(profile.blinkRate, 1.2),
    eyeClosureDuration: noisy(profile.eyeClosureDuration, 0.12),
    laneDeviation:
      profile.laneDeviation === null
        ? null
        : Math.max(0, Math.round(profile.laneDeviation + jitter(0.6))),
    reactionTime: noisy(profile.reactionTime, 35, 80),
    steeringGripPressure: noisy(profile.steeringGripPressure, 3),
    steeringStability: noisy(profile.steeringStability, 3),
  };
}
