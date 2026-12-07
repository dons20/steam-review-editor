import React, { useEffect, useLayoutEffect, useRef, useState, useContext, useCallback } from "react";
import { trackError, trackEvent, trackOncePerSession } from "util/analytics";
import { htmlToSteamBBCode, cleanBBCode } from "util/htmlToSteamBBCode";
import { AppContext, type AppContextType } from "components/Content";
import { ArrowLeftRight, CircleHelp, Check, LayoutTemplate, PanelTop } from "lucide-react";
import { steamBBCodeToHtml } from "util/steamBBCodeToHtml";
import { useModalTheme } from "util/ThemeContext";
import TiptapEditor from "./BaseEditor";
import type { Template } from "components/TemplateModal/templates";
import EditorTabs from "./EditorTabs";
import { createEditorTab, loadEditorTabs, TABS_STORAGE_KEY, type EditorTab, type EditorTabsState } from "./editorTabs";

const HelpModal = React.lazy(() => import("components/HelpModal"));
const TemplateModal = React.lazy(() => import("components/TemplateModal"));

export type EditorMode = "rich-text" | "markup";

const SCROLLABLE_EDITOR_KEY = "editor-scrollable";

/** Defines the core editor component */
function ReviewEditor() {
  const [tabsState, setTabsState] = useState<EditorTabsState>(() => loadEditorTabs(localStorage));
  const [scrollable, setScrollable] = useState(() => {
    try {
      return localStorage.getItem(SCROLLABLE_EDITOR_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const markupRef = useRef<HTMLTextAreaElement>(null);
  const tabsRef = useRef(tabsState);
  const activeTab = tabsState.tabs.find(tab => tab.id === tabsState.activeId)!;
  const editorMode = activeTab.mode;
  const markupText = activeTab.markup;
  const { setHTMLContent } = useContext<AppContextType>(AppContext);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasTrackedStartRef = useRef(false);
  const [showSaved, setShowSaved] = useState(false);

  const persistTabs = useCallback(() => {
    try {
      localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(tabsRef.current));
      return true;
    } catch {
      trackError("localstorage", "save-content-failed", "Unable to save review drafts locally");
      return false;
    }
  }, []);

  const updateTabs = useCallback((next: EditorTabsState, immediate = false) => {
    tabsRef.current = next;
    setTabsState(next);
    setShowSaved(false);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (immediate) {
      persistTabs();
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      if (persistTabs()) {
        setShowSaved(true);
        hideTimerRef.current = setTimeout(() => setShowSaved(false), 3000);
      }
    }, 2000);
  }, [persistTabs]);

  const updateActiveTab = useCallback((changes: Partial<EditorTab>, immediate = false) => {
    const state = tabsRef.current;
    updateTabs({ ...state, tabs: state.tabs.map(tab => tab.id === state.activeId ? { ...tab, ...changes } : tab) }, immediate);
  }, [updateTabs]);

  useEffect(() => {
    trackOncePerSession("core-editor-loaded", "Editor ready");
    const hasSavedDraft = tabsRef.current.tabs.some(tab => Boolean(tab.html.replace(/<[^>]+>/g, "").trim() || tab.markup.trim()));
    if (hasSavedDraft) {
      trackOncePerSession("funnel-review-resumed", "Resumed a saved review draft");
    }
    const handleClearAll = () => updateActiveTab({ html: "", markup: "" }, true);
    window.addEventListener("steameditor:clearall", handleClearAll);
    window.addEventListener("pagehide", persistTabs);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      persistTabs();
      window.removeEventListener("steameditor:clearall", handleClearAll);
      window.removeEventListener("pagehide", persistTabs);
    };
  }, [persistTabs, updateActiveTab]);

  useEffect(() => {
    setHTMLContent(activeTab.mode === "markup" ? steamBBCodeToHtml(activeTab.markup) : activeTab.html);
  }, [activeTab.id, setHTMLContent]);

  const handleUpdate = useCallback(
    (html: string) => {
      setHTMLContent(html);
      updateActiveTab({ html });

      const plainText = html.replace(/<[^>]+>/g, " ").trim();
      if (plainText && !hasTrackedStartRef.current) {
        hasTrackedStartRef.current = true;
        trackOncePerSession("funnel-review-started", "Started writing a review");
      }
    },
    [setHTMLContent, updateActiveTab]
  );

  const toggleMode = useCallback(() => {
    trackEvent(
      "editor-mode-switched",
      editorMode === "rich-text" ? "Switched to markup mode" : "Switched to rich text mode"
    );

    try {
      if (editorMode === "rich-text") {
        const bbcode = cleanBBCode(htmlToSteamBBCode(activeTab.html));
        updateActiveTab({ markup: bbcode, mode: "markup" }, true);
      } else {
        const html = steamBBCodeToHtml(markupText);
        setHTMLContent(html);
        updateActiveTab({ html, mode: "rich-text" }, true);
      }
    } catch {
      const reason = editorMode === "rich-text" ? "html-to-bbcode-error" : "bbcode-to-html-error";
      trackError("conversion", reason, "Editor mode conversion failed");
    }
  }, [editorMode, markupText, activeTab.html, setHTMLContent, updateActiveTab]);

  const handleMarkupChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      try {
        const html = steamBBCodeToHtml(value);
        setHTMLContent(html);
        updateActiveTab({ markup: value, html });
      } catch {
        updateActiveTab({ markup: value });
        trackError("conversion", "bbcode-to-html-error", "Steam BBCode conversion failed");
      }
    },
    [setHTMLContent, updateActiveTab]
  );

  const isMarkup = editorMode === "markup";
  useLayoutEffect(() => {
    const textarea = markupRef.current;
    if (!textarea) return;
    const resize = () => {
      const scrollTop = textarea.scrollTop;
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
      textarea.scrollTop = scrollTop;
    };
    resize();
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth !== width) {
        width = textarea.clientWidth;
        resize();
      }
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [isMarkup, markupText, scrollable]);

  const toggleScrollable = () => {
    const next = !scrollable;
    setScrollable(next);
    try {
      localStorage.setItem(SCROLLABLE_EDITOR_KEY, String(next));
    } catch {
      trackError("localstorage", "save-editor-scroll-setting-failed", "Unable to save editor scroll setting");
    }
  };
  const [contentKey, setContentKey] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const { modalTheme } = useModalTheme();

  const hasContent = isMarkup ? markupText.trim() !== "" : activeTab.html.replace(/<[^>]+>/g, "").trim() !== "";

  const handleTemplateInsert = useCallback(
    (template: Template) => {
      trackEvent("template-inserted", `Inserted template: ${template.label}`);
      const html = template.html;
      if (isMarkup) {
        const bbcode = cleanBBCode(htmlToSteamBBCode(html));
        setHTMLContent(html);
        updateActiveTab({ html, markup: bbcode });
      } else {
        setHTMLContent(html);
        updateActiveTab({ html });
        setContentKey(k => k + 1);
      }
      setShowTemplates(false);
    },
    [isMarkup, setHTMLContent, updateActiveTab]
  );

  const selectTab = (id: string) => updateTabs({ ...tabsRef.current, activeId: id }, true);
  const addTab = () => {
    const tab = createEditorTab(`Review ${tabsRef.current.tabs.length + 1}`);
    updateTabs({ tabs: [...tabsRef.current.tabs, tab], activeId: tab.id }, true);
  };
  const closeTab = (id: string) => {
    const state = tabsRef.current;
    const tab = state.tabs.find(item => item.id === id);
    if (!tab || ((tab.html && tab.html !== "<p></p>") || tab.markup.trim()) && !window.confirm(`Close "${tab.title}" and delete its draft?`)) return;
    const remaining = state.tabs.filter(item => item.id !== id);
    if (!remaining.length) remaining.push(createEditorTab("Review 1"));
    const index = state.tabs.findIndex(item => item.id === id);
    updateTabs({ tabs: remaining, activeId: state.activeId === id ? remaining[Math.min(index, remaining.length - 1)].id : state.activeId }, true);
  };
  const renameTab = (id: string, title: string) => {
    const state = tabsRef.current;
    updateTabs({ ...state, tabs: state.tabs.map(tab => tab.id === id ? { ...tab, title } : tab) }, true);
  };

  return (
    <div className={`editor__root ${isMarkup ? "markup" : ""} ${scrollable ? "editor__root--scrollable" : ""}`} data-theme={modalTheme}>
      <div className="editor-mode-bar">
        <span className="editor-mode-label">{isMarkup ? "Markup Mode" : "Rich Text Mode"}</span>
        {showSaved && (
          <div className="editor-save-indicator" data-testid="editor-save-indicator">
            <Check size={14} className="save-icon" />
            <span className="save-text">All changes saved</span>
          </div>
        )}
        <div className="editor-mode-bar__actions">
          <div className="tooltip-wrapper">
            <button
              type="button"
              className="mode-switch-btn"
              data-testid="editor-open-templates"
              onClick={() => {
                trackEvent("template-modal-opened", "Opened the template picker");
                setShowTemplates(true);
              }}
              aria-label="Open template picker"
            >
              <LayoutTemplate size={14} />
              <span>Templates</span>
            </button>
            <span className="action-tooltip">Templates</span>
          </div>
          <div className="tooltip-wrapper">
            <button
              type="button"
              className="mode-switch-btn"
              data-testid="editor-mode-toggle"
              onClick={toggleMode}
              aria-label={isMarkup ? "Switch to Rich Text" : "Switch to Markup"}
            >
              <ArrowLeftRight size={14} />
              <span>{isMarkup ? "Rich Text" : "Markup"}</span>
            </button>
            <span className="action-tooltip">{isMarkup ? "Switch to Rich Text" : "Switch to Markup"}</span>
          </div>
          <div className="tooltip-wrapper">
            <button
              type="button"
              className="help-btn"
              data-testid="editor-scroll-toggle"
              onClick={toggleScrollable}
              aria-label="Scrollable editor"
              aria-pressed={scrollable}
            >
              <PanelTop size={15} />
            </button>
            <span className="action-tooltip">Scrollable editor</span>
          </div>
          <div className="tooltip-wrapper">
            <button
              type="button"
              className="help-btn"
              data-testid="editor-open-guide"
              onClick={() => {
                trackEvent("core-help-opened", "Opened the editor guide");
                setShowHelp(true);
              }}
              aria-label="Open guide"
            >
              <CircleHelp size={15} />
            </button>
            <span className="action-tooltip">Guide</span>
          </div>
        </div>
      </div>

      <EditorTabs tabs={tabsState.tabs} activeId={tabsState.activeId} onSelect={selectTab} onAdd={addTab} onClose={closeTab} onRename={renameTab} />

      <React.Suspense fallback={null}>
        <HelpModal open={showHelp} onClose={() => setShowHelp(false)} />
      </React.Suspense>

      <React.Suspense fallback={null}>
        <TemplateModal
          open={showTemplates}
          hasContent={hasContent}
          onClose={() => setShowTemplates(false)}
          onInsert={handleTemplateInsert}
        />
      </React.Suspense>

      {!isMarkup && <TiptapEditor documentKey={`${activeTab.id}:${contentKey}`} content={activeTab.html} onUpdate={handleUpdate} />}

      {isMarkup && (
        <div className="markup-editor-wrapper">
          <textarea
            ref={markupRef}
            className="markup-editor-textarea"
            data-testid="editor-markup-input"
            value={markupText}
            onChange={handleMarkupChange}
            spellCheck={false}
            placeholder="Enter Steam BBCode markup here..."
          />
        </div>
      )}
    </div>
  );
}

export default ReviewEditor;
