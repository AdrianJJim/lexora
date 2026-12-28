"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, FilePlus2, Loader2, Send } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { createDeadlineAction } from "@/app/actions/deadlines";
import { sendLawyerClientMessageAction } from "@/app/actions/messages";
import { buildDocumentRequestNotes } from "@/lib/legal/matter-health";
import type { Client, Matter } from "@/types/database";

interface RequestDocumentModalProps {
  open: boolean;
  matter: Matter;
  client: Client | null;
  onClose: () => void;
  onSaved?: () => void;
}

function getDefaultDueDateIso(daysAhead = 5): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

/**
 * Acción rápida «Solicitar documentación»:
 * Reutiliza `deadlines` (tarea marcada con [DOC_PENDIENTE] / [DOC_IMPRESCINDIBLE])
 * y opcionalmente envía el aviso real al cliente mediante `client_messages`.
 */
export function RequestDocumentModal({
  open,
  matter,
  client,
  onClose,
  onSaved,
}: RequestDocumentModalProps) {
  const [docName, setDocName] = useState("");
  const [dueDate, setDueDate] = useState(() => getDefaultDueDateIso(5));
  const [criticalForUrgent, setCriticalForUrgent] = useState(false);
  const [notes, setNotes] = useState("");
  const [notifyClient, setNotifyClient] = useState(Boolean(client));
  const [clientMessage, setClientMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDocName("");
    setDueDate(getDefaultDueDateIso(5));
    setCriticalForUrgent(false);
    setNotes("");
    setNotifyClient(Boolean(client));
    setClientMessage("");
  }, [open, client]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const cleanDoc = docName.trim();
    if (cleanDoc.length < 2) {
      setError("Indica qué documento necesitas recibir.");
      return;
    }

    setLoading(true);
    try {
      const taskRes = await createDeadlineAction({
        title: `Documentación pendiente: ${cleanDoc}`.slice(0, 160),
        itemType: "tarea",
        matterId: matter.id,
        dueDate,
        graceDate: "",
        jurisdiction: matter.jurisdiction,
        calculationBasis: "",
        priority: criticalForUrgent ? "urgente" : "alta",
        notes: buildDocumentRequestNotes(notes, {
          criticalForUrgentAction: criticalForUrgent,
        }),
        visibleToClient: Boolean(client),
      });

      if (!taskRes.ok) {
        setError(
          taskRes.error ?? "No se pudo registrar la solicitud de documentación."
        );
        return;
      }

      if (notifyClient && client) {
        const bodyText =
          clientMessage.trim() ||
          `Hola ${client.full_name}, para avanzar con el expediente ${matter.reference_number} (${matter.title}) necesitamos que nos hagas llegar la siguiente documentación: ${cleanDoc}.${
            criticalForUrgent
              ? " Es imprescindible para una actuación urgente próxima."
              : ""
          } Gracias.`;

        const msgRes = await sendLawyerClientMessageAction({
          clientId: client.id,
          matterId: matter.id,
          channel: "portal",
          body: bodyText,
        });

        if (!msgRes.ok) {
          setError(
            `Solicitud registrada, pero no se pudo enviar el aviso al cliente: ${
              msgRes.error ?? "error desconocido"
            }`
          );
          onSaved?.();
          return;
        }
      }

      onSaved?.();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title="Solicitar documentación"
      description="Registra la documentación pendiente en el expediente y, si quieres, avisa al cliente en su portal."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="req-doc-name"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Documento solicitado *
          </label>
          <input
            id="req-doc-name"
            type="text"
            required
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            placeholder="Ej.: Contrato firmado, poder notarial o justificante de pago"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="req-doc-due"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Fecha prevista de recepción *
          </label>
          <input
            id="req-doc-due"
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <label className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]/50 px-3.5 py-3 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={criticalForUrgent}
            onChange={(e) => setCriticalForUrgent(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-danger)]"
          />
          <span>
            <strong className="text-[var(--dd-danger)]">
              Imprescindible para una actuación urgente
            </strong>
            <br />
            Marcará el expediente en rojo hasta que la documentación esté
            disponible y la solicitud se marque como cumplida.
          </span>
        </label>

        <div className="space-y-1.5">
          <label
            htmlFor="req-doc-notes"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Notas internas{" "}
            <span className="text-[var(--dd-text-muted)]">(opcional)</span>
          </label>
          <textarea
            id="req-doc-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalles sobre el trámite para el que hace falta"
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        {client && (
          <div className="space-y-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5">
            <label className="flex items-start gap-2.5 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyClient}
                onChange={(e) => setNotifyClient(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
              />
              <span>
                <strong className="text-[var(--dd-text-primary)]">
                  Enviar aviso al cliente ({client.full_name})
                </strong>
                <br />
                Se publicará directamente en su portal y en Mensajes del
                expediente.
              </span>
            </label>

            {notifyClient && (
              <textarea
                rows={3}
                value={clientMessage}
                onChange={(e) => setClientMessage(e.target.value)}
                placeholder="Personaliza el mensaje al cliente (si lo dejas vacío, se enviará un texto claro automático)."
                className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            )}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !docName.trim() || !dueDate}
            aria-busy={loading}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Registrando...</span>
              </>
            ) : notifyClient && client ? (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Registrar y avisar al cliente</span>
              </>
            ) : (
              <>
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>Registrar solicitud</span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
