import { expect, test } from "@playwright/test";
import { gotoApp, markupInput, richTextEditor } from "./helpers/app";
import {
  clickToolbar,
  fillMarkup,
  submitPrompt,
  switchToMarkup,
  switchToRichText,
  typeInEditor,
} from "./helpers/editor";
import { expectMarkupPreviewToContain, expectPreviewHtmlToContain, openPreview } from "./helpers/preview";

test("limits editor height by default and remembers the scroll preference in both modes", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByTestId("editor-scroll-toggle");
  const richText = richTextEditor(page);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await richText.fill(Array.from({ length: 100 }, (_, index) => `Line ${index}`).join("\n"));

  const dimensions = (element: HTMLElement) => ({ height: element.clientHeight, scrollHeight: element.scrollHeight });
  const bounded = await richText.evaluate(dimensions);
  expect(bounded.scrollHeight).toBeGreaterThan(bounded.height);
  expect(bounded.height).toBeLessThanOrEqual(800 * 0.6);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const expanded = await richText.evaluate(dimensions);
  expect(expanded.height).toBeGreaterThan(bounded.height);
  expect(expanded.scrollHeight).toBe(expanded.height);

  await switchToMarkup(page);
  const markup = markupInput(page);
  await markup.fill(Array.from({ length: 100 }, (_, index) => `Line ${index} ${"long review text ".repeat(10)}`).join("\n"));
  const expandedMarkup = await markup.evaluate(dimensions);
  expect(expandedMarkup.scrollHeight).toBe(expandedMarkup.height);
  await page.setViewportSize({ width: 500, height: 720 });
  await expect.poll(async () => {
    const size = await markup.evaluate(dimensions);
    return size.scrollHeight - size.height;
  }).toBe(0);
  await toggle.click();
  const boundedMarkup = await markup.evaluate(dimensions);
  expect(boundedMarkup.scrollHeight).toBeGreaterThan(boundedMarkup.height);
  await toggle.click();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(markup).toHaveValue(/Line 99/);
  expect((await markup.evaluate(dimensions)).scrollHeight).toBe((await markup.evaluate(dimensions)).height);
});

