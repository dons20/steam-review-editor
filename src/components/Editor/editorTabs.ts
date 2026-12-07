export type EditorTab = {
  id: string;
  title: string;
  html: string;
  markup: string;
  mode: "rich-text" | "markup";
};

export type EditorTabsState = {
  tabs: EditorTab[];
  activeId: string;
};

export const TABS_STORAGE_KEY = "editor-tabs";

export function createEditorTab(title: string): EditorTab {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, title, html: "", markup: "", mode: "rich-text" };
}

export function loadEditorTabs(storage: Storage): EditorTabsState {
  try {
    const saved = storage.getItem(TABS_STORAGE_KEY);
    if (saved) {
      const state = JSON.parse(saved);
      if (
        Array.isArray(state.tabs) &&
        state.tabs.length > 0 &&
        state.tabs.every((tab: EditorTab) =>
          typeof tab.id === "string" && typeof tab.title === "string" &&
          typeof tab.html === "string" && typeof tab.markup === "string" &&
          (tab.mode === "rich-text" || tab.mode === "markup")
        ) &&
        state.tabs.some((tab: EditorTab) => tab.id === state.activeId)
      ) {
        return state;
      }
    }
  } catch {}

  const tab = createEditorTab("Review 1");
  try {
    const savedContent = storage.getItem("content") || "";
    try {
      const parsed = JSON.parse(savedContent);
      tab.html = typeof parsed === "string" ? parsed : savedContent;
    } catch {
      tab.html = savedContent;
    }
    tab.markup = storage.getItem("content-markup") || "";
    if (!tab.html && tab.markup) tab.mode = "markup";
  } catch {}
  return { tabs: [tab], activeId: tab.id };
}