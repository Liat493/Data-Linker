import { Router, type IRouter } from "express";
import healthRouter from "./health";
import driveAwareRouter from "./driveaware";

const router: IRouter = Router();

router.use(healthRouter);
router.use(driveAwareRouter);

export default router;
