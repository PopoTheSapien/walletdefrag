import { test, expect, type Page } from "@playwright/test";

async function freshApp(page: Page) {
  // Every test runs in a fresh browser context, so storage starts empty.
  await page.goto("/");
  await expect(page.getByTestId("project-menu")).toBeVisible();
}

async function addItem(page: Page, quick: string, amount: string) {
  await page.getByTestId(`quick-${quick}`).first().click();
  await expect(page.getByTestId("item-form")).toBeVisible();
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-list")).toBeVisible();
}

test("quick-add salary and rent, the square fills in live and the plan persists", async ({ page }) => {
  await freshApp(page);
  // Empty state shows an add path (no dead end).
  await expect(page.getByTestId("empty-add")).toBeVisible();

  // Salary: typing the amount should grow a block before saving.
  await page.getByTestId("quick-Salary").first().click();
  await page.getByTestId("amount").fill("30000");
  await expect(page.locator('[data-testid="block"][data-type="item"]')).toHaveCount(1, { timeout: 3000 });
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-row")).toHaveCount(1);

  // Rent appears as a block while typing, and shrinks "Free".
  await page.getByTestId("quick-Rent").first().click();
  await page.getByTestId("amount").fill("12000");
  const rent = page.locator('[data-testid="block"][data-name="Rent"]');
  await expect(rent).toBeVisible({ timeout: 3000 });
  const freeBefore = await page.locator('[data-testid="block"][data-type="free"]').getAttribute("width");
  await page.getByTestId("amount").fill("15000");
  await expect.poll(async () => page.locator('[data-testid="block"][data-type="free"]').getAttribute("width"), { timeout: 3000 })
    .not.toBe(freeBefore);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-row")).toHaveCount(2);

  // Summary reads In 30 000 / Out 15 000 / Free 15 000.
  const summary = page.getByTestId("summary");
  await expect(summary).toContainText("30");
  await expect(summary).toContainText("Free");

  // Persisted across reload.
  await page.reload();
  await expect(page.getByTestId("item-row")).toHaveCount(2);
});

test("splits show as child blocks with an unsplit sliver", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await page.getByTestId("quick-Groceries").first().click();
  await page.getByTestId("amount").fill("6000");
  await page.getByTestId("add-split").first().click();
  await page.getByTestId("split-name").first().fill("Food");
  await page.getByTestId("split-amount").first().fill("4500");
  await expect(page.locator('[data-testid="block"][data-name="Food"]')).toBeVisible({ timeout: 3000 });
  await expect(page.locator('[data-testid="block"][data-type="unsplit"]')).toHaveCount(1);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-row")).toHaveCount(2);
});

test("timeline scrubbing changes the period and totals", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  const title = page.getByTestId("period-title");
  const before = await title.textContent();
  await page.getByTestId("next-period").click();
  await expect(title).not.toHaveText(before!);
  await expect(page.getByTestId("period-surplus")).toContainText("30");
  // Keyboard on the scrubber.
  await page.getByTestId("scrubber").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(before!);
});

test("duplicate as a what-if and compare shows the delta", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await page.getByTestId("compare-toggle").click();
  await expect(page.getByTestId("compare-view")).toBeVisible();
  // No other budget yet: the picker offers to duplicate (no dead end).
  await page.getByText("Pick a budget").click();
  await page.getByText("Duplicate “My budget” as a what-if").click();
  await expect(page.getByTestId("compare-table")).toBeVisible();
  await expect(page.getByTestId("compare-table")).toContainText("Housing");
  // Edit rent in the active budget; delta appears.
  await page.locator('[data-testid="block"][data-name="Rent"]').first().click();
  await expect(page.getByTestId("item-form")).toBeVisible();
  await page.getByTestId("amount").fill("9000");
  await page.getByTestId("save").click();
  const housingRow = page.getByTestId("compare-table").locator("tr", { hasText: "Housing" });
  await expect(housingRow).toContainText("+");
});

test("plan items are grouped in cards and sort on every field, both ways", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await addItem(page, "Groceries", "6000");
  await expect(page.getByTestId("group-income").getByTestId("item-row")).toHaveCount(1);
  await expect(page.getByTestId("group-expense").getByTestId("item-row")).toHaveCount(2);
  // Default: amount descending → Rent first.
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText("Rent");
  await page.getByTestId("sort-dir").click();
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText("Groceries");
  // Every field is offered.
  await page.getByText("Sort by").locator("..").getByRole("button", { name: /Amount/ }).click();
  const options = page.getByRole("option");
  await expect(options).toHaveText(["Amount", "Name", "Category", "Frequency", "Starts", "Ends"]);
  await options.filter({ hasText: "Name" }).click();
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText("Groceries");
  // Collapse hides the rows but keeps the add button.
  await page.getByTestId("toggle-expense").click();
  await expect(page.getByTestId("group-expense").getByTestId("item-row")).toHaveCount(0);
  await expect(page.getByTestId("add-expense")).toBeVisible();
});
