import app from "./app";
import { logger } from "./lib/logger";
import { controller } from "./drive-aware/controller";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  controller.start().catch((startErr) => {
    logger.error({ err: startErr }, "Failed to start Drive Aware controller");
  });
});
