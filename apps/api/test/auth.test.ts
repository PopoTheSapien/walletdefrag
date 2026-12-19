import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers.ts";

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(async () => { await t.close(); });

describe("sign-up and sign-in", () => {
  it("creates an account only once the mailed code is entered, then signs in with password and code", async () => {
    const r = await t.call("POST", "/auth/signup", { email: " Ann@Example.com ", password: "correct horse battery" });
    expect(r.status).toBe(200);
    const mail = t.mailer.latestTo("ann@example.com")!;
    expect(mail.code).toMatch(/^\d{6}$/);
    const s = await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code: mail.code });
    expect(s.status).toBe(200);
    expect(s.body.email).toBe("ann@example.com");
    expect((await t.call("GET", "/auth/me", undefined, { token: s.body.token })).body.email).toBe("ann@example.com");

    const again = await t.call("POST", "/auth/signin", { email: "ann@example.com", password: "correct horse battery" });
    expect(again.status).toBe(200);
    const code = t.mailer.latestTo("ann@example.com")!.code;
    expect((await t.call("POST", "/auth/code", { challengeId: again.body.challengeId, code })).status).toBe(200);
  });

  it("refuses short passwords and a code that was already spent", async () => {
    expect((await t.call("POST", "/auth/signup", { email: "short@example.com", password: "short" })).status).toBe(400);
    const r = await t.call("POST", "/auth/signup", { email: "once@example.com", password: "correct horse battery" });
    const code = t.mailer.latestTo("once@example.com")!.code;
    expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code })).status).toBe(200);
    expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code })).status).toBe(410);
  });

  it("answers a sign-up for an existing account the same way, but no code ever works", async () => {
    const r = await t.call("POST", "/auth/signup", { email: "ann@example.com", password: "something else entirely" });
    expect(r.status).toBe(200);
    expect(r.body.challengeId).toBeTruthy();
    expect(t.mailer.latestTo("ann@example.com")!.subject).toMatch(/already have/);
    expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code: "000000" })).status).toBe(401);
  });

  it("locks an account after 5 wrong passwords, even when the right one comes next", async () => {
    await t.signUp("bob@example.com");
    for (let i = 0; i < 5; i++) expect((await t.call("POST", "/auth/signin", { email: "bob@example.com", password: "wrong password" }, { ip: `10.1.0.${i}` })).status).toBe(401);
    const locked = await t.call("POST", "/auth/signin", { email: "bob@example.com", password: "correct horse battery" }, { ip: "10.1.0.99" });
    expect(locked.status).toBe(429);
    expect(locked.body.retryAfter).toBeGreaterThan(0);
  });

  it("locks an address after 20 wrong passwords across different accounts", async () => {
    for (let i = 0; i < 20; i++) await t.call("POST", "/auth/signin", { email: `nobody${i}@example.com`, password: "guess" }, { ip: "10.2.0.1" });
    expect((await t.call("POST", "/auth/signin", { email: "ann@example.com", password: "correct horse battery" }, { ip: "10.2.0.1" })).status).toBe(429);
    expect((await t.call("POST", "/auth/signin", { email: "ann@example.com", password: "correct horse battery" }, { ip: "10.2.0.2" })).status).toBe(200);
  });

  it("kills a code after 5 wrong tries", async () => {
    await t.signUp("cat@example.com", undefined, "10.3.0.1");
    const r = await t.call("POST", "/auth/signin", { email: "cat@example.com", password: "correct horse battery" }, { ip: "10.3.0.1" });
    const code = t.mailer.latestTo("cat@example.com")!.code!;
    const wrong = code === "123456" ? "654321" : "123456";
    for (let i = 4; i >= 1; i--) expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code: wrong }, { ip: "10.3.0.1" })).body.left).toBe(i);
    expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code: wrong }, { ip: "10.3.0.1" })).status).toBe(410);
    expect((await t.call("POST", "/auth/code", { challengeId: r.body.challengeId, code }, { ip: "10.3.0.1" })).status).toBe(410);
  });

  it("locks code entry for the account after 10 wrong codes in an hour", async () => {
    await t.signUp("dan@example.com", undefined, "10.4.0.1");
    let challengeId = "";
    for (let i = 0; i < 10; i++) {
      if (i % 5 === 0) challengeId = (await t.call("POST", "/auth/signin", { email: "dan@example.com", password: "correct horse battery" }, { ip: "10.4.0.1" })).body.challengeId;
      await t.call("POST", "/auth/code", { challengeId, code: "000001" }, { ip: `10.4.1.${i}` });
    }
    const fresh = await t.call("POST", "/auth/signin", { email: "dan@example.com", password: "correct horse battery" }, { ip: "10.4.0.1" });
    const code = t.mailer.latestTo("dan@example.com")!.code;
    expect((await t.call("POST", "/auth/code", { challengeId: fresh.body.challengeId, code }, { ip: "10.4.2.1" })).status).toBe(429);
  });

  it("signs out a device", async () => {
    const token = await t.signUp("eve@example.com");
    expect((await t.call("POST", "/auth/signout", undefined, { token })).status).toBe(200);
    expect((await t.call("GET", "/auth/me", undefined, { token })).status).toBe(401);
  });
});
