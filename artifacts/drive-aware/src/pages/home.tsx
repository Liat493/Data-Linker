import React, { useMemo } from "react";
import { 
  useGetStatus, 
  useGetEvents, 
  useSimulate, 
  useAcknowledgeAlert, 
  useResetSession, 
  useClearLog,
  getGetStatusQueryKey,
  getGetEventsQueryKey,
  SimulationInputScenario
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertTriangle, CheckCircle, Activity, Wifi, WifiOff, RefreshCw, XCircle, AlertOctagon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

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

  const simulateMut = useSimulate();
  const ackMut = useAcknowledgeAlert();
  const resetMut = useResetSession();
  const clearMut = useClearLog();

  const handleSimulate = (scenario: SimulationInputScenario) => {
    simulateMut.mutate({ data: { scenario } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStatusQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetEventsQueryKey() });
        toast({ title: "Scenario Triggered", description: scenario });
      }
    });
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
            const isAlert = sensor.status === "high" || sensor.status === "offline";
            const isWarn = sensor.status === "warning";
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
              <Card key={sensor.sensorId} className={`flex flex-col border ${
                isAlert ? 'border-destructive/50 bg-destructive/5' :
                isWarn ? 'border-orange-500/50 bg-orange-500/5' :
                'border-border'
              }`}>
                <CardHeader className="pb-2">
                  <div className="flex justify-between items-start">
                    <CardTitle className="text-sm text-muted-foreground font-mono uppercase">{sensor.label}</CardTitle>
                    <div className={`w-2 h-2 rounded-full ${isAlert ? 'bg-destructive' : isWarn ? 'bg-orange-500' : 'bg-emerald-500'}`} />
                  </div>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-end">
                  <div className="text-2xl font-mono font-bold">{sensor.display}</div>
                  <div className="flex justify-between items-center mt-2">
                    <span className="text-xs uppercase text-muted-foreground">{sensor.classification}</span>
                    <span className="text-xs font-mono opacity-50">RISK: {Math.round(riskValue)}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* SIMULATION CONTROLS */}
        <Card className="col-span-1 lg:col-span-1">
          <CardHeader>
            <CardTitle className="font-mono text-sm uppercase tracking-wider">Simulation Sandbox</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {Object.values(SimulationInputScenario).map(sc => (
                <Button 
                  key={sc} 
                  variant="outline" 
                  size="sm" 
                  className="text-xs font-mono justify-start text-left h-auto py-2"
                  onClick={() => handleSimulate(sc)}
                >
                  {sc.replace(/-/g, ' ')}
                </Button>
              ))}
            </div>
            <div className="flex gap-2 pt-4 border-t border-border">
              <Button variant="secondary" className="flex-1 font-mono text-xs" onClick={handleReset}>
                <RefreshCw className="w-3 h-3 mr-2" /> RESET
              </Button>
              <Button variant="destructive" className="flex-1 font-mono text-xs" onClick={handleClearLog}>
                <XCircle className="w-3 h-3 mr-2" /> CLEAR LOG
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* EVENT HISTORY */}
        <Card className="col-span-1 lg:col-span-2 flex flex-col">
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
