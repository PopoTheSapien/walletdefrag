export interface Config {
  databaseUrl: string;
  port: number;
  /** Web origins allowed to call the API (CORS). */
  origins: string[];
  /** Keys the HMAC on sign-in codes. Must be long and secret outside development. */
  secret: string;
  /** "console" prints codes and keeps them for the dev mailbox; anything else needs a real mailer. */
  mail: "console";
  /** Behind a proxy that sets X-Forwarded-For (Cloudflare, Fly, Render). Off when the API faces clients directly. */
  trustProxy: boolean;
  dev: boolean;
}

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const dev = env.NODE_ENV !== "production";
  const secret = env.AUTH_SECRET ?? (dev ? "dev-only-secret-change-me" : "");
  if (!secret || secret.length < 32 && !dev) throw new Error("AUTH_SECRET must be set to at least 32 characters");
  return {
    databaseUrl: env.DATABASE_URL ?? "postgres://localhost/walletdefrag",
    port: Number(env.PORT ?? 8787),
    origins: (env.WEB_ORIGINS ?? "http://localhost:5173").split(",").map((s) => s.trim()).filter(Boolean),
    secret,
    mail: "console",
    trustProxy: env.TRUST_PROXY === "1",
    dev,
  };
}
