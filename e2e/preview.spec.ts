import { expect, test, type Locator } from "@playwright/test";
import { gotoApp } from "./helpers/app";
import { clickToolbar, selectAllEditorContent, selectTextInEditor, submitPrompt, typeInEditor } from "./helpers/editor";
import {
  expectPreviewHtmlToContain,
  expectPreviewProfile,
  openPreview,
  openPreviewSettings,
  setPreviewSettings,
} from "./helpers/preview";

async function expectContrast(locator: Locator, background: string, minimum: number) {
  const ratio = await locator.evaluate((element, backgroundColor) => {
    const probe = document.createElement("span");
    element.appendChild(probe);
    const backgroundElement = backgroundColor === "self" ? element : backgroundColor.startsWith("closest:")
      ? element.closest(backgroundColor.slice(8))
      : null;
    if (backgroundColor.startsWith("closest:") && !backgroundElement) throw new Error(`Missing ${backgroundColor}`);
    probe.style.color = backgroundElement ? getComputedStyle(backgroundElement).backgroundColor : backgroundColor;
    const resolvedBackground = getComputedStyle(probe).color;
    probe.remove();

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    const luminance = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const channels = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const foreground = luminance(getComputedStyle(element).color);
    const backgroundLuminance = luminance(resolvedBackground);
    return (Math.max(foreground, backgroundLuminance) + 0.05) / (Math.min(foreground, backgroundLuminance) + 0.05);
  }, background);
  expect(ratio).toBeGreaterThanOrEqual(minimum);
}

test("dark mode controls and descriptions meet default-state contrast", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await gotoApp(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "New tab" }).click();
  await page.mouse.move(0, 0);

  await expectContrast(page.locator(".editor-mode-label"), "closest:.editor-mode-bar", 4.5);
  for (const id of ["editor-open-templates", "editor-mode-toggle", "editor-open-guide"]) {
    await expectContrast(page.getByTestId(id), "self", 4.5);
  }
  await expectContrast(page.locator('.editor-tabs__visible [aria-selected="false"]'), "color-mix(in srgb, var(--surface-elevated), white 9%)", 4.5);

  await page.getByTestId("editor-open-guide").click();
  await page.mouse.move(0, 0);
  await expectContrast(page.locator(".help-section__content p").first(), "closest:.help-modal", 4.5);
  await page.getByTestId("guide-modal-close").click();
  await page.getByTestId("editor-open-templates").click();
  await page.mouse.move(0, 0);
  await expectContrast(page.locator(".tm-card__desc").first(), "closest:.tm-card", 4.5);
  await page.getByTestId("template-modal-close").click();

  await openPreview(page);
  await page.mouse.move(0, 0);
  for (const id of ["preview-randomize", "preview-open-settings"]) {
    await expectContrast(page.getByTestId(id), "self", 3);
  }
});

test("preview action icons remain visible in light mode", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await gotoApp(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await openPreview(page);
  await page.mouse.move(0, 0);
  for (const id of ["preview-randomize", "preview-open-settings"]) {
    await expectContrast(page.getByTestId(id), "self", 3);
  }
});

test("guide button displays the guide window", async ({ page }) => {
  await gotoApp(page);

  await page.getByTestId("editor-open-guide").click();
  await expect(page.getByTestId("guide-modal")).toBeVisible();
  await expect(page.getByTestId("guide-section-writing")).toBeVisible();
  await expect(page.getByTestId("guide-section-preview")).toBeVisible();
  await page.getByTestId("guide-modal-done").click();
  await expect(page.getByTestId("guide-modal")).toBeHidden();
});

test("preview settings update the store preview display", async ({ page }) => {
  await gotoApp(page);
  await typeInEditor(page, "Preview body content");

  await openPreview(page);
  await openPreviewSettings(page);
  await setPreviewSettings(page, {
    username: "QAUser",
    products: "321",
    reviews: "42",
    recommended: false,
    hoursOnRecord: "12.5",
    hoursAtReview: "7.0",
    datePosted: "2026-05-05",
  });

  await expectPreviewProfile(page, {
    username: "QAUser",
    products: "321 games",
    reviews: "42 reviews",
    recommendation: "Not Recommended",
    hours: "12.5 hrs on record (7.0 hrs at review time)",
    date: "POSTED: 5 MAY",
  });
  await expectPreviewHtmlToContain(page, "Preview body content");

  const usernameBeforeRandomize = await page.getByTestId("preview-username").textContent();
  await page.getByTestId("preview-settings-randomize-all").click();
  await expect(page.getByTestId("preview-username")).not.toHaveText(usernameBeforeRandomize || "QAUser");

  await page.getByTestId("preview-settings-done").click();
  await expect(page.getByTestId("preview-settings-modal")).toBeHidden();
});

test("store preview nests inline formatting inside spoiler spans", async ({ page }) => {
  await gotoApp(page);

  await typeInEditor(page, "Before bold and italic after");
  await selectAllEditorContent(page);
  await clickToolbar(page, "spoiler");

  await selectTextInEditor(page, "bold");
  await clickToolbar(page, "bold");

  await selectTextInEditor(page, "italic");
  await clickToolbar(page, "italic");

  await openPreview(page);

  await expect(page.getByTestId("preview-rendered-html")).toHaveJSProperty(
    "innerHTML",
    '<p><span data-type="spoiler" class="spoiler">Before <strong>bold</strong> and <em>italic</em> after</span></p>'
  );
});

test("store preview keeps inserted store embed markup intact", async ({ page }) => {
  await gotoApp(page);

  await clickToolbar(page, "steam-store");
  await submitPrompt(page, "https://store.steampowered.com/app/400/Portal/");

  await openPreview(page);

  const preview = page.getByTestId("preview-rendered-html");
  await expect(preview.locator('[data-type="steam-store-embed"] .ss-header-title')).toHaveText(
    "Buy Placeholder Arena 6"
  );
});
