import { test, expect, type Page } from "@playwright/test";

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
  await expect(page.getByTestId("item-form")).toBeVisible();
  await page.getByTestId("name").fill(name);
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-list")).toBeVisible();
}

test("quick-add salary and rent, the square fills in live and the plan persists", async ({ page }) => {
  await freshApp(page);
  // Empty state shows an add path (no dead end).
  await expect(page.getByTestId("empty-add")).toBeVisible();

  // Salary: typing the amount should grow a block before saving.
  await page.getByTestId("add-income").click();
  await page.getByTestId("name").fill("Salary");
  await page.getByTestId("amount").fill("30000");
  await expect(page.locator('[data-testid="block"][data-type="item"]')).toHaveCount(1, { timeout: 3000 });
  await page.getByTestId("save").click();
  await expect(page.getByTestId("item-row")).toHaveCount(1);

  // Rent appears as a block while typing, and shrinks "Free".
  await page.getByTestId("add-expense").click();
  await page.getByTestId("name").fill("Rent");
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
  await expect(summary).toContainText("free");

  // Persisted across reload.
  await page.reload();
  await expect(page.getByTestId("item-row")).toHaveCount(2);
});

test("splits show as child blocks with an unsplit sliver", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await page.getByTestId("add-expense").click();
  await page.getByTestId("name").fill("Groceries");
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
  await page.getByTestId("filmstrip").focus();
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

test("plan items are grouped in cards, edit in place, and the cards collapse", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await addItem(page, "Groceries", "6000");
  await expect(page.getByTestId("group-income").getByTestId("item-row")).toHaveCount(1);
  await expect(page.getByTestId("group-expense").getByTestId("item-row")).toHaveCount(2);
  // Largest first → Rent before Groceries.
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText("Rent");
  // Clicking a row opens the editor in place, inside the same card; the other rows stay put.
  await page.getByTestId("group-expense").getByTestId("item-row").filter({ hasText: "Groceries" }).getByTestId("item-edit").click();
  await expect(page.getByTestId("group-expense").getByTestId("item-form")).toBeVisible();
  await expect(page.getByTestId("group-expense").getByTestId("item-row")).toHaveCount(1);
  await page.getByTestId("amount").fill("13000");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText("Groceries");
  // Escape cancels an edit without saving.
  await page.getByTestId("group-expense").getByTestId("item-row").first().getByTestId("item-edit").click();
  await page.getByTestId("amount").fill("1");
  await page.getByTestId("amount").press("Escape");
  await expect(page.getByTestId("item-form")).toHaveCount(0);
  await expect(page.getByTestId("group-expense").getByTestId("item-row").first()).toContainText(/13[ ,]000/);
  // Collapse hides the rows but keeps the add button.
  await page.getByTestId("toggle-expense").click();
  await expect(page.getByTestId("group-expense").getByTestId("item-row")).toHaveCount(0);
  await expect(page.getByTestId("add-expense")).toBeVisible();
});

test("both view, the runway from a starting balance, and the filmstrip timeline", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await page.getByRole("button", { name: "Both", exact: true }).click();
  await expect(page.locator('[data-testid="block"][data-type="side"]')).toHaveCount(2);
  await expect(page.locator('[data-testid="block"][data-name="Rent"]')).toBeVisible();
  // Surplus plan: the lump sum grows.
  await expect(page.getByTestId("runway-verdict")).toContainText("grows");
  await page.getByTestId("starting-balance").click();
  await page.getByTestId("starting-balance-input").fill("50000");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("starting-balance")).toContainText("50");
  // Make the plan a deficit: it runs out.
  await page.locator('[data-testid="block"][data-name="Rent"]').first().click();
  await page.getByTestId("amount").fill("40000");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("runway-verdict")).toContainText("runs out");
  // Filmstrip: many months, future ones dashed, clicking one scrubs.
  // Filmstrip fits its width: a window of months, never a horizontal scroll.
  const squares = page.getByTestId("mini-square");
  expect(await squares.count()).toBeGreaterThan(8);
  const fits = await page.getByTestId("filmstrip").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  const docFits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(docFits).toBe(true);
  const title = page.getByTestId("period-title");
  const before = await title.textContent();
  const pickIdx = Math.min(10, (await squares.count()) - 1);
  const target = await squares.nth(pickIdx).getAttribute("data-period");
  await squares.nth(pickIdx).click();
  await expect(title).not.toHaveText(before!);
  await expect(page.locator(`[data-testid="mini-square"][data-period="${target}"]`)).toHaveAttribute("aria-pressed", "true");
});

test("switch an item off and it leaves the square but stays in the card", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await addItem(page, "Groceries", "6000");
  await expect(page.locator('[data-testid="block"][data-type="item"][data-name="Groceries"]')).toBeVisible();
  const row = page.getByTestId("group-expense").getByTestId("item-row").filter({ hasText: "Groceries" });
  await row.getByTestId("item-switch").click();
  await expect(page.locator('[data-testid="block"][data-type="item"][data-name="Groceries"]')).toHaveCount(0);
  await expect(row).toContainText("Off");
  await expect(page.getByTestId("group-expense")).toContainText("1 off");
  // Still editable, and one click brings it back.
  await row.getByTestId("item-switch").click();
  await expect(page.locator('[data-testid="block"][data-type="item"][data-name="Groceries"]')).toBeVisible();
});

test("hovering a flow stream shows a readout with its amount and share", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await addItem(page, "Rent", "12000");
  await page.getByRole("button", { name: "Flow", exact: true }).click();
  await expect(page.getByTestId("flow-view")).toBeVisible();
  const node = page.getByTestId("flow-node").first();
  await node.hover();
  const readout = page.getByTestId("flow-readout");
  await expect(readout).toBeVisible();
  await expect(readout).toContainText(/30[ ,]000/);
  await expect(readout).toContainText("%");
  await page.mouse.move(5, 5);
  await expect(readout).toHaveCount(0);
});

test("a one-off from the flow is added right there in a quick form", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await page.getByRole("button", { name: "Flow", exact: true }).click();
  await page.getByTestId("flow-one-off").first().click();
  const form = page.getByTestId("one-off-form");
  await expect(form).toBeVisible();
  // The card's editor stays shut: the one-off is typed where it was asked for.
  await expect(page.getByTestId("item-form")).toHaveCount(0);
  await page.getByTestId("one-off-income").click();
  await page.getByTestId("amount").fill("5000");
  await page.getByTestId("name").fill("Bonus");
  await page.getByTestId("save").click();
  await expect(form).toHaveCount(0);
  await expect(page.getByTestId("group-income").getByTestId("item-row").filter({ hasText: "Bonus" })).toContainText("Once");
  // Closing without adding leaves nothing behind.
  await page.getByTestId("flow-one-off").first().click();
  await page.getByTestId("amount").fill("777");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("one-off-form")).toHaveCount(0);
  await expect(page.getByTestId("item-row")).toHaveCount(2);
});

test("more options moves the one-off into the full editor", async ({ page }) => {
  await freshApp(page);
  await addItem(page, "Salary", "30000");
  await page.getByRole("button", { name: "Flow", exact: true }).click();
  await page.getByTestId("flow-one-off").first().click();
  await page.getByTestId("amount").fill("1200");
  await page.getByTestId("one-off-more").click();
  const form = page.getByTestId("group-expense").getByTestId("item-form");
  await expect(form).toBeVisible();
  await expect(form).toContainText("Once");
  await expect(page.getByTestId("amount")).toHaveValue(/1[ ,]?200/);
});
