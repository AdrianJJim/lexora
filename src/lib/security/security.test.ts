import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import {
  buildContentDisposition,
  sanitizePreviewHtml,
} from "@/lib/documents/preview-html";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import { normalizeLetterheadConfig } from "@/lib/crm/constants";
import { readZipEntries, validateAndInspectDocx } from "@/lib/templates/docx";
import { buildZipArchive } from "@/lib/documents/zip";
import { buildClientsExcelCsv } from "@/lib/crm/csv";
import { createPiiSession } from "@/lib/ai/anonymizer";
import { strongPasswordSchema } from "@/lib/validation/auth";
import { canUserAccessMatterContext } from "@/lib/review/context-loader";
import { generateInviteCode } from "@/lib/validation/portal";
import {
  isBlockedHostname,
  isPrivateOrReservedIp,
  sanitizeInternalRedirectPath,
  sanitizeSafeImageUrl,
} from "@/lib/security/url-guard";
import { validateUploadedFileSignature } from "@/lib/security/magic-bytes";
import { checkRateLimit } from "@/lib/security/rate-limit";

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function readAllMigrations(): string {
  const dir = path.join(ROOT, "supabase", "migrations");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => `-- FILE: ${f}\n${fs.readFileSync(path.join(dir, f), "utf8")}`)
    .join("\n\n");
}

describe("Seguridad 1 — Autenticación, contraseñas, cookies, redirecciones y secretos", () => {
  it("rechaza contraseñas débiles y acepta contraseñas robustas", () => {
    expect(strongPasswordSchema.safeParse("12345678").success).toBe(false);
    expect(strongPasswordSchema.safeParse("password").success).toBe(false);
    expect(strongPasswordSchema.safeParse("Password1").success).toBe(false);
    expect(strongPasswordSchema.safeParse("Str0ng!Pass").success).toBe(true);
  });

  it("genera códigos de invitación con entropía CSPRNG y formato estricto", () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateInviteCode()));
    expect(codes.size).toBe(50);
    for (const c of codes) {
      expect(c).toMatch(/^LX-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    }
  });

  it("bloquea Open Redirects en rutas internas (/app y /portal)", () => {
    expect(sanitizeInternalRedirectPath("//evil.com/app", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("https://evil.com", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("/app@evil.com", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("/app\\evil.com", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("/application", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("/portal/firmas", "/app")).toBe("/app");
    expect(sanitizeInternalRedirectPath("/app/expedientes/123?tab=docs", "/app")).toBe(
      "/app/expedientes/123?tab=docs"
    );
    expect(sanitizeInternalRedirectPath("/portal/documentos", "/portal")).toBe(
      "/portal/documentos"
    );
  });

  it("no contiene claves de API ni SERVICE_ROLE hardcodeadas en src/", () => {
    const srcFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
          srcFiles.push(full);
        }
      }
    };
    walk(path.join(ROOT, "src"));
    const allSrc = srcFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
    expect(allSrc).not.toMatch(/AIza[0-9A-Za-z\-_]{30,}/);
    expect(allSrc).not.toMatch(
      /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/
    );
    expect(allSrc).not.toMatch(/NEXT_PUBLIC_.*(SECRET|SERVICE_ROLE|GEMINI)/i);
  });

  it("configura el flag Secure en cookies de auth/OAuth en producción", () => {
    const callbackSrc = readRepoFile("src/app/auth/callback/route.ts");
    const prepareOauthSrc = readRepoFile("src/app/api/portal/prepare-oauth/route.ts");
    expect(callbackSrc).toMatch(/secure:\s*IS_PROD/);
    expect(prepareOauthSrc).toMatch(/secure:\s*isProd/);
  });
});

