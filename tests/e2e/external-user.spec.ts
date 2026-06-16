import { test, expect } from "@playwright/test";

test("external trade-partner viewer cannot see edit controls or internal comments", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("tp-viewer@trade.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText("Riverside Office Build")).toBeVisible({ timeout: 10_000 });

  // Phase 11: role-gating hides the Edit Mode button for trade-partner viewers
  // (defense layer 1). RLS + the column-guard trigger remain authoritative.
  await expect(page.getByRole("button", { name: /Edit mode/ })).toHaveCount(0);

  // No internal-visibility comments appear in the feed.
  // Selector narrowed to <li> descendants so the composer's "internal"
  // toggle button text (outside any <li>) does not cause a false failure.
  const internalChip = page.locator("li").locator("text=internal");
  await expect(internalChip).toHaveCount(0);

  // Phase 7: external users have no `internal` option in the visibility filter chip row.
  const visFilter = page.getByTestId("visibility-filter");
  await expect(visFilter).toBeVisible();
  await expect(visFilter.getByRole("button", { name: /^internal$/i })).toHaveCount(0);
  // `shared` and `all` are present.
  await expect(visFilter.getByRole("button", { name: /^shared$/i })).toBeVisible();
  await expect(visFilter.getByRole("button", { name: /^all$/i })).toBeVisible();
});
