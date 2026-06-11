import { VALID_RANGES } from "./config";
import { nowIso } from "./utils";
import type {
  RawSensorValues,
  SensorKey,
  ValidationState,
} from "./types";

export interface ValidationResult {
  // Cleaned values: any field that failed validation is set to null so the
  // analysis engine can ignore it and keep operating with the rest.
  cleaned: RawSensorValues;
  state: ValidationState;
  offlineSensors: SensorKey[];
}

const FIELD_LABELS: Record<keyof typeof VALID_RANGES, string> = {
  drivingDuration: "driving duration",
  blinkRate: "blink rate",
  eyeClosureDuration: "eye closure duration",
  laneDeviation: "lane deviation",
  reactionTime: "reaction time",
  steeringGripPressure: "steering grip pressure",
  steeringStability: "steering stability",
};

// Validates raw sensor values against physical ranges. Missing values (null)
// are reported as offline sensors; out-of-range values are rejected as
// corrupted. `invalidCounter` accumulates rejected-reading counts across ticks.
export function validate(
  raw: RawSensorValues,
  invalidCounter: number,
  skip?: ReadonlySet<SensorKey>,
): ValidationResult {
  const errors: string[] = [];
  const offlineSensors: SensorKey[] = [];
  const cleaned: RawSensorValues = { ...raw };
  let rejected = 0;

  (Object.keys(VALID_RANGES) as Array<keyof typeof VALID_RANGES>).forEach(
    (key) => {
      // Operator-disabled sensors are excluded from validation entirely: they
      // produce no offline/error entries and never affect the validation state.
      if (skip?.has(key)) {
        cleaned[key] = null;
        return;
      }
      const value = raw[key];
      const range = VALID_RANGES[key];
      if (value === null || value === undefined) {
        offlineSensors.push(key);
        errors.push(`${FIELD_LABELS[key]} sensor offline (no signal)`);
        cleaned[key] = null;
        return;
      }
      if (Number.isNaN(value) || value < range.min || value > range.max) {
        rejected += 1;
        errors.push(
          `${FIELD_LABELS[key]} reading ${value} out of range [${range.min}, ${range.max}] — rejected`,
        );
        cleaned[key] = null;
      }
    },
  );

  const newInvalidCount = invalidCounter + rejected;

  let validationStatus: ValidationState["validationStatus"] = "ok";
  if (rejected > 0) {
    validationStatus = "error";
  } else if (offlineSensors.length > 0) {
    validationStatus = "degraded";
  }

  return {
    cleaned,
    offlineSensors,
    state: {
      validationStatus,
      invalidDataCount: newInvalidCount,
      lastValidationTime: nowIso(),
      errors,
    },
  };
}