describe("Seguridad 2 — Autorización, aislamiento multi-tenant y Supabase RLS", () => {
  const allSql = readAllMigrations();

  it("activa Row Level Security (RLS) en todas las tablas de public.*", () => {
    const createdTables = [
      ...allSql.matchAll(/create table if not exists public\.([a-z0-9_]+)/gi),
    ].map((m) => m[1]);
    expect(createdTables.length).toBeGreaterThanOrEqual(15);
    for (const tbl of createdTables) {
      expect(
        allSql,
        `Falta ENABLE ROW LEVEL SECURITY en public.${tbl}`
      ).toMatch(new RegExp(`alter table public\\.${tbl}\\s+enable row level security`, "i"));
    }
  });

  it("bloquea el acceso cruzado entre despachos y expedientes reservados", () => {
    expect(
      canUserAccessMatterContext({
        matter: { user_id: "lawyer-a", access_level: "despacho", authorized_members: [] },
        actorUserId: "lawyer-b",
      }).allowed
    ).toBe(false);

    expect(
      canUserAccessMatterContext({
        matter: {
          user_id: "lawyer-a",
          access_level: "reservado",
          authorized_members: ["socio@despacho.es"],
        },
        actorUserId: "lawyer-a",
        actorEmail: "junior@despacho.es",
        actorName: "Junior",
      }).allowed
    ).toBe(false);
  });

  it("impide escalada de privilegios client -> lawyer en public.profiles (trigger + RLS)", () => {
    const updatePolicy =
      allSql.match(/create policy "profiles_update_own"[^;]*;/gi)?.at(-1) ?? "";
    expect(allSql).toMatch(/create or replace function public\.profiles_protect_role/i);
    expect(allSql).toMatch(/new\.role is distinct from old\.role/i);
    expect(updatePolicy).toMatch(/\brole\s*=/i);
  });

  it("excluye registros en papelera (deleted_at) en políticas RLS del Portal y Storage", () => {
    const deadlinesPolicy =
      allSql.match(/create policy "deadlines_select_portal"[^;]*;/gi)?.at(-1) ?? "";
    const activitiesPolicy =
      allSql.match(/create policy "activities_select_portal"[^;]*;/gi)?.at(-1) ?? "";
    const storagePolicy =
      allSql.match(/create policy "storage_documents_select_own"[^;]*;/gi)?.at(-1) ?? "";

    expect(deadlinesPolicy).toMatch(/deleted_at\s+is\s+null/i);
    expect(activitiesPolicy).toMatch(/m\.deleted_at\s+is\s+null/i);
    expect(storagePolicy).toMatch(/d\.deleted_at\s+is\s+null/i);
  });

  it("verifica pertenencia de matter_id en mensajes del portal y entropía en tokens", () => {
    const msgInsertPolicy =
      allSql.match(/create policy "client_messages_portal_insert"[^;]*;/gi)?.at(-1) ?? "";
    expect(msgInsertPolicy).toMatch(/m\.id\s*=\s*client_messages\.matter_id/i);
    expect(allSql).toMatch(/\^lx_pt_\[0-9a-f\]\{32,128\}\$/);
  });

  it("calcula SHA-256 autoritativamente en PostgreSQL y valida firma PNG base64 en sign_signature_request_by_token", () => {
    const migration012 = readRepoFile("supabase/migrations/012_security_hardening.sql");
    expect(migration012).toMatch(/encode\(digest\(convert_to\(v_canonical,\s*'UTF8'\),\s*'sha256'\),\s*'hex'\)/i);
    expect(migration012).toMatch(/\^data:image\/png;base64,\[A-Za-z0-9\+\/=\]\+\$/);
  });

  it("valida explícitamente rol 'lawyer' en todas las Server Actions del despacho", () => {
    const lawyerActionFiles = [
      "src/app/actions/clients.ts",
      "src/app/actions/matters.ts",
      "src/app/actions/documents.ts",
      "src/app/actions/deadlines.ts",
      "src/app/actions/contacts.ts",
      "src/app/actions/holidays.ts",
      "src/app/actions/templates.ts",
      "src/app/actions/messages.ts",
    ];
    for (const file of lawyerActionFiles) {
      expect(readRepoFile(file), `${file} debe comprobar getUserRole`).toMatch(
        /getUserRole/
      );
    }
  });
});

