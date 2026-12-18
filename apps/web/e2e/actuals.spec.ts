import { test, expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("./fixtures/statement.csv", import.meta.url));

async function freshApp(page: Page) {
  // Every test runs in a fresh browser context, so storage starts empty.
  await page.goto("/");
  await expect(page.getByTestId("project-menu")).toBeVisible();
  // The flow is the default view; these tests read the square.
  await page.getByRole("button", { name: "Square", exact: true }).click();
}

const KIND: Record<string, "income" | "expense"> = { Salary: "income", Rent: "expense", Groceries: "expense" };
async function addItem(page: Page, name: string, amount: string) {
  await page.getByTestId(`add-${KIND[name] ?? "expense"}`).click();
  await page.getByTestId("name").fill(name);
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-list")).toBeVisible();
}

test("add a transaction with an inline account; the block fills as you type", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await page.getByTestId("toggle-actuals").click();
  await page.getByTestId("txn-add").click();
  // No accounts yet: the form offers to create one in place.
  await expect(page.getByTestId("new-account")).toBeVisible();
  await page.getByTestId("account-name").fill("Cheque");
  await page.getByTestId("create-account").click();
  await expect(page.getByTestId("new-account")).toHaveCount(0);
  await page.getByTestId("txn-amount").fill("6000");
  await page.getByPlaceholder("e.g. Checkers").fill("Landlord");
  // Category suggested from the name hint ("landlord" → Housing) shows as Rent's fill, live.
  await expect(page.locator('[data-testid="block"][data-name="Rent"]')).toBeVisible();
  await expect(page.locator('[data-testid="fill"]')).toHaveCount(1, { timeout: 3000 });
  await page.getByTestId("txn-save").click();
  await expect(page.getByTestId("txn-row")).toHaveCount(1);
  await expect(page.getByTestId("summary-actual")).toContainText("out");
  await page.reload();
  await page.getByTestId("toggle-actuals").click();
  await expect(page.getByTestId("txn-row")).toHaveCount(1);
});

test("import a CSV statement, auto-categorise, and skip duplicates on re-import", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "32000");
  await addItem(page, "Rent", "11500");
  await addItem(page, "Groceries", "6000");
  await page.getByTestId("toggle-actuals").click();
  await page.getByTestId("txn-import").click();
  await page.getByTestId("account-name").fill("Cheque");
  await page.getByTestId("create-account").click();
  await page.getByTestId("import-file").setInputFiles(FIXTURE);
  await expect(page.getByTestId("import-preview")).toContainText("5 new");
  await page.getByTestId("import-go").click();
  await expect(page.getByTestId("import-result")).toContainText("Imported 5");
  await expect(page.getByTestId("txn-row")).toHaveCount(5);
  // Hints categorised the obvious ones; Uber and the rest may be left for the user.
  const setCategory = page.getByText("Set category");
  expect(await setCategory.count()).toBeLessThan(5);
  // The square shows fill on Rent and Groceries from the statement.
  await expect(page.locator('[data-testid="fill"]').first()).toBeVisible();
  // Re-import: everything is a duplicate.
  await page.getByTestId("txn-import").click();
  await page.getByTestId("import-file").setInputFiles(FIXTURE);
  await expect(page.getByTestId("import-preview")).toContainText("0 new");
  await expect(page.getByTestId("import-preview")).toContainText("5 already in this account");
  await expect(page.getByTestId("import-go")).toBeDisabled();
});

test("transaction columns all sort both ways", async ({ page }) => {
  await freshApp(page);
  await page.getByTestId("toggle-actuals").click();
  await page.getByTestId("txn-import").click();
  await page.getByTestId("account-name").fill("Cheque");
  await page.getByTestId("create-account").click();
  await page.getByTestId("import-file").setInputFiles(FIXTURE);
  await page.getByTestId("import-go").click();
  const headers = page.getByTestId("txn-list").locator("th button");
  expect(await headers.count()).toBe(5);
  for (let i = 0; i < 5; i++) {
    await headers.nth(i).click();
    const first = await headers.nth(i).getAttribute("aria-sort");
    await headers.nth(i).click();
    const second = await headers.nth(i).getAttribute("aria-sort");
    expect(new Set([first, second])).toEqual(new Set(["ascending", "descending"]));
  }
});
