import { CRITICAL_TRIGGERS } from "./config";
import type { CriticalTrigger, RawSensorValues } from "./types";

// Rule-based detection of immediately dangerous conditions. These fire
// independently of the weighted score so that a single life-threatening signal
// (e.g. eyes closed for >1.5s) escalates without waiting for the average.
export function detectCriticalTriggers(
  cleaned: RawSensorValues,
): CriticalTrigger[] {
  const triggers: CriticalTrigger[] = [];

  if (
    cleaned.eyeClosureDuration !== null &&
    cleaned.eyeClosureDuration >= CRITICAL_TRIGGERS.eyeClosureCritical
  ) {
    triggers.push({
      triggerType: "eye-closure",
      severityLevel: "critical",
      isCritical: true,
      reason: `Prolonged eye closure ${cleaned.eyeClosureDuration.toFixed(
        1,
      )}s — possible microsleep`,
    });
  }

  if (
    cleaned.reactionTime !== null &&
    cleaned.reactionTime >= CRITICAL_TRIGGERS.reactionTimeCritical
  ) {
    triggers.push({
      triggerType: "reaction-time",
      severityLevel: "high",
      isCritical: true,
      reason: `Reaction time ${Math.round(
        cleaned.reactionTime,
      )}ms exceeds safe limit`,
    });
  }

  if (
    cleaned.laneDeviation !== null &&
    cleaned.laneDeviation >= CRITICAL_TRIGGERS.laneDeviationCritical
  ) {
    triggers.push({
      triggerType: "lane-deviation",
      severityLevel: "high",
      isCritical: true,
      reason: `Repeated lane deviations (${cleaned.laneDeviation}) detected`,
    });
  }

  if (
    cleaned.drivingDuration !== null &&
    cleaned.drivingDuration >= CRITICAL_TRIGGERS.drivingDurationCritical
  ) {
    triggers.push({
      triggerType: "driving-duration",
      severityLevel: "high",
      isCritical: true,
      reason: `Continuous driving ${Math.round(
        cleaned.drivingDuration,
      )} min — mandatory rest advised`,
    });
  } else if (
    cleaned.drivingDuration !== null &&
    cleaned.drivingDuration >= CRITICAL_TRIGGERS.drivingDurationWarning
  ) {
    triggers.push({
      triggerType: "driving-duration",
      severityLevel: "medium",
      isCritical: false,
      reason: `Extended driving ${Math.round(
        cleaned.drivingDuration,
      )} min — consider a break`,
    });
  }

  if (
    cleaned.steeringGripPressure !== null &&
    cleaned.steeringGripPressure <= CRITICAL_TRIGGERS.gripWeakThreshold
  ) {
    triggers.push({
      triggerType: "steering-grip",
      severityLevel: "medium",
      isCritical: false,
      reason: `Weak steering grip ${Math.round(
        cleaned.steeringGripPressure,
      )}% — reduced control`,
    });
  }

  return triggers;
}
