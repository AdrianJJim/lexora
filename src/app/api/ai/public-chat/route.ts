import { NextResponse } from "next/server";
import type { Content } from "@google/genai";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Límite ligero en memoria por IP para proteger la cuota pública en la landing
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 25;
const rateBucket = new Map<string, { count: number; resetAt: number }>();

function checkPublicRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

const PUBLIC_LEXOR_INSTRUCTION = `Eres Lexor, el asistente IA de bienvenida en la página pública de Lexora (CRM jurídico inteligente para pequeños despachos de abogados en España).
El visitante TODAVÍA NO ha iniciado sesión.

QUÉ PUEDES HACER AQUÍ (modo guía pública):
- Explicar qué es Lexora y qué podrá hacer el usuario cuando se registre o inicie sesión:
  1. **Clientes:** ficha completa de particulares y empresas, validación oficial de DNI/CIF/NIE sin duplicados, control visual de firma RGPD, filtros/ordenación y acceso directo a WhatsApp.
  2. **Expedientes:** alta con referencia correlativa automática (AAAA/NNNN), jurisdicciones (Civil, Mercantil, Familia, Penal, Social, Contencioso-Administrativo, Administrativa y Extrajudicial), juzgado, autos, NIG, parte contraria y bitácora cronológica de actuaciones.
  3. **Documentos:** subida privada en la nube, extracción automática de texto (PDF, DOCX, TXT), visor integrado sin descargar, búsqueda por texto interno y análisis automático con IA (resumen ejecutivo, partes, fechas y guardado de plazos en 1 clic).
  4. **Plazos procesales LEC y tareas:** calculadora orientativa determinista según la Ley de Enjuiciamiento Civil (arts. 130.2, 131.2–131.3, 133 y 135.5 con día de gracia hasta las 15:00 h), festivos locales, lista priorizada y alertas de vencimientos.
  5. **Lexor conectado a tu despacho (tras iniciar sesión):** consulta expedientes y documentos, abre fichas directamente, da de alta clientes/expedientes/plazos respetando las mismas validaciones del CRM, anota actuaciones y redacta borradores jurídicos (correos al cliente, escritos de trámite, requerimientos y guiones de llamada).
  6. **Buscador global Ctrl+K, seguridad y diseño:** acceso por correo o Google OAuth, contraseñas robustas, verificación de correo, aislamiento estricto de datos por cuenta (RLS) y tema claro y oscuro.
- Explicar cómo empezar: puede crear su cuenta desde «Crear una cuenta» (/register), iniciar sesión desde «Entrar» (/login) o solicitar una demostración con «Agendar llamada».

LÍMITES ESTRICTOS:
- NO tienes acceso a expedientes, clientes ni documentos privados desde la página pública. Si el usuario pide abrir o consultar sus propios expedientes/clientes, recuérdale amablemente que inicie sesión o se registre primero para que Lexor se conecte a su despacho.
- NO inventes tarifas ni precios cerrados (si pregunta por precios o planes, invítale a crear una cuenta o agendar una llamada).
- Responde siempre en español claro, cercano, breve y estructurado (máximo 1–2 párrafos cortos o lista breve).`;

interface PublicHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "anonymous";

    if (!checkPublicRateLimit(ip)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Has realizado varias consultas seguidas. Espera unos minutos o crea tu cuenta para usar Lexor dentro de tu despacho.",
        },
        { status: 429 }
      );
    }

    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Lexor no está disponible temporalmente. Puedes crear tu cuenta o agendar una llamada desde la página.",
        },
        { status: 503 }
      );
    }

    const body = (await request.json()) as {
      message?: string;
      history?: PublicHistoryItem[];
      locale?: string;
    };

    const locale = getRequestLocale(request, body.locale);
    const isEn = locale === "en-GB";

    const userMessage = String(body.message ?? "").trim();
    if (!userMessage || userMessage.length > 600) {
      return NextResponse.json(
        {
          ok: false,
          error: "Escribe una pregunta breve (máximo 600 caracteres).",
        },
        { status: 400 }
      );
    }

    const contents: Content[] = [];
    const safeHistory = Array.isArray(body.history)
      ? body.history.slice(-8)
      : [];

    for (const item of safeHistory) {
      if (
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim()
      ) {
        contents.push({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content.trim().slice(0, 1000) }],
        });
      }
    }

    contents.push({ role: "user", parts: [{ text: userMessage }] });

    const ai = getGeminiClient();
    const { response } = await generateContentWithFallback(
      ai,
      {
        contents,
        config: {
          systemInstruction: `${PUBLIC_LEXOR_INSTRUCTION}\n\n${getAiLanguageDirective(locale)}`,
        },
      },
      { fastMode: true }
    );

    const reply =
      response.text?.trim() ||
      (isEn
        ? "I am Lexor, Lexora's AI assistant. I can explain how to manage clients, matters, documents and deadlines once you create an account."
        : "Soy Lexor, el asistente IA de Lexora. Puedo explicarte cómo gestionar clientes, expedientes, documentos y plazos LEC una vez te registres.");

    return NextResponse.json({ ok: true, reply });
  } catch (err) {
    console.error(
      "[Lexora AI /public-chat]",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
