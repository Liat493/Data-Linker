import { ALERT_CONFIG } from "./config";
import { nowIso, randomId } from "./utils";
import type {
  Alert,
  CriticalTrigger,
  FatigueAnalysis,
  Severity,
} from "./types";

const SEVERITY_RANK: Record<Severity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export interface AlertDecision {
  activeAlert: Alert | null;
  // A newly created or escalated alert that should be written to the event log.
  emitted: Alert | null;
}

// Derives the desired alert severity from the fatigue level and any critical
// triggers, taking the most severe of the two.
function desiredSeverity(
  fatigue: FatigueAnalysis,
  triggers: CriticalTrigger[],
): { severity: Severity | null; reason: string; source: string } {
  let severity: Severity | null = null;
  let reason = fatigue.reason;
  let source = "ai-engine";

  if (fatigue.fatigueScore >= ALERT_CONFIG.highScore) {
    severity = "high";
  } else if (fatigue.fatigueScore >= ALERT_CONFIG.warningScore) {
    severity = "medium";
  }

  // The most severe critical trigger can raise the severity further.
  const topTrigger = [...triggers].sort(
    (a, b) => SEVERITY_RANK[b.severityLevel] - SEVERITY_RANK[a.severityLevel],
  )[0];

  if (topTrigger) {
    if (
      severity === null ||
      SEVERITY_RANK[topTrigger.severityLevel] > SEVERITY_RANK[severity]
    ) {
      severity = topTrigger.severityLevel;
      reason = topTrigger.reason;
      source = `trigger:${topTrigger.triggerType}`;
    }
  }

  return { severity, reason, source };
}

function severityToRisk(severity: Severity): Severity {
  return severity;
}

export class AlertManager {
  private activeAlert: Alert | null = null;
  private lastClearedAt = 0;

  reset(): void {
    this.activeAlert = null;
    this.lastClearedAt = 0;
  }

  getActive(): Alert | null {
    return this.activeAlert;
  }

  acknowledge(alertId: string): Alert | null {
    if (this.activeAlert && this.activeAlert.alertId === alertId) {
      this.activeAlert = {
        ...this.activeAlert,
        acknowledged: true,
        acknowledgedAt: nowIso(),
      };
      return this.activeAlert;
    }
    return null;
  }

  // Evaluate the current analysis and decide whether to raise, escalate, hold
  // or clear the active alert. Returns any alert that should be logged.
  evaluate(
    fatigue: FatigueAnalysis,
    triggers: CriticalTrigger[],
  ): AlertDecision {
    const { severity, reason, source } = desiredSeverity(fatigue, triggers);
    const now = Date.now();

    // No alert-worthy condition: clear once risk subsides.
    if (severity === null) {
      if (this.activeAlert) {
        this.activeAlert = null;
        this.lastClearedAt = now;
      }
      return { activeAlert: null, emitted: null };
    }

    const isCritical = severity === "critical";
    const message = this.buildMessage(severity, reason);

    if (!this.activeAlert) {
      // Respect cooldown for non-critical alerts after a recent clear/ack.
      if (
        !isCritical &&
        now - this.lastClearedAt < ALERT_CONFIG.cooldownMs &&
        this.lastClearedAt !== 0
      ) {
        return { activeAlert: null, emitted: null };
      }
      const alert = this.create(severity, reason, source, fatigue, message);
      this.activeAlert = alert;
      return { activeAlert: alert, emitted: alert };
    }

    // An alert already exists. Escalate if severity increased; otherwise hold
    // (dedup — do not emit a new event every tick).
    if (SEVERITY_RANK[severity] > SEVERITY_RANK[this.activeAlert.severity]) {
      const escalated: Alert = {
        ...this.activeAlert,
        severity,
        riskLevel: severityToRisk(severity),
        fatigueScore: fatigue.fatigueScore,
        reason,
        source,
        message,
        timestamp: nowIso(),
        acknowledged: false,
        acknowledgedAt: null,
      };
      this.activeAlert = escalated;
      return { activeAlert: escalated, emitted: escalated };
    }

    // Same/lower severity: keep current alert, refresh the live score.
    this.activeAlert = {
      ...this.activeAlert,
      fatigueScore: fatigue.fatigueScore,
    };
    return { activeAlert: this.activeAlert, emitted: null };
  }

  private create(
    severity: Severity,
    reason: string,
    source: string,
    fatigue: FatigueAnalysis,
    message: string,
  ): Alert {
    return {
      alertId: randomId("alert"),
      message,
      severity,
      riskLevel: severityToRisk(severity),
      fatigueScore: fatigue.fatigueScore,
      reason,
      source,
      timestamp: nowIso(),
      acknowledged: false,
      acknowledgedAt: null,
    };
  }

  private buildMessage(severity: Severity, reason: string): string {
    switch (severity) {
      case "critical":
        return `CRITICAL: Driver impairment detected — ${reason}`;
      case "high":
        return `High fatigue detected — ${reason}`;
      case "medium":
        return `Fatigue warning — ${reason}`;
      default:
        return reason;
    }
  }
}
