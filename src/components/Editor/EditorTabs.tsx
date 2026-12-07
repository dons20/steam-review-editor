import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, FileText, Pencil, Plus, Search, X } from "lucide-react";
import { autoUpdate, computePosition, offset, shift } from "@floating-ui/dom";
import type { EditorTab } from "./editorTabs";
import "./editor-tabs.scss";

type Props = {
  tabs: EditorTab[];
  activeId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onRename: (id: string, title: string) => void;
};

export default function EditorTabs({ tabs, activeId, onSelect, onAdd, onClose, onRename }: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const layoutKey = JSON.stringify(tabs.map(tab => [tab.id, tab.title]));

  useLayoutEffect(() => {
    const row = rowRef.current;
    const measure = measureRef.current;
    if (!row || !measure) return;
    const calculate = () => {
      const widths = Array.from(measure.children, element => (element as HTMLElement).offsetWidth + 6);
      const allTabsFit = widths.reduce((total, width) => total + width, 0) <= Math.max(0, row.clientWidth - 49);
      const available = Math.max(0, row.clientWidth - (allTabsFit ? 49 : 76));
      const selected: string[] = [];
      let used = 0;
      tabs.forEach((tab, index) => {
        if (used + widths[index] <= available) {
          selected.push(tab.id);
          used += widths[index];
        }
      });
      const activeIndex = tabs.findIndex(tab => tab.id === activeId);
      if (!selected.includes(activeId) && widths[activeIndex] <= available) {
        while (selected.length && used + widths[activeIndex] > available) {
          const removed = selected.pop()!;
          used -= widths[tabs.findIndex(tab => tab.id === removed)];
        }
        selected.push(activeId);
      }
      setVisibleIds(selected);
    };
    calculate();
    const observer = new ResizeObserver(calculate);
    observer.observe(row);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [layoutKey, activeId]);

  useLayoutEffect(() => {
    const controls = menuRef.current;
    const dropdown = dropdownRef.current;
    if (!open || !controls || !dropdown) return;
    return autoUpdate(controls, dropdown, () => {
      void computePosition(controls, dropdown, {
        placement: "bottom-start",
        middleware: [offset(3), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        Object.assign(dropdown.style, { left: `${x}px`, top: `${y}px` });
      });
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  const startRename = (tab: EditorTab) => {
    setRenaming(tab.id);
    setTitle(tab.title);
  };
  const finishRename = () => {
    if (renaming && title.trim()) onRename(renaming, title.trim().slice(0, 60));
    setRenaming(null);
  };
  const visible = tabs.filter(tab => visibleIds.includes(tab.id));
  const hidden = tabs.filter(tab => !visibleIds.includes(tab.id));
  const filtered = hidden.filter(tab => tab.title.toLowerCase().includes(search.toLowerCase()));

  useEffect(() => {
    if (!hidden.length) setOpen(false);
  }, [hidden.length]);

  return (
    <div className="editor-tabs" ref={rowRef}>
      <div className="editor-tabs__measure" ref={measureRef} aria-hidden="true">
        {tabs.map(tab => <div className="editor-tab" key={tab.id}><FileText size={16} /><span className="editor-tab__title">{tab.title}</span><Pencil size={14} /><X size={15} /></div>)}
      </div>
      <div className="editor-tabs__visible" role="group" aria-label="Review drafts">
        {visible.map(tab => (
          <div className={`editor-tab ${tab.id === activeId ? "is-active" : ""}`} key={tab.id} onClick={() => onSelect(tab.id)}>
            <FileText size={16} aria-hidden="true" />
            {renaming === tab.id ? (
              <input autoFocus className="editor-tab__input" aria-label="Tab name" value={title} maxLength={60} onClick={event => event.stopPropagation()} onChange={event => setTitle(event.target.value)} onBlur={finishRename} onKeyDown={event => { if (event.key === "Enter") finishRename(); if (event.key === "Escape") setRenaming(null); }} />
            ) : (
              <button type="button" className="editor-tab__title" aria-pressed={tab.id === activeId} onDoubleClick={() => startRename(tab)}>{tab.title}</button>
            )}
            <button type="button" className="editor-tab__icon" title={`Rename ${tab.title}`} aria-label={`Rename ${tab.title}`} onClick={event => { event.stopPropagation(); startRename(tab); }}><Pencil size={14} /></button>
            <button type="button" className="editor-tab__icon" title={`Close ${tab.title}`} aria-label={`Close ${tab.title}`} onClick={event => { event.stopPropagation(); onClose(tab.id); }}><X size={15} /></button>
          </div>
        ))}
      </div>
      <div className="editor-tabs__controls" ref={menuRef}>
        <div className="editor-tabs__split">
          <button type="button" title="New tab" aria-label="New tab" onClick={onAdd}><Plus size={19} /></button>
          {hidden.length > 0 && <button type="button" title="More tabs" aria-label="More tabs" aria-expanded={open} aria-haspopup="true" onClick={() => { setOpen(!open); setSearch(""); }}><ChevronDown size={16} /></button>}
        </div>
        {open && hidden.length > 0 && (
          <div className="editor-tabs__menu" ref={dropdownRef}>
            <label className="editor-tabs__search"><Search size={16} /><input autoFocus placeholder="Search tabs..." aria-label="Search tabs" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <div className="editor-tabs__results">
              {filtered.map(tab => <button type="button" className="editor-tabs__result" key={tab.id} onClick={() => { onSelect(tab.id); setOpen(false); }}><FileText size={16} /><span>{tab.title}</span></button>)}
              {!filtered.length && <div className="editor-tabs__empty">{hidden.length ? "No matching tabs" : "No hidden tabs"}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}