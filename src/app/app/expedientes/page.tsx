import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/ui/PhasePlaceholder";

export const metadata: Metadata = {
  title: "Expedientes",
};

export default function ExpedientesPage() {
  return (
    <PhasePlaceholder
      title="Expedientes"
      description="Asuntos jurídicos con datos procesales, bitácora de actuaciones y documentación asociada."
      phaseLabel="Planificado en Fase 2"
      highlights={[
        "Listado filtrable por estado, jurisdicción y texto libre (título, número, autos, contrario).",
        "Ficha unificada con datos judiciales, bitácora cronológica, documentos y plazos.",
        "Creación rápida de expediente desde la propia lista o desde la ficha de un cliente.",
      ]}
    />
  );
}
