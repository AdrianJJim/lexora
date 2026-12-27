"use client";

import { translateTextToEnGb } from "./en-gb-dictionary";

interface StoredTranslation {
  original: string;
  translated: string;
}

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "CODE",
  "PRE",
  "TEXTAREA",
  "SVG",
]);

const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.hasAttribute("data-no-translate")) return true;
    curr = curr.parentElement;
  }
  return false;
}

export class DomTranslator {
  private textMap = new WeakMap<Text, StoredTranslation>();
  private attrMap = new WeakMap<Element, Record<string, StoredTranslation>>();
  private observer: MutationObserver | null = null;
  private active = false;
  private scheduled = false;
  private isMutating = false;

  enable() {
    this.active = true;
    this.translateTree(document.body);
    this.startObserver();
  }

  disable() {
    this.active = false;
    this.stopObserver();
    this.restoreTree(document.body);
  }

  destroy() {
    this.stopObserver();
  }

  private scheduleTranslate() {
    if (!this.active || this.isMutating || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.active) {
        this.translateTree(document.body);
      }
    });
  }

  private startObserver() {
    if (this.observer || typeof MutationObserver === "undefined") return;
    this.observer = new MutationObserver(() => {
      this.scheduleTranslate();
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "title", "aria-label"],
    });
  }

  private stopObserver() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  private translateTree(root: Node | null) {
    if (!root) return;
    this.isMutating = true;
    try {
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
      );

      let node: Node | null = walker.currentNode;
      while (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const textNode = node as Text;
          if (!shouldSkipElement(textNode.parentElement)) {
            this.translateTextNode(textNode);
          }
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as Element;
          if (!shouldSkipElement(el) || el.tagName === "TEXTAREA") {
            if (!el.closest("[data-no-translate]")) {
              this.translateElementAttrs(el);
            }
          }
        }
        node = walker.nextNode();
      }
    } finally {
      this.isMutating = false;
    }
  }

  private restoreTree(root: Node | null) {
    if (!root) return;
    this.isMutating = true;
    try {
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
      );

      let node: Node | null = walker.currentNode;
      while (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const textNode = node as Text;
          const stored = this.textMap.get(textNode);
          if (stored && textNode.nodeValue === stored.translated) {
            textNode.nodeValue = stored.original;
          }
          this.textMap.delete(textNode);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as Element;
          const storedAttrs = this.attrMap.get(el);
          if (storedAttrs) {
            for (const [attr, entry] of Object.entries(storedAttrs)) {
              if (el.getAttribute(attr) === entry.translated) {
                el.setAttribute(attr, entry.original);
              }
            }
            this.attrMap.delete(el);
          }
        }
        node = walker.nextNode();
      }
    } finally {
      this.isMutating = false;
    }
  }

  private translateTextNode(textNode: Text) {
    const current = textNode.nodeValue;
    if (!current || !current.trim()) return;

    const existing = this.textMap.get(textNode);
    if (existing && current === existing.translated) {
      return;
    }

    const translated = translateTextToEnGb(current);
    if (translated !== current) {
      this.textMap.set(textNode, { original: current, translated });
      textNode.nodeValue = translated;
    }
  }

  private translateElementAttrs(el: Element) {
    for (const attr of TRANSLATABLE_ATTRS) {
      const val = el.getAttribute(attr);
      if (!val || !val.trim()) continue;

      const record = this.attrMap.get(el);
      if (record?.[attr] && val === record[attr].translated) {
        continue;
      }

      const translated = translateTextToEnGb(val);
      if (translated !== val) {
        const nextRecord = record ?? {};
        nextRecord[attr] = { original: val, translated };
        this.attrMap.set(el, nextRecord);
        el.setAttribute(attr, translated);
      }
    }
  }
}
