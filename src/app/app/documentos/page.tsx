import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/ui/PhasePlaceholder";

export const metadata: Metadata = {
  title: "Documentos",
};

export default function DocumentosPage() {
  return (
    <PhasePlaceholder
      title="Documentos"
      description="Archivo documental persistente en Supabase Storage con visor integrado y búsqueda en texto."
      phaseLabel="Planificado en Fase 2"
      highlights={[
        "Subida de PDF, imágenes y archivos de texto asociados a cliente y/o expediente.",
        "Visor integrado sin descargar y descarga directa segura mediante URLs firmadas.",
        "Extracción automática de texto para localizar documentos por su contenido.",
      ]}
    />
  );
}
