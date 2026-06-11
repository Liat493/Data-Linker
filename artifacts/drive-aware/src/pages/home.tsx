import React from "react";
import {
  useGetStatus,
  useGetEvents,
  useAcknowledgeAlert,
  useResetSession,
  useClearLog,
  useSetConditions,
  useSetSensorEnabled,
  SensorToggleInputSensorId,
  getGetStatusQueryKey,
  getGetEventsQueryKey,
  SimConditionsDrivingDuration,
  SimConditionsEyeActivity,
  SimConditionsReactionTime,
  SimConditionsSteeringGrip,
  type SimConditions,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle, Activity, Wifi, WifiOff, RefreshCw, XCircle, AlertOctagon, Minus, Plus, Zap } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type Risk = "low" | "medium" | "high";

const DEFAULT_CONDITIONS: SimConditions = {
  drivingDuration: SimConditionsDrivingDuration.normal,
  eyeActivity: SimConditionsEyeActivity.normal,
  laneDeviationCount: 0,
  reactionTime: SimConditionsReactionTime.normal,
  steeringGrip: SimConditionsSteeringGrip.strong,
  sensorFailure: false,
  invalidData: false,
  communicationFailure: false,
};

const HIGH_FATIGUE_CONDITIONS: SimConditions = {
  drivingDuration: SimConditionsDrivingDuration.extended,
  eyeActivity: SimConditionsEyeActivity["long-closure"],
  laneDeviationCount: 5,
  reactionTime: SimConditionsReactionTime["very-slow"],
  steeringGrip: SimConditionsSteeringGrip.weak,
  sensorFailure: false,
  invalidData: false,
  communicationFailure: false,
};

type Opt<T> = { value: T; label: string; risk: Risk };

const DRIVING_OPTS: Opt<SimConditions["drivingDuration"]>[] = [
  { value: SimConditionsDrivingDuration.normal, label: "Normal", risk: "low" },
  { value: SimConditionsDrivingDuration.long, label: "Long", risk: "medium" },
  { value: SimConditionsDrivingDuration.extended, label: "Extended", risk: "high" },
];

const EYE_OPTS: Opt<SimConditions["eyeActivity"]>[] = [
  { value: SimConditionsEyeActivity.normal, label: "Normal", risk: "low" },
  { value: SimConditionsEyeActivity["abnormal-blink"], label: "Abnormal Blink", risk: "medium" },
  { value: SimConditionsEyeActivity["long-closure"], label: "Long Eye Closure", risk: "high" },
];

const REACTION_OPTS: Opt<SimConditions["reactionTime"]>[] = [
  { value: SimConditionsReactionTime.normal, label: "Normal", risk: "low" },
  { value: SimConditionsReactionTime.delayed, label: "Delayed", risk: "medium" },
  { value: SimConditionsReactionTime["very-slow"], label: "Very Slow", risk: "high" },
];

const GRIP_OPTS: Opt<SimConditions["steeringGrip"]>[] = [
  { value: SimConditionsSteeringGrip.strong, label: "Strong", risk: "low" },
  { value: SimConditionsSteeringGrip.normal, label: "Normal", risk: "medium" },
  { value: SimConditionsSteeringGrip.weak, label: "Weak", risk: "high" },
];

function laneRisk(count: number): Risk {
  if (count >= 3) return "high";
  if (count >= 1) return "medium";
  return "low";
}

const RISK_LABEL: Record<Risk, string> = { low: "SAFE", medium: "WARNING", high: "DANGER" };

const RISK_SELECTED: Record<Risk, string> = {
  low: "border-emerald-500 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.18)]",
  medium: "border-orange-500 bg-orange-500/15 text-orange-300 shadow-[0_0_16px_rgba(249,115,22,0.18)]",
  high: "border-destructive bg-destructive/15 text-destructive shadow-[0_0_16px_rgba(220,38,38,0.2)]",
};

const RISK_DOT: Record<Risk, string> = {
  low: "bg-emerald-500",
  medium: "bg-orange-500",
  high: "bg-destructive",
};

const RISK_TEXT: Record<Risk, string> = {
  low: "text-emerald-400",
  medium: "text-orange-400",
  high: "text-destructive",
};

function labelFor<T extends string | number>(opts: Opt<T>[], value: T): string {
  return opts.find((o) => o.value === value)?.label ?? String(value);
}

