import { FATIGUE_WEIGHTS, FATIGUE_LEVELS, RISK_BANDS } from "./config";
import { clamp, piecewise, round } from "./utils";
import type { FatigueAnalysis, RawSensorValues, SensorRisks } from "./types";

// Maps an individual sensor reading to a 0-100 risk contribution using
// piecewise-linear curves derived from the fatigue thresholds.

function eyeActivityRisk(
  blinkRate: number | null,
  eyeClosure: number | null,
): number | null {
  if (blinkRate === null && eyeClosure === null) return null;

  // Prolonged eye closure is the strongest drowsiness signal.
  const closureRisk =
    eyeClosure === null
      ? 0
      : piecewise(eyeClosure, [
          [0.2, 0],
          [0.5, 25],
          [1.0, 60],
          [1.5, 85],
          [2.5, 100],
        ]);

  // Both very low (microsleep) and very high blink rates are abnormal.
  const blinkRisk =
    blinkRate === null
      ? 0
      : piecewise(blinkRate, [
          [4, 90],
          [8, 65],
          [12, 10],
          [20, 0],
          [30, 35],
          [45, 70],
        ]);

  // If one sub-sensor is offline, rely on the other.
  if (eyeClosure === null) return round(blinkRisk);
  if (blinkRate === null) return round(closureRisk);
  return round(Math.max(closureRisk, blinkRisk * 0.85));
}

function laneDeviationRisk(events: number | null): number | null {
  if (events === null) return null;
  return round(
    piecewise(events, [
      [0, 0],
      [1, 18],
      [2, 42],
      [3, 64],
      [4, 82],
      [6, 100],
    ]),
  );
}

function reactionTimeRisk(ms: number | null): number | null {
  if (ms === null) return null;
  return round(
    piecewise(ms, [
      [400, 0],
      [800, 22],
      [1100, 50],
      [1400, 78],
      [1600, 95],
      [2000, 100],
    ]),
  );
}

function drivingDurationRisk(minutes: number | null): number | null {
  if (minutes === null) return null;
  return round(
    piecewise(minutes, [
      [0, 0],
      [120, 35],
      [180, 55],
      [240, 75],
      [300, 95],
      [360, 100],
    ]),
  );
}

function steeringGripRisk(
  pressure: number | null,
  stability: number | null,
): number | null {
  if (pressure === null && stability === null) return null;

  const pressureRisk =
    pressure === null
      ? 0
      : piecewise(pressure, [
          [20, 100],
          [40, 70],
          [60, 35],
          [75, 5],
          [100, 0],
        ]);

  const stabilityRisk =
    stability === null
      ? 0
      : piecewise(stability, [
          [30, 100],
          [50, 65],
          [70, 30],
          [90, 0],
        ]);

  if (pressure === null) return round(stabilityRisk);
  if (stability === null) return round(pressureRisk);
  return round(Math.max(pressureRisk, stabilityRisk));
}

function riskBand(value: number): string {
  if (value <= RISK_BANDS.normalMax) return "normal";
  if (value <= RISK_BANDS.warningMax) return "warning";
  return "high";
}

const RISK_LABELS: Record<keyof SensorRisks, string> = {
  eyeActivity: "eye activity",
  laneDeviation: "lane deviation",
  reactionTime: "reaction time",
  drivingDuration: "driving duration",
  steeringGrip: "steering grip",
};

// Computes the weighted fatigue score. Sensors whose risk is null (offline or
// rejected by validation) are excluded and the remaining weights are
// renormalized so the system keeps producing a meaningful score.
export function analyzeFatigue(cleaned: RawSensorValues): FatigueAnalysis {
  const rawRisks: Record<keyof SensorRisks, number | null> = {
    eyeActivity: eyeActivityRisk(cleaned.blinkRate, cleaned.eyeClosureDuration),
    laneDeviation: laneDeviationRisk(cleaned.laneDeviation),
    reactionTime: reactionTimeRisk(cleaned.reactionTime),
    drivingDuration: drivingDurationRisk(cleaned.drivingDuration),
    steeringGrip: steeringGripRisk(
      cleaned.steeringGripPressure,
      cleaned.steeringStability,
    ),
  };

  // Risks exposed to the dashboard: null becomes 0 for display purposes.
  const sensorRisks: SensorRisks = {
    eyeActivity: rawRisks.eyeActivity ?? 0,
    laneDeviation: rawRisks.laneDeviation ?? 0,
    reactionTime: rawRisks.reactionTime ?? 0,
    drivingDuration: rawRisks.drivingDuration ?? 0,
    steeringGrip: rawRisks.steeringGrip ?? 0,
  };

  // Weighted sum over available sensors with renormalization.
  let weightedSum = 0;
  let activeWeight = 0;
  (Object.keys(rawRisks) as Array<keyof SensorRisks>).forEach((key) => {
    const risk = rawRisks[key];
    if (risk === null) return;
    const weight = FATIGUE_WEIGHTS[key];
    weightedSum += risk * weight;
    activeWeight += weight;
  });

  const fatigueScore =
    activeWeight === 0 ? 0 : round(clamp(weightedSum / activeWeight, 0, 100));

  let fatigueLevel: FatigueAnalysis["fatigueLevel"];
  if (fatigueScore <= FATIGUE_LEVELS.normalMax) fatigueLevel = "Normal";
  else if (fatigueScore <= FATIGUE_LEVELS.warningMax) fatigueLevel = "Warning";
  else fatigueLevel = "High Fatigue";

  // Reason: name the dominant contributing sensors.
  const contributors = (Object.keys(rawRisks) as Array<keyof SensorRisks>)
    .filter((key) => (rawRisks[key] ?? 0) >= 40)
    .sort((a, b) => (rawRisks[b] ?? 0) - (rawRisks[a] ?? 0))
    .map((key) => `${RISK_LABELS[key]} (${riskBand(rawRisks[key] ?? 0)})`);

  let reason: string;
  if (fatigueLevel === "Normal") {
    reason = "All monitored signals within safe limits.";
  } else if (contributors.length === 0) {
    reason = "Elevated combined fatigue indicators.";
  } else {
    reason = `Elevated ${contributors.slice(0, 3).join(", ")}.`;
  }

  return { fatigueScore, fatigueLevel, reason, sensorRisks };
}
