import { env } from "./config/env.js";
import { buildApp } from "./app.js";

async function startServer(): Promise<void> {
  const app = await buildApp();

  const shutdown = async (signal: string, exitCode: number) => {
    app.log.info({ signal }, "Shutting down server");

    const forcedExitTimer = setTimeout(() => {
      app.log.error("Forcing shutdown after timeout");
      process.exit(exitCode);
    }, 10_000);

    forcedExitTimer.unref();

    try {
      await app.close();
      process.exit(exitCode);
    } catch (error) {
      app.log.error({ err: error }, "Failed to shut down cleanly");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT", 0);
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM", 0);
  });

  process.on("uncaughtException", (error) => {
    app.log.fatal({ err: error }, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });

  process.on("unhandledRejection", (reason) => {
    app.log.fatal({ err: reason }, "Unhandled rejection");
    void shutdown("unhandledRejection", 1);
  });

  try {
    const address = await app.listen({
      host: env.HOST,
      port: env.PORT,
    });

    app.log.info({ address }, "API server listening");
  } catch (error) {
    app.log.fatal({ err: error }, "Failed to start API server");
    process.exit(1);
  }
}

void startServer();
