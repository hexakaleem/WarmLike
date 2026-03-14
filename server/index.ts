import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { Pool } from "pg";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { startScheduler } from "./services/campaign-scheduler.service";
import { globalAuthMiddleware } from "./middleware/auth";
import { subscriptionBasedRateLimit } from "./middleware/rate-limit";
import { errorLogger } from "./middleware/error-logger";
import { databaseUrl } from "./db";


const app = express();

// Session configuration
declare module 'express-session' {
  interface SessionData {
    userId: string;
    isAdmin: boolean;
    connectingAsAdmin?: boolean;
  }
}

// Validate required environment variables
if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET environment variable is required");
}

// Trust proxy for secure cookies behind reverse proxy (production)
app.set("trust proxy", 1);

const PgSession = connectPgSimple(session);
const pgPool = new Pool({
  connectionString: databaseUrl,
});

app.use(
  session({
    store: new PgSession({
      pool: pgPool,
      tableName: "sessions",
      createTableIfMissing: false,
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  })
);


declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown
  }
}
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: false }));

// SECURITY: Global authentication middleware
// Protects all /api/* routes except public endpoints
app.use(globalAuthMiddleware);

// SECURITY: Subscription-tier-based rate limiting
// Prevents DDoS attacks and API abuse
app.use('/api', subscriptionBasedRateLimit);

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  // Centralized error logging & response handler
  // This records the error to the audit log and responds to the client.
  app.use(errorLogger);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  const listenOptions: { port: number; host: string; reusePort?: boolean } = {
    port,
    host: "0.0.0.0", // Always bind to 0.0.0.0 to ensure external access (e.g. Docker, EB, EC2)
  };

  // `reusePort` is not supported on Windows and can cause ENOTSUP errors.
  if (process.platform !== "win32") {
    listenOptions.reusePort = true;
  }

  server.listen(listenOptions, async () => {
    log(`Server listening on ${listenOptions.host}:${port}`);
    // Start the campaign scheduler
    startScheduler();
  });
})();