describe("Seguridad 3 — XSS, saneado HTML y cabeceras HTTP", () => {
  it("neutraliza vectores XSS avanzados en sanitizePreviewHtml preservando formato legítimo", () => {
    const vectors = [
      '<script>alert(1)</script>',
      '<img/onerror="alert(1)" src=x>',
      '<svg onload="alert(1)"></svg>',
      '<math><mtext><script>alert(1)</script></mtext></math>',
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<a href="javascript:alert(1)">click</a>',
      '<a href="data:text/html,<script>alert(1)</script>">click</a>',
      '<a href="java&#x09;script:alert(1)">click</a>',
      '<a href="vbscript:msgbox(1)">click</a>',
    ];

    for (const vec of vectors) {
      const sanitized = sanitizePreviewHtml(vec);
      expect(sanitized, `Vector no neutralizado: ${vec}`).not.toMatch(
        /<script|<svg|<iframe|<math|onerror|onload|javascript:|data:text\/html|java&#x09;script|vbscript:/i
      );
    }

    const safe = sanitizePreviewHtml(
      '<p><strong>Escrito</strong> con <a href="https://www.boe.es">enlace oficial</a></p>'
    );
    expect(safe).toContain("<p><strong>Escrito</strong>");
    expect(safe).toContain('href="https://www.boe.es"');
    expect(safe).toContain('rel="noopener noreferrer"');
  });

  it("rechaza esquemas peligrosos e IPs privadas en logo_url y membrete", () => {
    const normalized = normalizeLetterheadConfig({
      logo_url: "javascript:alert(1)",
      secondary_logo_url: "http://169.254.169.254/latest/meta-data/",
    });
    expect(normalized.logo_url).toBe("");
    expect(normalized.secondary_logo_url).toBe("");

    const html = buildLetterheadPrintHtml({
      title: "Escrito",
      bodyText: "Cuerpo",
      letterheadOverride: { logo_url: "javascript:alert(1)" },
    });
    expect(html).not.toContain("javascript:");
  });

  it("configura cabeceras HTTP de seguridad globales y CSP estricta en preview documental", () => {
    const nextConfig = readRepoFile("next.config.ts");
    expect(nextConfig).toMatch(/X-Content-Type-Options/);
    expect(nextConfig).toMatch(/X-Frame-Options/);
    expect(nextConfig).toMatch(/Content-Security-Policy/);
    expect(nextConfig).toMatch(/Referrer-Policy/);
    expect(nextConfig).toMatch(/Permissions-Policy/);
    expect(nextConfig).toMatch(/Strict-Transport-Security/);

    const docRoute = readRepoFile("src/app/api/documents/[id]/route.ts");
    expect(docRoute).toMatch(/Content-Security-Policy/);
    expect(docRoute).toMatch(/X-Content-Type-Options.*nosniff/);
  });

  it("sanitiza CRLF y comillas en Content-Disposition", () => {
    const header = buildContentDisposition("attachment", 'doc"\r\nX-Injected: 1.pdf');
    expect(header).not.toContain("\r");
    expect(header).not.toContain("\n");
    expect(header).not.toContain("X-Injected:");
    expect(header).toMatch(/^attachment; filename="[^"]+"; filename\*=UTF-8''/);
  });
});

describe("Seguridad 4 — Anti-SSRF, Magic Bytes, ZIP Bombs e Inyección CSV", () => {
  it("bloquea IPs privadas, loopback, metadata cloud y URLs inseguras (SSRF)", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);

    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedHostname("2130706433")).toBe(true);
    expect(isBlockedHostname("example.supabase.co")).toBe(false);

    expect(sanitizeSafeImageUrl("http://example.com/logo.png")).toBe("");
    expect(sanitizeSafeImageUrl("https://169.254.169.254/latest")).toBe("");
    expect(sanitizeSafeImageUrl("https://user:pass@example.com/a.png")).toBe("");
    expect(
      sanitizeSafeImageUrl(
        "https://demo.supabase.co/storage/v1/object/public/avatars/logo.png"
      )
    ).toBe("https://demo.supabase.co/storage/v1/object/public/avatars/logo.png");
  });

  it("valida magic bytes de archivos subidos y rechaza HTML/binarios disfrazados", () => {
    const fakeHtml = Buffer.from("<html><script>alert(1)</script></html>");
    expect(
      validateUploadedFileSignature(fakeHtml, "application/pdf", "fake.pdf").ok
    ).toBe(false);
    expect(
      validateUploadedFileSignature(fakeHtml, "image/png", "fake.png").ok
    ).toBe(false);
    expect(
      validateUploadedFileSignature(fakeHtml, "image/jpeg", "fake.jpg").ok
    ).toBe(false);
    expect(
      validateUploadedFileSignature(
        fakeHtml,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "fake.docx"
      ).ok
    ).toBe(false);
    expect(
      validateUploadedFileSignature(Buffer.from([0x41, 0x00, 0x42]), "text/plain", "bin.txt").ok
    ).toBe(false);

    expect(
      validateUploadedFileSignature(Buffer.from("%PDF-1.7\n..."), "application/pdf", "ok.pdf").ok
    ).toBe(true);
    expect(
      validateUploadedFileSignature(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
        "image/png",
        "ok.png"
      ).ok
    ).toBe(true);
    expect(
      validateUploadedFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg", "ok.jpg").ok
    ).toBe(true);
  });

  it("rechaza macros .docm/.bin, bloquea Zip Slip y detiene ZIP bombs", () => {
    const fakeMacroZip = buildZipArchive([
      { path: "word/document.xml", data: Buffer.from("<w:document/>") },
      { path: "word/vbaProject.bin", data: Buffer.from("VBA") },
    ]);
    expect(validateAndInspectDocx(fakeMacroZip, "contrato.docx").ok).toBe(false);
    expect(validateAndInspectDocx(Buffer.from("x"), "contrato.docm").ok).toBe(false);

    const zipSlip = buildZipArchive([
      { path: "../../../etc/passwd", data: Buffer.from("test") },
    ]);
    const entries = readZipEntries(zipSlip);
    expect(entries[0].path).toBe("etc/passwd");
    expect(entries[0].path).not.toContain("..");

    // ZIP bomb sintética: 20 MB comprimidos a ~20 KB
    const bombEntry = Buffer.alloc(20 * 1024 * 1024, 0x41);
    const tinyBombZip = buildZipArchive([
      { path: "word/document.xml", data: bombEntry },
    ]);
    expect(tinyBombZip.length).toBeLessThan(50_000);
    expect(() => readZipEntries(tinyBombZip)).toThrow();
  });

  it("neutraliza CSV Formula Injection (CWE-1236) al exportar a Excel", () => {
    const csv = buildClientsExcelCsv([
      {
        id: "1",
        user_id: "u1",
        full_name: "=CMD|' /C calc'!A0",
        client_type: "individual",
        tax_id: "12345678Z",
        email: "a@b.es",
        phone: "+34 600 111 222",
        address: "",
        city: "",
        status: "active",
        rgpd_consent: true,
        notes: '+HYPERLINK("http://evil.com")',
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      } as never,
    ]);
    expect(csv).toContain("'=CMD");
    expect(csv).toContain("'+HYPERLINK");
    expect(csv).not.toMatch(/(^|;)"?=/m);
  });
});

