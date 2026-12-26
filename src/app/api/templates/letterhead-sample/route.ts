import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { buildDocxFromText } from "@/lib/templates/docx";
import { formatDateInSpanishLong } from "@/lib/templates/variables";
import type { LetterheadConfig, Profile } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      letterhead?: Partial<LetterheadConfig>;
      barAssociation?: string;
      firmCity?: string;
    };

    const { data: profileData } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    const profile = (profileData as Profile | null) ?? null;
    const firmName = profile?.firm_name?.trim() || "Despacho Jurídico";
    const lawyerName = profile?.full_name?.trim() || "Letrado/a del despacho";
    const barNum = profile?.bar_number?.trim() || "00000";
    const barAssoc =
      body.barAssociation?.trim() ||
      profile?.bar_association?.trim() ||
      "Ilustre Colegio de la Abogacía";
    const city =
      body.firmCity?.trim() || profile?.firm_city?.trim() || "Madrid";

    const sampleBody = `AL JUZGADO DE PRIMERA INSTANCIA N.º 1 DE ${city.toUpperCase()}

Procedimiento: Juicio Ordinario (muestra de membrete)
Autos n.º: 123/2026
NIG: 2807942120260000001

D./D.ª Carmen Delgado Ruiz, Procuradora de los Tribunales, en nombre y representación de D. Juan Ejemplo Pérez, bajo la dirección letrada de D./D.ª ${lawyerName}, colegiado/a n.º ${barNum} del ${barAssoc}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Este documento es un ejemplo real en formato Word (.docx) generado con la configuración actual del membrete de ${firmName}: logotipo, posición, ancho, cabecera, pie de página, numeración, tipografía, tamaño e interlineado.

SEGUNDO.— Todos los escritos generados desde plantillas de texto, las hojas de encargo y los borradores redactados con Lexor IA saldrán automáticamente con este mismo diseño. Cuando falte algún dato del expediente, aparecerá resaltado así: [COMPLETAR: Dato de muestra].

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este documento de muestra y verifique la correcta presentación visual del membrete del despacho.

Es Justicia que pido en ${city}, a ${formatDateInSpanishLong(new Date())}.

Fdo.: D./D.ª ${lawyerName} (Col. ${barNum} · ${barAssoc})
${firmName}`;

    const docxBuffer = await buildDocxFromText({
      title: `Ejemplo de membrete — ${firmName}`,
      bodyText: sampleBody,
      firmProfile: profile,
      letterheadOverride: body.letterhead,
    });

    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": 'attachment; filename="ejemplo-membrete-lexora.docx"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo generar el ejemplo en Word." },
      { status: 500 }
    );
  }
}
