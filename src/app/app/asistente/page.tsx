import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/ui/PhasePlaceholder";

export const metadata: Metadata = {
  title: "Asistente IA",
};

export default function AsistentePage() {
  return (
    <PhasePlaceholder
      title="Asistente IA"
      description="Consulta expedientes, ejecuta acciones reales en el despacho y redacta borradores."
      phaseLabel="Planificado en Fase 4"
      highlights={[
        "Consultas sobre clientes, expedientes, plazos y texto de documentos del despacho.",
        "Acciones directas (tool calling): anotar actuaciones en bitácora y crear tareas/plazos.",
        "Lectura automática de resoluciones y borradores de correos/escritos desde el expediente.",
      ]}
    />
  );
}
