import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/ui/PhasePlaceholder";

export const metadata: Metadata = {
  title: "Clientes",
};

export default function ClientesPage() {
  return (
    <PhasePlaceholder
      title="Clientes"
      description="Fichas de particulares y empresas vinculadas a sus expedientes y documentos."
      phaseLabel="Planificado en Fase 2"
      highlights={[
        "Alta, edición y búsqueda tolerante por nombre, NIF, correo y teléfono.",
        "Filtro por estado (Activos, Potenciales, Inactivos) y consentimiento RGPD.",
        "Acceso directo a todos los expedientes y documentos de cada cliente.",
      ]}
    />
  );
}
