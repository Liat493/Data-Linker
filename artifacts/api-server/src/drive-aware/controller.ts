import { logger } from "../lib/logger";
import {
  DEFAULT_CONDITIONS,
  HEARTBEAT_INTERVAL_MS,
  RISK_BANDS,
  TICK_INTERVAL_MS,
} from "./config";
import { analyzeFatigue } from "./aiEngine";
import { AlertManager } from "./alertManager";
import { CommunicationLayer } from "./communication";
import { detectCriticalTriggers } from "./criticalTriggers";
import {
  appendEvent,
  clearEvents,
  getEvents,
  loadEventLog,
} from "./eventLog";
import { readSensorsFromConditions, SCENARIO_TO_CONDITIONS } from "./sensors";
import { validate } from "./validation";
import { clamp, nowIso, randomId, round } from "./utils";
import type {
  Alert,
  CriticalTrigger,
  EventRecord,
  FatigueAnalysis,
  RawSensorValues,
  SensorKey,
  SensorReading,
  SensorStatus,
  ScenarioName,
  SimConditions,
  SystemStatus,
  ValidationState,
} from "./types";

// Singleton controller running the simulation loop. Holds the live system
// state, drives one tick per second, and exposes commands used by the routes.
class DriveAwareController {
  private sessionId = randomId("session");
  private startupTime = nowIso();
  private currentScenario = "manual";
  private conditions: SimConditions = { ...DEFAULT_CONDITIONS };
  // Sensors the operator has switched OFF. A disabled sensor keeps its raw value
  // for display but is excluded from the fatigue score, alerts, and summary.
  private disabledSensors = new Set<string>();
  private liveDuration = 30; // accumulated minutes for the active session
  private invalidDataCount = 0;
  private lastHeartbeat = 0;
  private lastFatigueLevel = "Normal";

  private readonly comms = new CommunicationLayer();
  private readonly alerts = new AlertManager();

  private latest: SystemStatus;
  private timer: NodeJS.Timeout | null = null;
  private started = false;

