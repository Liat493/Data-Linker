import { CONDITION_PROFILES, INVALID_DATA_INJECTION } from "./config";
import { jitter, round } from "./utils";
import type { RawSensorValues, ScenarioName, SimConditions } from "./types";

function noisy(base: number | null, amount: number, min = 0): number | null {
  if (base === null) return null;
  return Math.max(min, round(base + jitter(amount)));
}

// Produce a raw sensor reading from the centralized condition state.
// `liveDuration` is the continuously accumulated driving time so duration always
// advances in real time but never drops below the selected condition baseline.
export function readSensorsFromConditions(
  conditions: SimConditions,
  liveDuration: number,
): RawSensorValues {
  const eye = CONDITION_PROFILES.eyeActivity[conditions.eyeActivity];
  const grip = CONDITION_PROFILES.steeringGrip[conditions.steeringGrip];
  const reactionBase = CONDITION_PROFILES.reactionTime[conditions.reactionTime];
  const durationBase = CONDITION_PROFILES.drivingDuration[conditions.drivingDuration];

  // The eye-tracking sensor reports offline when the sensor-failure condition is
  // active (both eye sub-signals drop to null).
  const blinkBase = conditions.sensorFailure ? null : eye.blinkRate;
  const eyeClosureBase = conditions.sensorFailure ? null : eye.eyeClosureDuration;

  const duration = Math.max(liveDuration, durationBase);

  const raw: RawSensorValues = {
    drivingDuration: round(duration),
    blinkRate: noisy(blinkBase, 1.2),
    eyeClosureDuration: noisy(eyeClosureBase, 0.12),
    // Lane deviation is taken directly from the numeric control so the value the
    // operator selects is exactly what the pipeline sees.
    laneDeviation: Math.max(0, Math.round(conditions.laneDeviationCount)),
    reactionTime: noisy(reactionBase, 35, 80),
    steeringGripPressure: noisy(grip.steeringGripPressure, 3),
    steeringStability: noisy(grip.steeringStability, 3),
  };

  if (conditions.invalidData) {
    // Overlay out-of-range corrupt values so the validation layer rejects them.
    raw.reactionTime = INVALID_DATA_INJECTION.reactionTime;
    raw.laneDeviation = INVALID_DATA_INJECTION.laneDeviation;
  }

  return raw;
}

// Legacy scenario → condition translation. The original /simulate endpoint
// (and its OpenAPI enum) is preserved by mapping each named scenario onto the
// equivalent condition state, so there is a single sensor-generation path.
export const SCENARIO_TO_CONDITIONS: Record<
  ScenarioName,
  Partial<SimConditions>
> = {
  normal: {
    drivingDuration: "normal",
    eyeActivity: "normal",
    laneDeviationCount: 0,
    reactionTime: "normal",
    steeringGrip: "strong",
    sensorFailure: false,
    invalidData: false,
    communicationFailure: false,
  },
  "long-driving": { drivingDuration: "long", reactionTime: "delayed", steeringGrip: "normal" },
  "abnormal-eye-closure": { eyeActivity: "long-closure" },
  "repeated-lane-deviation": { laneDeviationCount: 5, steeringGrip: "normal" },
  "slow-reaction": { reactionTime: "very-slow" },
  "weak-grip": { steeringGrip: "weak" },
  "sensor-failure": { sensorFailure: true },
  "invalid-data": { invalidData: true },
  "communication-failure": { communicationFailure: true },
  "high-fatigue": {
    drivingDuration: "extended",
    eyeActivity: "long-closure",
    laneDeviationCount: 5,
    reactionTime: "very-slow",
    steeringGrip: "weak",
  },
};
