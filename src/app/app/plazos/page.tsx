import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/ui/PhasePlaceholder";

export const metadata: Metadata = {
  title: "Plazos y tareas",
};

export default function PlazosPage() {
  return (
    <PhasePlaceholder
      title="Plazos y tareas"
      description="Calculadora orientativa de plazos procesales (LEC) y seguimiento de vencimientos."
      phaseLabel="Planificado en Fase 3"
      highlights={[
        "Cálculo de días hábiles según regla general LEC (arts. 130, 131, 133 y 135.5).",
        "Día de gracia hasta las 15:00 del día hábil siguiente con explicación del cómputo.",
        "Vista priorizada de vencidos, próximos 7 días y tareas vinculadas a cada expediente.",
      ]}
    />
  );
}
