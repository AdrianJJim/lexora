import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateAndSaveMatterDocument,
  previewTemplateForMatter,
} from "@/lib/templates/server-generator";
import type { TemplateType } from "@/types/database";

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

    const body = (await request.json()) as {
      mode?: "preview" | "generate";
      templateId?: string;
      matterId?: string;
      extraText?: string;
      customTitle?: string;
      rawContent?: string;
      templateType?: TemplateType;
    };

    const mode = body.mode === "preview" ? "preview" : "generate";
    const matterId = body.matterId?.trim();
    const templateId = body.templateId?.trim();
    const extraText = typeof body.extraText === "string" ? body.extraText : "";

    if (!matterId) {
      return NextResponse.json(
        { ok: false, error: "Selecciona un expediente." },
        { status: 400 }
      );
    }

    if (mode === "preview") {
      if (!templateId) {
        return NextResponse.json(
          { ok: false, error: "Selecciona una plantilla para probar." },
          { status: 400 }
        );
      }
      const preview = await previewTemplateForMatter({
        supabase,
        userId: user.id,
        templateId,
        matterId,
        extraText,
      });
      if (!preview.ok) {
        return NextResponse.json(
          { ok: false, error: preview.error ?? "No se pudo previsualizar." },
          { status: 400 }
        );
      }
      return NextResponse.json(preview);
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Verifica tu correo electrónico antes de generar y guardar escritos.",
        },
        { status: 403 }
      );
    }

    const generated = await generateAndSaveMatterDocument({
      supabase,
      userId: user.id,
      matterId,
      templateId,
      customTitle: body.customTitle,
      rawContent: body.rawContent,
      extraText,
      templateTypeOverride: body.templateType,
      createdByAi: false,
    });

    if (!generated.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: generated.error ?? "No se pudo generar el escrito.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(generated);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al procesar el escrito." },
      { status: 500 }
    );
  }
}
