// Internal types for the Drive Aware simulation engine. The API response
// shapes are validated against the generated Zod schemas at the route layer.

export type SensorKey =
  | "drivingDuration"
  | "blinkRate"
  | "eyeClosureDuration"
  | "laneDeviation"
  | "reactionTime"
  | "steeringGripPressure"
  | "steeringStability";

export interface SensorReading {
  timestamp: string;
  drivingDuration: number | null;
  blinkRate: number | null;
  eyeClosureDuration: number | null;
  laneDeviation: number | null;
  reactionTime: number | null;
  steeringGripPressure: number | null;
  steeringStability: number | null;
  confidenceScore: number;
}

export interface SensorStatus {
  sensorId: string;
  sensorType: string;
  label: string;
  status: "normal" | "warning" | "high" | "offline";
  valid: boolean;
  display: string;
  classification: string;
}

export interface SensorRisks {
  eyeActivity: number;
  laneDeviation: number;
  reactionTime: number;
  drivingDuration: number;
  steeringGrip: number;
}

export interface FatigueAnalysis {
  fatigueScore: number;
  fatigueLevel: "Normal" | "Warning" | "High Fatigue";
  reason: string;
  sensorRisks: SensorRisks;
}

export interface ValidationState {
  validationStatus: "ok" | "degraded" | "error";
  invalidDataCount: number;
  lastValidationTime: string;
  errors: string[];
}

export interface CommunicationState {
  connectionStatus: "online" | "retrying" | "offline";
  retryCount: number;
  messageCount: number;
  lastMessageTime: string;
}

export type Severity = "low" | "medium" | "high" | "critical";

export interface Alert {
  alertId: string;
  message: string;
  severity: Severity;
  riskLevel: Severity;
  fatigueScore: number;
  reason: string;
  source: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledgedAt: string | null;
}

export interface DriverState {
  fatigueLevel: string;
  driverStatus: string;
  riskScore: number;
  isCritical: boolean;
  lastUpdated: string;
}

// Centralized virtual-sensor condition state. Each field is set independently
// by the simulation sandbox controls; the sensor layer derives raw readings
// from this object every tick.
export interface SimConditions {
  drivingDuration: "normal" | "long" | "extended";
  eyeActivity: "normal" | "abnormal-blink" | "long-closure";
  laneDeviationCount: number;
  reactionTime: "normal" | "delayed" | "very-slow";
  steeringGrip: "strong" | "normal" | "weak";
  sensorFailure: boolean;
  invalidData: boolean;
  communicationFailure: boolean;
}

export interface SystemStatus {
  systemStatus: string;
  sessionId: string;
  systemMode: string;
  startupTime: string;
  currentScenario: string;
  conditions: SimConditions;
  disabledSensors: string[];
  sensorData: SensorReading;
  sensorStatuses: SensorStatus[];
  fatigue: FatigueAnalysis;
  validation: ValidationState;
  communication: CommunicationState;
  driverState: DriverState;
  activeAlert: Alert | null;
}

export interface EventRecord {
  eventId: string;
  timestamp: string;
  eventType: string;
  eventSource: string;
  eventDescription: string;
  sessionId: string;
  fatigueScore?: number | null;
  riskLevel?: string | null;
  fatigueLevel?: string | null;
  reason?: string | null;
  sensorRisks?: SensorRisks | null;
  sensorData?: SensorReading | null;
  alertMessage?: string | null;
  severity?: string | null;
  acknowledged?: boolean | null;
  acknowledgedAt?: string | null;
}

export interface CriticalTrigger {
  triggerType: string;
  severityLevel: Severity;
  isCritical: boolean;
  reason: string;
}

// Internal raw values produced by the sensor layer before validation. Numbers
// here may be out of range or null (simulated faults).
export interface RawSensorValues {
  drivingDuration: number | null;
  blinkRate: number | null;
  eyeClosureDuration: number | null;
  laneDeviation: number | null;
  reactionTime: number | null;
  steeringGripPressure: number | null;
  steeringStability: number | null;
}

export type ScenarioName =
  | "normal"
  | "long-driving"
  | "abnormal-eye-closure"
  | "repeated-lane-deviation"
  | "slow-reaction"
  | "weak-grip"
  | "sensor-failure"
  | "invalid-data"
  | "communication-failure"
  | "high-fatigue";
