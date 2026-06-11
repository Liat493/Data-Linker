import { Router, type IRouter } from "express";
import {
  GetStatusResponse,
  GetEventsResponse,
  SimulateBody,
  SimulateResponse,
  SetConditionsBody,
  SetConditionsResponse,
  SetSensorEnabledBody,
  SetSensorEnabledResponse,
  AcknowledgeAlertBody,
  AcknowledgeAlertResponse,
  ResetSessionResponse,
  ClearLogResponse,
} from "@workspace/api-zod";
import { controller } from "../drive-aware/controller";
import type { ScenarioName, SimConditions } from "../drive-aware/types";

const router: IRouter = Router();

router.get("/status", (_req, res): void => {
  res.json(GetStatusResponse.parse(controller.getStatus()));
});

router.get("/events", (_req, res): void => {
  res.json(GetEventsResponse.parse(controller.getEventLog()));
});

router.post("/simulate", (req, res): void => {
  const parsed = SimulateBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid simulate body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const status = controller.setScenario(parsed.data.scenario as ScenarioName);
  res.json(SimulateResponse.parse(status));
});

router.post("/set-conditions", (req, res): void => {
  const parsed = SetConditionsBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid conditions body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const status = controller.setConditions(parsed.data as SimConditions);
  res.json(SetConditionsResponse.parse(status));
});

router.post("/set-sensor-enabled", (req, res): void => {
  const parsed = SetSensorEnabledBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid sensor toggle body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const status = controller.setSensorEnabled(
    parsed.data.sensorId,
    parsed.data.enabled,
  );
  res.json(SetSensorEnabledResponse.parse(status));
});

router.post("/acknowledge-alert", (req, res): void => {
  const parsed = AcknowledgeAlertBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid acknowledge body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const ack = controller.acknowledgeActiveAlert(parsed.data.alertId);
  if (!ack) {
    res.status(404).json({ error: "Alert not found or already cleared" });
    return;
  }
  res.json(AcknowledgeAlertResponse.parse(controller.getStatus()));
});

router.post("/reset-session", (_req, res): void => {
  const status = controller.resetSession();
  res.json(ResetSessionResponse.parse(status));
});

router.post("/clear-log", async (_req, res): Promise<void> => {
  const count = await controller.clearLog();
  res.json(ClearLogResponse.parse({ cleared: true, count }));
});

export default router;
