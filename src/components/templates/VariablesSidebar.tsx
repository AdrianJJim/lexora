"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Plus, Search } from "lucide-react";
import type {
  TemplateVariableDef,
  TemplateVariableGroup,
} from "@/lib/templates/variables";
import { normalizeSearchText } from "@/lib/crm/constants";

interface VariablesSidebarProps {
  variables: TemplateVariableDef[];
  unknownVariables?: string[];
  mode?: "insert" | "copy";
  onInsertVariable?: (token: string) => void;
}

const GROUP_ORDER: TemplateVariableGroup[] = [
  "Cliente",
  "Expediente",
  "Abogado",
  "Despacho",
  "Fecha",
  "Escrito",
  "Campos personalizados",
];

export function VariablesSidebar({
  variables,
  unknownVariables = [],
  mode = "insert",
  onInsertVariable,
}: VariablesSidebarProps) {
  const [query, setQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const q = normalizeSearchText(query);
    const filtered = q
      ? variables.filter((v) =>
          normalizeSearchText(`${v.key} ${v.label} ${v.group} ${v.description}`).includes(q)
        )
      : variables;

    const map = new Map<TemplateVariableGroup, TemplateVariableDef[]>();
    for (const group of GROUP_ORDER) {
      const list = filtered.filter((v) => v.group === group);
      if (list.length > 0) map.set(group, list);
    }
    return map;
  }, [variables, query]);

  async function handleSelect(v: TemplateVariableDef) {
    const token = `{{${v.key}}}`;
    if (mode === "insert" && onInsertVariable) {
      onInsertVariable(token);
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopiedKey(v.key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="space-y-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-primary)]">
            Variables automáticas
          </h3>
          <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-muted)] tabular-nums">
            {variables.length}
          </span>
        </div>
        <p className="text-[11px] text-[var(--dd-text-secondary)]">
          {mode === "insert"
            ? "Pulsa una variable para insertarla donde está el cursor."
            : "Pulsa una variable para copiarla y pegarla en tu Word."}
        </p>
      </div>

      {unknownVariables.length > 0 && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-2.5 text-xs text-[var(--dd-warning)] space-y-1"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Variables no reconocidas</span>
          </div>
          <p className="text-[11px] leading-snug">
            Revisa si has escrito mal:{" "}
            {unknownVariables.map((u) => `{{${u}}}`).join(", ")}.
          </p>
        </div>
      )}

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dd-text-muted)]"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar variable..."
          aria-label="Buscar variable automática"
          className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] py-1.5 pl-8 pr-3 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
        />
      </div>

      <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
        {grouped.size === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--dd-text-muted)]">
            Ninguna variable coincide con «{query}».
          </p>
        ) : (
          Array.from(grouped.entries()).map(([group, list]) => (
            <div key={group} className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--dd-text-muted)]">
                {group}
              </p>
              <div className="space-y-1">
                {list.map((v) => {
                  const isCopied = copiedKey === v.key;
                  return (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => handleSelect(v)}
                      title={v.description}
                      className="group flex w-full items-center justify-between gap-2 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-left transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-primary-soft)] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-semibold text-[var(--dd-primary)]">
                          {`{{${v.key}}}`}
                        </p>
                        <p className="truncate text-[11px] text-[var(--dd-text-secondary)]">
                          {v.label}
                        </p>
                      </div>
                      <span className="shrink-0 text-[var(--dd-text-muted)] group-hover:text-[var(--dd-primary)]">
                        {mode === "insert" ? (
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : isCopied ? (
                          <Check
                            className="h-3.5 w-3.5 text-[var(--dd-success)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