test("keeps mode and save status above the actions on small screens", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoApp(page);

  const checkLayout = async (expectSaved: boolean) => {
    for (const width of [320, 375, 480, 481, 510, 520, 575, 576, 600, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const boxes = await page.locator(".editor-mode-bar").evaluate((bar) => {
        const rect = (selector: string) => {
          const element = bar.querySelector(selector);
          if (!element) throw new Error(`Missing ${selector}`);
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        return {
          bar: bar.getBoundingClientRect().toJSON(),
          label: rect(".editor-mode-label"),
          labelLines: (() => {
            const label = bar.querySelector(".editor-mode-label");
            if (!label) throw new Error("Missing mode label");
            const range = document.createRange();
            range.selectNodeContents(label);
            return range.getClientRects().length;
          })(),
          saved: bar.querySelector(".editor-save-indicator") ? rect(".editor-save-indicator") : null,
          saveText: (() => {
            const text = bar.querySelector(".save-text");
            if (!(text instanceof HTMLElement)) return null;
            const range = document.createRange();
            range.selectNodeContents(text);
            return {
              text: text.innerText.trim().replace(/\s+/g, " "),
              lines: Array.from(range.getClientRects(), ({ left, right, top, bottom }) => ({ left, right, top, bottom })),
            };
          })(),
          actions: rect(".editor-mode-bar__actions"),
          templates: rect('[data-testid="editor-open-templates"]'),
          toggle: rect('[data-testid="editor-mode-toggle"]'),
          help: rect('[data-testid="editor-open-guide"]'),
        };
      });

      expect(Boolean(boxes.saved)).toBe(expectSaved);
      expect(Boolean(boxes.saveText)).toBe(expectSaved);
      expect(boxes.labelLines, `mode label at ${width}px`).toBe(1);
      if (boxes.saved && boxes.saveText) {
        expect(boxes.label.right).toBeLessThanOrEqual(boxes.saved.left);
        expect(boxes.saveText.text).toBe("All changes saved");
        expect(boxes.saveText.lines.length).toBeGreaterThan(0);
        for (const line of boxes.saveText.lines) {
          expect(line.top).toBeCloseTo(boxes.saveText.lines[0].top, 0);
          expect(line.bottom).toBeCloseTo(boxes.saveText.lines[0].bottom, 0);
          expect(line.left).toBeGreaterThanOrEqual(boxes.saved.left);
          expect(line.right).toBeLessThanOrEqual(boxes.saved.right);
          expect(line.right).toBeLessThanOrEqual(boxes.bar.right);
        }
      }
      expect(boxes.templates.right).toBeLessThanOrEqual(boxes.toggle.left);
      expect(boxes.toggle.right).toBeLessThanOrEqual(boxes.help.left);
      expect(boxes.actions.right).toBeLessThanOrEqual(boxes.bar.right);
      if (width <= 575) {
        expect(boxes.templates.left).toBeCloseTo(boxes.label.left, 1);
        expect(boxes.actions.top).toBeGreaterThanOrEqual(boxes.label.bottom);
        if (boxes.saved) expect(boxes.actions.top).toBeGreaterThanOrEqual(boxes.saved.bottom);
      } else {
        if (boxes.saved) expect(boxes.saved.right).toBeLessThanOrEqual(boxes.actions.left);
        expect(boxes.label.right).toBeLessThanOrEqual(boxes.actions.left);
        expect(boxes.actions.top).toBeLessThan(boxes.label.bottom);
      }
      const tabsBox = await page.locator(".editor-tabs").boundingBox();
      expect(boxes.actions.bottom).toBeLessThanOrEqual(tabsBox!.y);
    }
  };

  await checkLayout(false);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByTestId("editor-open-templates").click();
  await expect(page.getByTestId("template-modal")).toBeVisible();
  await page.getByTestId("template-modal-close").click();
  await page.getByTestId("editor-open-guide").click();
  await expect(page.getByTestId("guide-modal")).toBeVisible();
  await page.getByTestId("guide-modal-close").click();
  await typeInEditor(page, "Draft");
  await expect(page.getByTestId("editor-save-indicator")).toBeVisible();
  await checkLayout(true);
  await page.setViewportSize({ width: 320, height: 800 });
  await switchToMarkup(page);
  await checkLayout(false);
  await markupInput(page).fill("Draft in markup");
  await expect(page.getByTestId("editor-save-indicator")).toBeVisible();
  await checkLayout(true);
  await switchToRichText(page);
  await expect(richTextEditor(page)).toContainText("Draft in markup");
});

test("round-trips between rich text and markup mode and keeps preview content in sync", async ({ page }) => {
  await gotoApp(page);

  await clickToolbar(page, "bold");
  await typeInEditor(page, "Roundtrip Title");
  await clickToolbar(page, "bold");
  await typeInEditor(page, " body copy");

  await switchToMarkup(page);
  await expect(markupInput(page)).toContainText("[b]Roundtrip Title[/b]");

  await fillMarkup(
    page,
    "[h1]Markup Title[/h1]\n\n[url=https://example.com]Example Link[/url]\n\n[list]\n[*]Alpha\n[*]Beta\n[/list]\n\n[quote=Tester]Quoted[/quote]"
  );

  await switchToRichText(page);
  await expect(richTextEditor(page)).toContainText("Markup Title");
  await expect(richTextEditor(page)).toContainText("Example Link");
  await expect(richTextEditor(page)).toContainText("Alpha");
  await expect(richTextEditor(page)).toContainText("Quoted");

  await openPreview(page);
  await expectPreviewHtmlToContain(page, "Markup Title");
  await expectPreviewHtmlToContain(page, "Example Link");
  await expectMarkupPreviewToContain(page, "[quote=Tester]Quoted[/quote]");
});

test("switching from markup mode restores steam embeds in editor and store preview", async ({ page }) => {
  await gotoApp(page);

  await fillMarkup(
    page,
    "https://store.steampowered.com/app/400/Portal/\n\nhttps://steamcommunity.com/sharedfiles/filedetails/?id=123456789"
  );

  await switchToRichText(page);
  await expect(richTextEditor(page).locator('[data-type="steam-store-embed"]')).toHaveCount(1);
  await expect(richTextEditor(page).locator('[data-type="steam-workshop-embed"]')).toHaveCount(1);

  await openPreview(page);
  await expect(page.getByTestId("preview-rendered-html").locator('[data-type="steam-store-embed"]')).toHaveCount(1);
  await expect(page.getByTestId("preview-rendered-html").locator('[data-type="steam-workshop-embed"]')).toHaveCount(1);
});

test("inserts templates and handles replacement confirmation", async ({ page }) => {
  await gotoApp(page);

  await page.getByTestId("editor-open-templates").click();
  await expect(page.getByTestId("template-modal")).toBeVisible();
  await page.getByTestId("template-card-demo").click();

  await openPreview(page);
  await switchToMarkup(page);
  await expect(markupInput(page)).toContainText("[table]");
  await expect(markupInput(page)).toContainText("[quote=Author Name]");
  await expect(markupInput(page)).toContainText("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expectMarkupPreviewToContain(page, "[quote=Author Name]");

  await switchToRichText(page);
  await page.getByTestId("editor-open-templates").click();
  await page.getByTestId("template-card-basic").click();
  await expect(page.getByTestId("template-modal-confirm")).toBeVisible();
  await page.getByTestId("template-modal-cancel-replace").click();
  await expect(page.getByTestId("template-modal-confirm")).toBeHidden();
  await page.getByTestId("template-card-tables").click();
  await page.getByTestId("template-modal-confirm-replace").click();

  await switchToMarkup(page);
  await expect(markupInput(page)).toContainText("[h2]Ratings Breakdown[/h2]");
  await expect(markupInput(page)).toContainText("[table]");
});

test("selects a tab from its surface without selecting it from its controls", async ({ page }) => {
  await gotoApp(page);
  await page.getByRole("button", { name: "New tab" }).click();

  const firstTab = page.getByRole("button", { name: "Review 1", exact: true });
  const firstSurface = page.locator(".editor-tab").filter({ has: firstTab });
  await firstSurface.locator("svg").first().click();
  await expect(firstTab).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Rename Review 2" }).click();
  await expect(firstTab).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Tab name").press("Escape");
  await page.getByRole("button", { name: "Close Review 2" }).click();
  await expect(firstTab).toHaveAttribute("aria-pressed", "true");
});

test("positions the tab menu by its trigger and keeps it inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await gotoApp(page);
  await expect(page.getByRole("button", { name: "More tabs" })).toBeHidden();
  for (let count = 0; count < 30 && !(await page.getByRole("button", { name: "More tabs" }).isVisible()); count++) {
    await page.getByRole("button", { name: "New tab" }).click();
  }
  await page.getByRole("button", { name: "More tabs" }).click();

  const controls = page.locator(".editor-tabs__split");
  const menu = page.locator(".editor-tabs__menu");
  await expect.poll(async () => {
    const anchor = await controls.boundingBox();
    const dropdown = await menu.boundingBox();
    return Math.abs(dropdown!.x - anchor!.x);
  }).toBeLessThan(2);

  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(async () => {
    const dropdown = await menu.boundingBox();
    return dropdown!.x >= 0 && dropdown!.x + dropdown!.width <= 320;
  }).toBe(true);
  await page.getByRole("textbox", { name: "Search tabs" }).fill("Review 1");
  await menu.getByRole("button", { name: "Review 1", exact: true }).click();
  await expect(page.getByRole("button", { name: "Review 1", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("shows the tab menu only while tabs overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoApp(page);
  const moreTabs = page.getByRole("button", { name: "More tabs" });
  await expect(moreTabs).toBeHidden();
  for (let count = 0; count < 10 && !(await moreTabs.isVisible()); count++) {
    await page.getByRole("button", { name: "New tab" }).click();
  }
  await moreTabs.click();
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect(moreTabs).toBeHidden();
  await expect(page.locator(".editor-tabs__menu")).toBeHidden();
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(moreTabs).toHaveAttribute("aria-expanded", "false");
});

test("keeps tabs visible when they just fit beside the new tab button", async ({ page }) => {
  await gotoApp(page);
  await page.getByRole("button", { name: "New tab" }).click();
  const row = page.locator(".editor-tabs");
  const fitWidth = await row.evaluate(element => {
    const tabs = Array.from(element.querySelectorAll<HTMLElement>(".editor-tabs__measure .editor-tab"));
    return tabs.reduce((total, tab) => total + tab.offsetWidth + 6, 49);
  });
  await row.evaluate((element, width) => { element.style.width = `${width}px`; }, fitWidth);
  await expect(page.getByRole("button", { name: "More tabs" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Review 1", exact: true })).toBeVisible();
  await row.evaluate((element, width) => { element.style.width = `${width - 1}px`; }, fitWidth);
  await expect(page.getByRole("button", { name: "More tabs" })).toBeVisible();
});
