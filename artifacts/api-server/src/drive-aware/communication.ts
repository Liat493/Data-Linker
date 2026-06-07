import { nowIso } from "./utils";
import type { CommunicationState } from "./types";

// Simulated communication layer between the (virtual) vehicle bus and the
// analysis backend. When a communication fault is active it transitions to
// "retrying" and increments a retry counter, automatically recovering after a
// few attempts so the system demonstrates resilience.

export class CommunicationLayer {
  private retryCount = 0;
  private messageCount = 0;
  private lastMessageTime = nowIso();
  private connectionStatus: CommunicationState["connectionStatus"] = "online";
  private faultTicksRemaining = 0;
  private heldFault = false;

  reset(): void {
    this.retryCount = 0;
    this.messageCount = 0;
    this.lastMessageTime = nowIso();
    this.connectionStatus = "online";
    this.faultTicksRemaining = 0;
    this.heldFault = false;
  }

  // Inject a transient communication fault lasting a few ticks.
  injectFault(ticks = 3): void {
    this.faultTicksRemaining = ticks;
    this.connectionStatus = "retrying";
  }

  // Hold (or release) a persistent communication fault. Used by the
  // communication-failure condition toggle: while active the link stays down.
  holdFault(active: boolean): void {
    this.heldFault = active;
    if (active) {
      this.connectionStatus = "offline";
    } else {
      this.faultTicksRemaining = 0;
      this.connectionStatus = "online";
    }
  }

  // Attempt to transmit a message for this tick. Returns whether data was
  // successfully delivered to the analysis engine.
  transmit(): { delivered: boolean; justRecovered: boolean } {
    if (this.heldFault) {
      this.retryCount += 1;
      this.connectionStatus = "offline";
      return { delivered: false, justRecovered: false };
    }

    if (this.faultTicksRemaining > 0) {
      this.faultTicksRemaining -= 1;
      this.retryCount += 1;
      this.connectionStatus =
        this.faultTicksRemaining > 0 ? "retrying" : "online";
      const justRecovered = this.faultTicksRemaining === 0;
      if (justRecovered) {
        this.messageCount += 1;
        this.lastMessageTime = nowIso();
      }
      return { delivered: justRecovered, justRecovered };
    }

    this.connectionStatus = "online";
    this.messageCount += 1;
    this.lastMessageTime = nowIso();
    return { delivered: true, justRecovered: false };
  }

  isFaulted(): boolean {
    return this.faultTicksRemaining > 0 || this.heldFault;
  }

  getState(): CommunicationState {
    return {
      connectionStatus: this.connectionStatus,
      retryCount: this.retryCount,
      messageCount: this.messageCount,
      lastMessageTime: this.lastMessageTime,
    };
  }
}