  constructor() {
    this.latest = this.buildInitialStatus();
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await loadEventLog();
    this.logEvent({
      eventType: "session_start",
      eventSource: "system",
      eventDescription: `Drive Aware monitoring session started (${this.sessionId})`,
    });
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_INTERVAL_MS);
    if (typeof this.timer.unref === "function") this.timer.unref();
    logger.info({ sessionId: this.sessionId }, "Drive Aware controller started");
  }

  getStatus(): SystemStatus {
    return this.latest;
  }

  getEventLog(): EventRecord[] {
    return getEvents();
  }

  getConditions(): SimConditions {
    return this.conditions;
  }

  // Centralized condition update. Replaces the whole condition state with the
  // supplied object — callers (the sandbox controls) send the full state with a
  // single field changed, so the others are preserved by construction.
  setConditions(conditions: SimConditions): SystemStatus {
    this.conditions = { ...conditions };
    this.currentScenario = "manual";

    // Keep the communication layer in sync with the persistent toggle.
    this.comms.holdFault(conditions.communicationFailure);

    this.logEvent({
      eventType: "condition_change",
      eventSource: "operator",
      eventDescription: this.describeConditions(conditions),
    });

    // Recompute immediately so the response reflects the new conditions.
    this.tick();
    return this.latest;
  }

  // Legacy scenario endpoint preserved by translating a named scenario onto the
  // centralized condition state (single sensor-generation path). Each scenario is
  // a deterministic one-shot preset: it resets to defaults then applies the
  // scenario's overrides, so prior conditions never leak across /simulate calls.
  setScenario(scenario: ScenarioName): SystemStatus {
    const patch = SCENARIO_TO_CONDITIONS[scenario];
    this.conditions = { ...DEFAULT_CONDITIONS, ...patch };
    this.currentScenario = scenario;

    this.comms.holdFault(this.conditions.communicationFailure);

    this.logEvent({
      eventType: "scenario_change",
      eventSource: "operator",
      eventDescription: `Scenario changed to "${scenario}"`,
    });

    // Recompute immediately so the response reflects the new scenario.
    this.tick();
    return this.latest;
  }

  // Independently enable/disable a single sensor. Toggling one sensor never
  // touches the others — only its own entry in the disabled set changes. A
  // disabled sensor is excluded from the fatigue score, alerts, and summary.
  setSensorEnabled(sensorId: string, enabled: boolean): SystemStatus {
    if (enabled) {
      this.disabledSensors.delete(sensorId);
    } else {
      this.disabledSensors.add(sensorId);
    }

    this.logEvent({
      eventType: "sensor_toggle",
      eventSource: "operator",
      eventDescription: `Sensor "${sensorId}" turned ${enabled ? "ON" : "OFF"}`,
    });

    // Recompute immediately so the response reflects the toggle.
    this.tick();
    return this.latest;
  }

  // Maps each disabled sensor to its raw field key(s). The validation layer
  // skips these fields entirely, so disabled sensors never reach the score,
  // alerts, validation state, confidence, summary, or event records.
  private disabledFieldKeys(): Set<SensorKey> {
    const keys = new Set<SensorKey>();
    if (this.disabledSensors.has("driving-duration")) keys.add("drivingDuration");
    if (this.disabledSensors.has("eye-activity")) {
      keys.add("blinkRate");
      keys.add("eyeClosureDuration");
    }
    if (this.disabledSensors.has("lane-deviation")) keys.add("laneDeviation");
    if (this.disabledSensors.has("reaction-time")) keys.add("reactionTime");
    if (this.disabledSensors.has("steering-grip")) {
      keys.add("steeringGripPressure");
      keys.add("steeringStability");
    }
    return keys;
  }

  private describeConditions(c: SimConditions): string {
    const flags = [
      c.sensorFailure ? "sensor-failure" : null,
      c.invalidData ? "invalid-data" : null,
      c.communicationFailure ? "comm-failure" : null,
    ].filter(Boolean);
    const base = `duration=${c.drivingDuration}, eye=${c.eyeActivity}, lane=${c.laneDeviationCount}, reaction=${c.reactionTime}, grip=${c.steeringGrip}`;
    return flags.length > 0
      ? `Conditions updated — ${base}, flags=[${flags.join(", ")}]`
      : `Conditions updated — ${base}`;
  }

  acknowledgeActiveAlert(alertId: string): Alert | null {
    const ack = this.alerts.acknowledge(alertId);
    if (ack) {
      this.logEvent({
        eventType: "alert_acknowledged",
        eventSource: "operator",
        eventDescription: `Alert acknowledged: ${ack.message}`,
        alertMessage: ack.message,
        severity: ack.severity,
        acknowledged: true,
        acknowledgedAt: ack.acknowledgedAt,
        fatigueScore: ack.fatigueScore,
        riskLevel: ack.riskLevel,
      });
      this.latest = { ...this.latest, activeAlert: ack };
    }
    return ack;
  }

  resetSession(): SystemStatus {
    this.sessionId = randomId("session");
    this.startupTime = nowIso();
    this.currentScenario = "manual";
    this.conditions = { ...DEFAULT_CONDITIONS };
    this.disabledSensors.clear();
    this.liveDuration = 30;
    this.invalidDataCount = 0;
    this.lastHeartbeat = 0;
    this.lastFatigueLevel = "Normal";
    this.comms.reset();
    this.alerts.reset();
    this.logEvent({
      eventType: "session_reset",
      eventSource: "operator",
      eventDescription: `Session reset — new session ${this.sessionId}`,
    });
    this.tick();
    return this.latest;
  }

  async clearLog(): Promise<number> {
    const count = await clearEvents();
    // Audit the action via the structured logger only — writing it back into
    // the event log would immediately repopulate the store the caller just
    // cleared, violating the "log is empty after clear" contract.
    logger.info({ removed: count }, "Drive Aware event log cleared");
    return count;
  }

  // ---- core loop -------------------------------------------------------

  private tick(): void {
    try {
      // Advance the live driving clock (~1 simulated minute per tick) so the
      // dashboard feels alive and long sessions accumulate naturally.
      this.liveDuration = round(this.liveDuration + 1);

      const raw = readSensorsFromConditions(this.conditions, this.liveDuration);

      const { delivered } = this.comms.transmit();
      const commState = this.comms.getState();

      if (this.comms.isFaulted()) {
        this.maybeLogCommFailure(commState.retryCount);
      }

      // If communication is down this tick, hold the previous analysis but
      // refresh the comm state so the dashboard shows the retry activity.
      if (!delivered) {
        this.latest = {
          ...this.latest,
          communication: commState,
          systemStatus: "degraded",
          currentScenario: this.currentScenario,
          conditions: this.conditions,
          disabledSensors: [...this.disabledSensors],
          sessionId: this.sessionId,
        };
        return;
      }

      // Operator-disabled sensors are skipped during validation, so their
      // fields are nulled in `cleaned` and excluded from every downstream
      // calculation, the validation/confidence summary, alerts, and the event
      // log — while every other sensor keeps working independently.
      const { cleaned, state: validation, offlineSensors } = validate(
        raw,
        this.invalidDataCount,
        this.disabledFieldKeys(),
      );
      this.invalidDataCount = validation.invalidDataCount;

      this.maybeLogValidationIssues(validation, offlineSensors);

      const fatigue = analyzeFatigue(cleaned);
      const triggers = detectCriticalTriggers(cleaned);

      const decision = this.alerts.evaluate(fatigue, triggers);
      if (decision.emitted) {
        this.logAlert(decision.emitted, fatigue, cleaned);
      }

      const sensorData = this.buildSensorReading(cleaned, validation);
      const sensorStatuses = this.buildSensorStatuses(cleaned, fatigue);
      const driverState = this.buildDriverState(fatigue, triggers, decision.activeAlert);

      this.latest = {
        systemStatus: validation.validationStatus === "error" ? "degraded" : "operational",
        sessionId: this.sessionId,
        systemMode: "simulation",
        startupTime: this.startupTime,
        currentScenario: this.currentScenario,
        conditions: this.conditions,
        disabledSensors: [...this.disabledSensors],
        sensorData,
        sensorStatuses,
        fatigue,
        validation,
        communication: commState,
        driverState,
        activeAlert: decision.activeAlert,
      };

      this.maybeLogFatigueChange(fatigue, cleaned);
      this.maybeHeartbeat(fatigue, cleaned);
    } catch (err) {
      logger.error({ err }, "Drive Aware tick failed");
    }
  }

  // ---- builders --------------------------------------------------------

  private buildSensorReading(
    cleaned: RawSensorValues,
    validation: ValidationState,
  ): SensorReading {
    const present = [
      cleaned.blinkRate,
      cleaned.eyeClosureDuration,
      cleaned.laneDeviation,
      cleaned.reactionTime,
      cleaned.steeringGripPressure,
      cleaned.steeringStability,
      cleaned.drivingDuration,
    ].filter((v) => v !== null).length;
    const confidenceScore = round(
      clamp((present / 7) * 100 - validation.errors.length * 2, 0, 100),
    );

    return {
      timestamp: nowIso(),
      drivingDuration: cleaned.drivingDuration,
      blinkRate: cleaned.blinkRate,
      eyeClosureDuration: cleaned.eyeClosureDuration,
      laneDeviation: cleaned.laneDeviation,
      reactionTime: cleaned.reactionTime,
      steeringGripPressure: cleaned.steeringGripPressure,
      steeringStability: cleaned.steeringStability,
      confidenceScore,
    };
  }

  private band(value: number): "normal" | "warning" | "high" {
    if (value <= RISK_BANDS.normalMax) return "normal";
    if (value <= RISK_BANDS.warningMax) return "warning";
    return "high";
  }

  private buildSensorStatuses(
    cleaned: RawSensorValues,
    fatigue: FatigueAnalysis,
  ): SensorStatus[] {
    const r = fatigue.sensorRisks;

    const eyeOffline =
      cleaned.blinkRate === null && cleaned.eyeClosureDuration === null;
    const gripOffline =
      cleaned.steeringGripPressure === null &&
      cleaned.steeringStability === null;

    const statuses: SensorStatus[] = [
      {
        sensorId: "driving-duration",
        sensorType: "duration",
        label: "Driving Duration",
        status: cleaned.drivingDuration === null ? "offline" : this.band(r.drivingDuration),
        valid: cleaned.drivingDuration !== null,
        display:
          cleaned.drivingDuration === null
            ? "—"
            : `${Math.round(cleaned.drivingDuration)} min`,
        classification: this.band(r.drivingDuration),
      },
      {
        sensorId: "eye-activity",
        sensorType: "vision",
        label: "Eye Activity",
        status: eyeOffline ? "offline" : this.band(r.eyeActivity),
        valid: !eyeOffline,
        display: eyeOffline
          ? "—"
          : `${cleaned.blinkRate ?? "—"} bpm · ${
              cleaned.eyeClosureDuration ?? "—"
            }s closed`,
        classification: this.band(r.eyeActivity),
      },
      {
        sensorId: "lane-deviation",
        sensorType: "position",
        label: "Lane Deviation",
        status: cleaned.laneDeviation === null ? "offline" : this.band(r.laneDeviation),
        valid: cleaned.laneDeviation !== null,
        display:
          cleaned.laneDeviation === null
            ? "—"
            : `${cleaned.laneDeviation} events`,
        classification: this.band(r.laneDeviation),
      },
      {
        sensorId: "reaction-time",
        sensorType: "response",
        label: "Reaction Time",
        status: cleaned.reactionTime === null ? "offline" : this.band(r.reactionTime),
        valid: cleaned.reactionTime !== null,
        display:
          cleaned.reactionTime === null
            ? "—"
            : `${Math.round(cleaned.reactionTime)} ms`,
        classification: this.band(r.reactionTime),
      },
      {
        sensorId: "steering-grip",
        sensorType: "haptic",
        label: "Steering Grip",
        status: gripOffline ? "offline" : this.band(r.steeringGrip),
        valid: !gripOffline,
        display: gripOffline
          ? "—"
          : `${cleaned.steeringGripPressure ?? "—"}% · ${
              cleaned.steeringStability ?? "—"
            }% stable`,
        classification: this.band(r.steeringGrip),
      },
    ];

    return statuses;
  }

  private buildDriverState(
    fatigue: FatigueAnalysis,
    triggers: CriticalTrigger[],
    activeAlert: Alert | null,
  ) {
    const isCritical =
      triggers.some((t) => t.isCritical) ||
      activeAlert?.severity === "critical" ||
      fatigue.fatigueLevel === "High Fatigue";

    let driverStatus = "Alert";
    if (fatigue.fatigueLevel === "High Fatigue") driverStatus = "Impaired";
    else if (fatigue.fatigueLevel === "Warning") driverStatus = "Fatigued";

    return {
      fatigueLevel: fatigue.fatigueLevel,
      driverStatus,
      riskScore: fatigue.fatigueScore,
      isCritical,
      lastUpdated: nowIso(),
    };
  }

  private buildInitialStatus(): SystemStatus {
    const cleaned = readSensorsFromConditions(this.conditions, this.liveDuration);
    const validation: ValidationState = {
      validationStatus: "ok",
      invalidDataCount: 0,
      lastValidationTime: nowIso(),
      errors: [],
    };
    const fatigue = analyzeFatigue(cleaned);
    return {
      systemStatus: "operational",
      sessionId: this.sessionId,
      systemMode: "simulation",
      startupTime: this.startupTime,
      currentScenario: this.currentScenario,
      conditions: this.conditions,
      disabledSensors: [...this.disabledSensors],
      sensorData: this.buildSensorReading(cleaned, validation),
      sensorStatuses: this.buildSensorStatuses(cleaned, fatigue),
      fatigue,
      validation,
      communication: this.comms.getState(),
      driverState: this.buildDriverState(fatigue, [], null),
      activeAlert: null,
    };
  }

  // ---- event logging helpers ------------------------------------------

  private logEvent(
    partial: Omit<EventRecord, "eventId" | "timestamp" | "sessionId">,
  ): void {
    appendEvent({
      eventId: randomId("evt"),
      timestamp: nowIso(),
      sessionId: this.sessionId,
      ...partial,
    });
  }

  private logAlert(
    alert: Alert,
    fatigue: FatigueAnalysis,
    cleaned: RawSensorValues,
  ): void {
    this.logEvent({
      eventType: "alert",
      eventSource: alert.source,
      eventDescription: alert.message,
      alertMessage: alert.message,
      severity: alert.severity,
      acknowledged: alert.acknowledged,
      acknowledgedAt: alert.acknowledgedAt,
      fatigueScore: fatigue.fatigueScore,
      fatigueLevel: fatigue.fatigueLevel,
      riskLevel: alert.riskLevel,
      reason: alert.reason,
      sensorRisks: fatigue.sensorRisks,
      sensorData: this.buildSensorReading(cleaned, this.latest.validation),
    });
    logger.warn(
      { severity: alert.severity, score: fatigue.fatigueScore },
      "Drive Aware alert raised",
    );
  }

  private maybeLogFatigueChange(
    fatigue: FatigueAnalysis,
    cleaned: RawSensorValues,
  ): void {
    if (fatigue.fatigueLevel !== this.lastFatigueLevel) {
      this.logEvent({
        eventType: "fatigue_change",
        eventSource: "ai-engine",
        eventDescription: `Fatigue level changed: ${this.lastFatigueLevel} → ${fatigue.fatigueLevel}`,
        fatigueScore: fatigue.fatigueScore,
        fatigueLevel: fatigue.fatigueLevel,
        reason: fatigue.reason,
        sensorRisks: fatigue.sensorRisks,
        sensorData: this.buildSensorReading(cleaned, this.latest.validation),
      });
      this.lastFatigueLevel = fatigue.fatigueLevel;
    }
  }

  private validationErrorSignature = "";
  private maybeLogValidationIssues(
    validation: ValidationState,
    offlineSensors: string[],
  ): void {
    if (validation.errors.length === 0) {
      this.validationErrorSignature = "";
      return;
    }
    const signature = validation.errors.join("|");
    if (signature === this.validationErrorSignature) return;
    this.validationErrorSignature = signature;

    const eventType = offlineSensors.length > 0 ? "sensor_failure" : "validation_error";
    this.logEvent({
      eventType,
      eventSource: "validation",
      eventDescription: validation.errors.join("; "),
    });
  }

  private lastCommRetryLogged = -1;
  private maybeLogCommFailure(retryCount: number): void {
    if (retryCount === this.lastCommRetryLogged) return;
    this.lastCommRetryLogged = retryCount;
    this.logEvent({
      eventType: "communication_failure",
      eventSource: "communication",
      eventDescription: `Communication fault — retry attempt ${retryCount}`,
    });
  }

  private maybeHeartbeat(
    fatigue: FatigueAnalysis,
    cleaned: RawSensorValues,
  ): void {
    const now = Date.now();
    if (now - this.lastHeartbeat < HEARTBEAT_INTERVAL_MS) return;
    this.lastHeartbeat = now;
    this.logEvent({
      eventType: "heartbeat",
      eventSource: "system",
      eventDescription: `Routine snapshot — ${fatigue.fatigueLevel} (${fatigue.fatigueScore})`,
      fatigueScore: fatigue.fatigueScore,
      fatigueLevel: fatigue.fatigueLevel,
      reason: fatigue.reason,
      sensorRisks: fatigue.sensorRisks,
      sensorData: this.buildSensorReading(cleaned, this.latest.validation),
    });
  }
}

export const controller = new DriveAwareController();