function riskFor<T extends string | number>(opts: Opt<T>[], value: T): Risk {
  return opts.find((o) => o.value === value)?.risk ?? "low";
}

function ControlGroup<T extends string | number>({
  label,
  options,
  selected,
  onSelect,
  disabled,
}: {
  label: string;
  options: Opt<T>[];
  selected: T;
  onSelect: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2 block">{label}</span>
      <div className="grid grid-cols-3 gap-2">
        {options.map((opt) => {
          const isSelected = opt.value === selected;
          return (
            <button
              key={String(opt.value)}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(opt.value)}
              className={`relative rounded-md border px-2 py-3 text-xs font-mono font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                isSelected
                  ? RISK_SELECTED[opt.risk]
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${isSelected ? RISK_DOT[opt.risk] : "bg-muted-foreground/30"}`} />
              <span className="block leading-tight">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        checked ? "bg-emerald-500" : "bg-muted-foreground/40"
      }`}
    >
      <span
        className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-3.5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function ConditionRow({ label, value, risk }: { label: string; value: string; risk: Risk }) {
  return (
    <div className={`flex items-center justify-between rounded-md border px-3 py-2 ${RISK_SELECTED[risk]}`}>
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-2 h-2 rounded-full shrink-0 ${RISK_DOT[risk]}`} />
        <span className="text-[11px] font-mono uppercase tracking-wide opacity-80 truncate">{label}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs font-mono font-bold">{value}</span>
        <span className="text-[9px] font-mono font-bold uppercase opacity-70">{RISK_LABEL[risk]}</span>
      </div>
    </div>
  );
}

export default function Home() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: status, isLoading: statusLoading } = useGetStatus({
    query: {
      refetchInterval: 1000,
      queryKey: getGetStatusQueryKey(),
    }
  });

  const { data: events, isLoading: eventsLoading } = useGetEvents({
    query: {
      refetchInterval: 5000,
      queryKey: getGetEventsQueryKey(),
    }
  });

  const ackMut = useAcknowledgeAlert();
  const resetMut = useResetSession();
  const clearMut = useClearLog();
  const setConditionsMut = useSetConditions();
  const setSensorEnabledMut = useSetSensorEnabled();

  const disabledSensors = status?.disabledSensors ?? [];

  // Toggle a single sensor ON/OFF. Each toggle is independent — only the
  // targeted sensor changes; all other sensors keep running.
  const toggleSensor = (sensorId: string, enabled: boolean) => {
    setSensorEnabledMut.mutate(
      { data: { sensorId: sensorId as SensorToggleInputSensorId, enabled } },
      {
        onSuccess: (response) => {
          queryClient.setQueryData(getGetStatusQueryKey(), response);
          queryClient.invalidateQueries({ queryKey: getGetStatusQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
        },
      },
    );
  };

  const applyConditions = (conditions: SimConditions, toastMsg?: string) => {
    setConditionsMut.mutate({ data: conditions }, {
      onSuccess: (response) => {
        queryClient.setQueryData(getGetStatusQueryKey(), response);
        queryClient.invalidateQueries({ queryKey: getGetStatusQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
        if (toastMsg) toast({ title: toastMsg });
      }
    });
  };

  // Change a single field while preserving all other live conditions.
  const setCondition = <K extends keyof SimConditions>(key: K, value: SimConditions[K]) => {
    const current = status?.conditions ?? DEFAULT_CONDITIONS;
    applyConditions({ ...current, [key]: value });
  };

  const handleAcknowledge = (alertId: string) => {
    ackMut.mutate({ data: { alertId } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStatusQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
      }
    });
  };

  const handleReset = () => {
    resetMut.mutate(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStatusQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
        toast({ title: "Session Reset" });
      }
    });
  };

  const handleClearLog = () => {
    if (confirm("Are you sure you want to clear the event log?")) {
      clearMut.mutate(undefined, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
          toast({ title: "Log Cleared" });
        }
      });
    }
  };

  if (statusLoading && !status) {
    return <div className="min-h-screen flex items-center justify-center text-primary">INITIALIZING INSTRUMENTS...</div>;
  }

  const conditions: SimConditions = status?.conditions ?? DEFAULT_CONDITIONS;
  const busy = setConditionsMut.isPending || resetMut.isPending;

  const fatigueLevel = status?.fatigue?.fatigueLevel || "Normal";
  const isHighFatigue = fatigueLevel === "High Fatigue";
  const isWarning = fatigueLevel === "Warning";

  return (
    <div className={`min-h-screen p-4 flex flex-col gap-4 transition-colors duration-500 ${isHighFatigue ? 'bg-red-950/20' : isWarning ? 'bg-orange-950/20' : 'bg-background'}`}>
      
      {/* HEADER / HEALTH STRIP */}
      <header className="flex items-center justify-between bg-card border-card-border border rounded-lg p-3">
        <div className="flex items-center gap-3">
          <Activity className="text-primary w-6 h-6" />
          <h1 className="text-xl font-bold font-mono tracking-wider">DRIVE AWARE</h1>
          <Badge variant="outline" className="font-mono">{status?.sessionId?.substring(0,8)}</Badge>
        </div>
        <div className="flex items-center gap-4 text-sm font-mono">
          <div className="flex items-center gap-2">
            {status?.communication?.connectionStatus === "online" ? (
              <Wifi className="w-4 h-4 text-emerald-400" />
            ) : (
              <WifiOff className="w-4 h-4 text-destructive" />
            )}
            <span className="uppercase text-muted-foreground">{status?.communication?.connectionStatus}</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle className={`w-4 h-4 ${status?.validation?.validationStatus === "ok" ? "text-emerald-400" : "text-destructive"}`} />
            <span className="uppercase text-muted-foreground">SYS {status?.validation?.validationStatus}</span>
          </div>
          <span className="text-muted-foreground">MODE: {status?.systemMode?.toUpperCase()}</span>
        </div>
      </header>

      {/* ACTIVE ALERT */}
      {status?.activeAlert && !status.activeAlert.acknowledged && (
        <div className={`border rounded-lg p-4 flex items-center justify-between animate-in fade-in slide-in-from-top-2 ${
          status.activeAlert.severity === 'critical' || status.activeAlert.severity === 'high' 
            ? 'bg-destructive/10 border-destructive text-destructive-foreground' 
            : 'bg-orange-500/10 border-orange-500 text-orange-200'
        }`}>
          <div className="flex items-center gap-3">
            <AlertOctagon className={`w-8 h-8 ${status.activeAlert.severity === 'critical' ? 'text-destructive' : 'text-orange-500'} animate-pulse`} />
            <div>
              <div className="font-bold uppercase tracking-wider text-lg">ACTIVE ALERT: {status.activeAlert.severity}</div>
              <div className="text-sm opacity-90">{status.activeAlert.message}</div>
            </div>
          </div>
          <Button 
            variant="outline" 
            className="border-current hover:bg-current hover:text-background"
            onClick={() => handleAcknowledge(status.activeAlert!.alertId)}
            disabled={ackMut.isPending}
          >
            ACKNOWLEDGE
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1">
        
        {/* CENTERPIECE: FATIGUE OVERVIEW */}
        <Card className={`col-span-1 lg:col-span-1 flex flex-col justify-center items-center p-8 border-2 transition-all duration-500 ${
          isHighFatigue ? 'border-destructive shadow-[0_0_30px_rgba(220,38,38,0.2)]' : 
          isWarning ? 'border-orange-500 shadow-[0_0_30px_rgba(249,115,22,0.1)]' : 
          'border-primary/20'
        }`}>
          <div className="text-center space-y-4">
            <h2 className="text-sm uppercase tracking-widest text-muted-foreground font-mono">Driver Fatigue Risk</h2>
            <div className={`text-8xl font-black tabular-nums tracking-tighter ${
              isHighFatigue ? 'text-destructive' : 
              isWarning ? 'text-orange-500' : 
              'text-primary'
            }`}>
              {Math.round(status?.fatigue?.fatigueScore || 0)}
            </div>
            <div className={`text-2xl uppercase font-bold tracking-widest ${
              isHighFatigue ? 'text-destructive' : 
              isWarning ? 'text-orange-500' : 
              'text-primary'
            }`}>
              {fatigueLevel}
            </div>
            <p className="text-sm text-muted-foreground font-mono max-w-[250px] mx-auto">
              {status?.fatigue?.reason || "Conditions nominal"}
            </p>
          </div>
        </Card>

        {/* SENSOR GRID */}
        <div className="col-span-1 lg:col-span-2 grid grid-cols-2 md:grid-cols-3 gap-4">
          {status?.sensorStatuses?.map((sensor) => {
            const isDisabled = disabledSensors.includes(sensor.sensorId);
            const isAlert = !isDisabled && (sensor.status === "high" || sensor.status === "offline");
            const isWarn = !isDisabled && sensor.status === "warning";
            const riskKeyBySensorId: Record<string, keyof typeof status.fatigue.sensorRisks> = {
              "driving-duration": "drivingDuration",
              "eye-activity": "eyeActivity",
              "lane-deviation": "laneDeviation",
              "reaction-time": "reactionTime",
              "steering-grip": "steeringGrip",
            };
            const riskKey = riskKeyBySensorId[sensor.sensorId];
            const riskValue = riskKey ? status?.fatigue?.sensorRisks?.[riskKey] ?? 0 : 0;

            return (
              <Card key={sensor.sensorId} className={`flex flex-col border transition-opacity ${
                isDisabled ? 'border-border bg-muted/30 opacity-50' :
                isAlert ? 'border-destructive/50 bg-destructive/5' :
                isWarn ? 'border-orange-500/50 bg-orange-500/5' :
                'border-border'
              }`}>
                <CardHeader className="pb-2">
                  <div className="flex justify-between items-start gap-2">
                    <CardTitle className="text-sm text-muted-foreground font-mono uppercase">{sensor.label}</CardTitle>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className={`w-2 h-2 rounded-full ${
                        isDisabled ? 'bg-muted-foreground/40' :
                        isAlert ? 'bg-destructive' : isWarn ? 'bg-orange-500' : 'bg-emerald-500'
                      }`} />
                      <ToggleSwitch
                        checked={!isDisabled}
                        onChange={(on) => toggleSensor(sensor.sensorId, on)}
                        label={`${sensor.label} power`}
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-end">
                  <div className="text-2xl font-mono font-bold">{sensor.display}</div>
                  <div className="flex justify-between items-center mt-2">
                    <span className="text-xs uppercase text-muted-foreground">
                      {isDisabled ? "Disabled" : sensor.classification}
                    </span>
                    <span className="text-xs font-mono opacity-50">
                      {isDisabled ? "OFFLINE" : `RISK: ${Math.round(riskValue)}`}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* SIMULATION SANDBOX — INDEPENDENT CONDITION CONTROLS */}
        <Card className="col-span-1 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-mono text-sm uppercase tracking-wider">Simulation Sandbox</CardTitle>
            <span className="text-[11px] font-mono text-muted-foreground">ADJUST CONDITIONS INDEPENDENTLY</span>
          </CardHeader>
          <CardContent className="space-y-5">
            <ControlGroup
              label="Driving Duration"
              options={DRIVING_OPTS}
              selected={conditions.drivingDuration}
              onSelect={(v) => setCondition("drivingDuration", v)}
              disabled={busy}
            />
            <ControlGroup
              label="Eye Activity"
              options={EYE_OPTS}
              selected={conditions.eyeActivity}
              onSelect={(v) => setCondition("eyeActivity", v)}
              disabled={busy}
            />
            <ControlGroup
              label="Reaction Time"
              options={REACTION_OPTS}
              selected={conditions.reactionTime}
              onSelect={(v) => setCondition("reactionTime", v)}
              disabled={busy}
            />
            <ControlGroup
              label="Steering Grip"
              options={GRIP_OPTS}
              selected={conditions.steeringGrip}
              onSelect={(v) => setCondition("steeringGrip", v)}
              disabled={busy}
            />

            {/* LANE DEVIATION STEPPER */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Lane Deviation Events</span>
                <span className={`text-[10px] font-mono font-bold uppercase ${RISK_TEXT[laneRisk(conditions.laneDeviationCount)]}`}>
                  {RISK_LABEL[laneRisk(conditions.laneDeviationCount)]}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  disabled={busy || conditions.laneDeviationCount <= 0}
                  onClick={() => setCondition("laneDeviationCount", Math.max(0, conditions.laneDeviationCount - 1))}
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <div className="flex-1">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={conditions.laneDeviationCount}
                    disabled={busy}
                    onChange={(e) => setCondition("laneDeviationCount", Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                  />
                  <div className="flex justify-between text-[9px] font-mono text-muted-foreground/60 mt-1">
                    <span>0</span><span>5</span><span>10</span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  disabled={busy || conditions.laneDeviationCount >= 10}
                  onClick={() => setCondition("laneDeviationCount", Math.min(10, conditions.laneDeviationCount + 1))}
                >
                  <Plus className="w-4 h-4" />
                </Button>
                <div className={`h-10 w-12 shrink-0 rounded-md border flex items-center justify-center font-mono text-lg font-bold ${RISK_SELECTED[laneRisk(conditions.laneDeviationCount)]}`}>
                  {conditions.laneDeviationCount}
                </div>
              </div>
            </div>

            {/* GLOBAL ACTIONS */}
            <div className="flex flex-wrap gap-2 pt-4 border-t border-border">
              <Button variant="secondary" className="flex-1 min-w-[130px] font-mono text-xs h-10" onClick={handleReset} disabled={busy}>
                <RefreshCw className="w-3.5 h-3.5 mr-2" /> RESET TO NORMAL
              </Button>
              <Button
                className="flex-1 min-w-[130px] font-mono text-xs h-10 bg-destructive/90 hover:bg-destructive text-destructive-foreground"
                onClick={() => applyConditions(HIGH_FATIGUE_CONDITIONS, "High Fatigue Scenario")}
                disabled={busy}
              >
                <Zap className="w-3.5 h-3.5 mr-2" /> HIGH FATIGUE SCENARIO
              </Button>
              <Button variant="outline" className="flex-1 min-w-[130px] font-mono text-xs h-10" onClick={handleClearLog} disabled={busy}>
                <XCircle className="w-3.5 h-3.5 mr-2" /> CLEAR LOG
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* CURRENT ACTIVE CONDITIONS */}
        <Card className="col-span-1 lg:col-span-1 flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="font-mono text-sm uppercase tracking-wider">Current Active Conditions</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 space-y-2">
            <ConditionRow label="Driving Duration" value={labelFor(DRIVING_OPTS, conditions.drivingDuration)} risk={riskFor(DRIVING_OPTS, conditions.drivingDuration)} />
            <ConditionRow label="Eye Activity" value={labelFor(EYE_OPTS, conditions.eyeActivity)} risk={riskFor(EYE_OPTS, conditions.eyeActivity)} />
            <ConditionRow label="Reaction Time" value={labelFor(REACTION_OPTS, conditions.reactionTime)} risk={riskFor(REACTION_OPTS, conditions.reactionTime)} />
            <ConditionRow label="Steering Grip" value={labelFor(GRIP_OPTS, conditions.steeringGrip)} risk={riskFor(GRIP_OPTS, conditions.steeringGrip)} />
            <ConditionRow label="Lane Deviation" value={`${conditions.laneDeviationCount} event${conditions.laneDeviationCount === 1 ? "" : "s"}`} risk={laneRisk(conditions.laneDeviationCount)} />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {/* EVENT HISTORY */}
        <Card className="col-span-1 flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-mono text-sm uppercase tracking-wider">Event Log</CardTitle>
            <Button variant="ghost" size="icon" onClick={() => queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() })}>
              <RefreshCw className="w-4 h-4 text-muted-foreground" />
            </Button>
          </CardHeader>
          <CardContent className="flex-1 p-0">
            <ScrollArea className="h-[300px] w-full rounded-md border-t border-border">
              <div className="p-4 space-y-2">
                {events?.map(event => (
                  <div key={event.eventId} className="text-sm font-mono flex items-start gap-4 p-2 rounded hover:bg-muted/50 border-b border-border/50 last:border-0">
                    <div className="text-muted-foreground whitespace-nowrap opacity-50">
                      {new Date(event.timestamp).toLocaleTimeString()}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${event.severity === 'critical' ? 'text-destructive' : event.severity === 'high' ? 'text-orange-500' : 'text-primary'}`}>
                          {event.eventType}
                        </span>
                        {event.fatigueScore && (
                          <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">
                            SCORE: {Math.round(event.fatigueScore)}
                          </Badge>
                        )}
                      </div>
                      <div className="text-muted-foreground text-xs mt-1">{event.eventDescription}</div>
                    </div>
                  </div>
                ))}
                {(!events || events.length === 0) && (
                  <div className="text-center text-muted-foreground py-8 font-mono text-sm">NO EVENTS RECORDED</div>
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

    </div>
  );
}
