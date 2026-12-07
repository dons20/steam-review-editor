import { beforeEach, describe, expect, it } from "vitest";
import { createEditorTab, loadEditorTabs, TABS_STORAGE_KEY } from "./editorTabs";

describe("editor tab storage", () => {
  beforeEach(() => localStorage.clear());

  it("migrates a legacy rich text draft", () => {
    localStorage.setItem("content", JSON.stringify("<p>Saved draft</p>"));
    const state = loadEditorTabs(localStorage);
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0]).toMatchObject({ html: "<p>Saved draft</p>", mode: "rich-text" });
    expect(state.activeId).toBe(state.tabs[0].id);
  });

  it("migrates a markup-only draft", () => {
    localStorage.setItem("content-markup", "[b]Saved[/b]");
    expect(loadEditorTabs(localStorage).tabs[0]).toMatchObject({ markup: "[b]Saved[/b]", mode: "markup" });
  });

  it("restores all drafts and the active tab", () => {
    const first = { ...createEditorTab("First"), html: "<p>First</p>" };
    const second = { ...createEditorTab("Second"), markup: "Second", mode: "markup" as const };
    const state = { tabs: [first, second], activeId: second.id };
    localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(state));
    expect(loadEditorTabs(localStorage)).toEqual(state);
  });

  it("falls back to the legacy draft for malformed tab state", () => {
    localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs: [], activeId: "missing" }));
    localStorage.setItem("content", "<p>Legacy</p>");
    expect(loadEditorTabs(localStorage).tabs[0].html).toBe("<p>Legacy</p>");
  });
});