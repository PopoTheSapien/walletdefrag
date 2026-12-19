import { expect, test, type Browser, type Page } from "@playwright/test";

const API = "http://localhost:8788";
const PASSWORD = "correct horse battery";

async function codeFor(page: Page, email: string): Promise<string> {
  const r = await page.request.get(`${API}/dev/mail?to=${encodeURIComponent(email)}`);
  return ((await r.json()) as { code: string }).code;
}

async function fresh(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByTestId("project-menu").waitFor();
  return page;
}

async function addExpense(page: Page, name: string, amount: string) {
  await page.getByTestId("add-expense").click();
  await page.getByTestId("name").fill(name);
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("save").click();
}

async function signIn(page: Page, email: string, mode: "signin" | "signup") {
  await page.getByTestId("account-menu").click();
  if (mode === "signup") await page.getByRole("button", { name: "Create account" }).click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  // The defrag wait shows on every attempt.
  await expect(page.getByTestId("defrag-wait")).toBeVisible();
  await page.getByTestId("auth-code").fill(await (async () => { await page.getByTestId("auth-code").waitFor(); return codeFor(page, email); })());
  await page.getByTestId("auth-verify").click();
  await expect(page.getByTestId("sync-status")).toContainText("Synced");
  await page.keyboard.press("Escape");
}

test("a budget made before signing up follows the account to another browser, and edits flow both ways", async ({ browser }) => {
  const email = `sync-${Date.now()}@example.com`;
  const a = await fresh(browser);
  await addExpense(a, "Rent", "9500");
  await signIn(a, email, "signup");
  await expect(a.getByTestId("account-menu")).toContainText(email);

  const b = await fresh(browser);
  await signIn(b, email, "signin");
  const rows = b.getByTestId("group-expense").getByTestId("item-row");
  await expect(rows.filter({ hasText: "Rent" })).toHaveCount(1);
  // The empty starter budget made in the second browser was dropped, not uploaded.
  await b.getByTestId("project-menu").click();
  await expect(b.getByRole("option")).toHaveCount(1);
  await b.keyboard.press("Escape");

  await addExpense(b, "Groceries", "4200");
  await b.waitForTimeout(2500);
  await a.getByTestId("account-menu").click();
  await a.getByTestId("sync-now").click();
  await expect(a.getByTestId("group-expense").getByTestId("item-row").filter({ hasText: "Groceries" })).toHaveCount(1);
});

test("a wrong password still shows the wait, then says so; signing out clears the browser", async ({ browser }) => {
  const email = `wrong-${Date.now()}@example.com`;
  const page = await fresh(browser);
  await signIn(page, email, "signup");
  await page.getByTestId("account-menu").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("account-menu")).toContainText("Sign in");

  await page.getByTestId("account-menu").click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill("not the password");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("defrag-wait")).toBeVisible();
  await expect(page.getByTestId("auth-error")).toHaveText("That email and password don't match.");
});