describe("Seguridad 5 — Privacidad PII, Rate Limiting y superficie pública", () => {
  it("pseudonimiza y rehidrata datos personales sensibles en createPiiSession", () => {
    const pii = createPiiSession([
      { role: "CLIENTE", value: "Carlos Mendoza Ruiz" },
      { role: "CONTRARIO", value: "Inmobiliaria Norte SL" },
    ]);
    const original =
      "Cliente Carlos Mendoza Ruiz (12345678Z, carlos@test.es, +34 612 345 678, ES91 2100 0418 4502 0005 1332) contra Inmobiliaria Norte SL (B12345678).";
    const masked = pii.anonymize(original);
    expect(masked).not.toContain("Carlos Mendoza Ruiz");
    expect(masked).not.toContain("12345678Z");
    expect(masked).not.toContain("carlos@test.es");
    expect(masked).not.toContain("612 345 678");
    expect(masked).not.toContain("ES91 2100");
    expect(masked).not.toContain("Inmobiliaria Norte SL");
    expect(pii.rehydrate(masked)).toBe(original);
  });

  it("aplica rate limiting acotado y está integrado en todos los endpoints públicos", () => {
    const ns = `test-rl-${Date.now()}`;
    expect(checkRateLimit(ns, "ip-1", { windowMs: 60_000, maxRequests: 2 }).allowed).toBe(true);
    expect(checkRateLimit(ns, "ip-1", { windowMs: 60_000, maxRequests: 2 }).allowed).toBe(true);
    const blocked = checkRateLimit(ns, "ip-1", { windowMs: 60_000, maxRequests: 2 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(checkRateLimit(ns, "ip-2", { windowMs: 60_000, maxRequests: 2 }).allowed).toBe(true);

    const publicRoutes = [
      "src/app/api/call-requests/route.ts",
      "src/app/api/portal/signatures/sign/route.ts",
      "src/app/api/portal/signatures/[token]/pdf/route.ts",
      "src/app/api/portal/connector/[token]/route.ts",
      "src/app/api/ai/public-chat/route.ts",
      "src/app/api/portal/verify-invite/route.ts",
    ];
    for (const route of publicRoutes) {
      expect(readRepoFile(route), `${route} debe aplicar checkRateLimit`).toMatch(
        /checkRateLimit/
      );
    }
  });

  it("protege updateAvatarUrlAction con sanitizeSafeImageUrl y minimiza /api/health público", () => {
    const profileActions = readRepoFile("src/app/actions/profile.ts");
    expect(profileActions).toMatch(/sanitizeSafeImageUrl/);

    const healthRoute = readRepoFile("src/app/api/health/route.ts");
    expect(healthRoute).toMatch(/getUserRole/);
  });
});
