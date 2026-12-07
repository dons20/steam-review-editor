import { test, expect } from "@playwright/test";
import { gotoApp } from "./helpers/app";

test("app boots and preview can be opened", async ({ page }) => {
  await gotoApp(page);

  await page.getByRole("button", { name: /show preview/i }).click();

  await expect(page.getByRole("heading", { name: "Store Preview" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Markup Preview" })).toBeVisible();
  await expect(page.getByText("Start typing in the editor to see your Steam BBCode markup here.")).toBeVisible();
});

test("header title stays clear of the theme toggle at narrow widths", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => document.fonts.ready);

  const title = page.getByText("Steam Review Editor");
  const toggle = page.getByRole("button", { name: /switch to (light|dark) mode/i });

  for (const width of [320, 360, 375, 414, 479, 480, 599, 639, 640, 769, 770, 800, 850, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(title).toHaveCSS("font-size", width < 640 ? "24px" : "48px");

    for (let theme = 0; theme < 2; theme++) {
      const titleBox = await title.boundingBox();
      const toggleBox = await toggle.boundingBox();
      expect(titleBox, `title at ${width}px`).not.toBeNull();
      expect(toggleBox, `toggle at ${width}px`).not.toBeNull();
      expect(titleBox!.x).toBeGreaterThanOrEqual(0);
      expect(titleBox!.x + titleBox!.width, `gap at ${width}px`).toBeLessThanOrEqual(toggleBox!.x);
      expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(width);
      expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await toggle.click();
    }
  }
});
