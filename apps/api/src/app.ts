import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { authRoutes, requireSession, sessionRoutes } from "./routes/auth.ts";
import { listRoutes } from "./routes/lists.ts";
import { syncRoutes } from "./routes/sync.ts";
import { ConsoleMailer } from "./auth/mailer.ts";
import type { AppEnv, Deps } from "./types.ts";

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.use("*", secureHeaders());
  app.use("*", cors({ origin: deps.config.origins, allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["content-type", "authorization"], maxAge: 600 }));
  app.use("*", async (c, next) => { c.set("ip", deps.ipOf(c)); await next(); });
  app.onError((err, c) => { console.error(err); return c.json({ error: "server" }, 500); });

  app.get("/health", (c) => c.json({ ok: true }));
  // Development only: the latest code mailed to an address, so the sign-in can be tried and tested without email.
  if (deps.config.dev && deps.mailer instanceof ConsoleMailer) {
    const mailer = deps.mailer;
    app.get("/dev/mail", (c) => c.json(mailer.latestTo((c.req.query("to") ?? "").trim().toLowerCase()) ?? null));
  }
  app.route("/auth", authRoutes(deps));

  // Each signed-in group carries its own session check, so it never catches other paths.
  const guarded = (routes: Hono<AppEnv>) => new Hono<AppEnv>().use("*", requireSession(deps)).route("/", routes);
  app.route("/auth", guarded(sessionRoutes(deps)));
  app.route("/sync", guarded(syncRoutes(deps)));
  app.route("/", guarded(listRoutes(deps)));

  return app;
}
