import { lookup } from "node:dns/promises";
import {
  isBlockedHostname,
  isPrivateOrReservedIp,
  sanitizeSafeImageUrl,
} from "./url-guard";

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Descarga una imagen remota de forma segura en servidor (anti-SSRF):
 * - Exige esquema https:// y host público
 * - Resuelve DNS y verifica que TODAS las IPs resueltas sean públicas
 * - Deshabilita redirecciones HTTP (redirect: "error") para evitar saltos a metadata/localhost
 * - Aplica timeout y límite estricto de bytes
 */
export async function fetchSafeRemoteImage(
  rawUrl: string,
  options?: { maxBytes?: number; timeoutMs?: number }
): Promise<{ data: Buffer; contentType: string } | null> {
  const safeUrl = sanitizeSafeImageUrl(rawUrl, { allowDataUri: false });
  if (!safeUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(safeUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" || isBlockedHostname(parsed.hostname)) {
    return null;
  }

  // Verificar resolución DNS contra rangos privados/loopback/metadata
  try {
    const addresses = await lookup(parsed.hostname, { all: true, verbatim: true });
    if (!addresses || addresses.length === 0) return null;
    for (const addr of addresses) {
      if (isPrivateOrReservedIp(addr.address)) {
        return null;
      }
    }
  } catch {
    return null;
  }

  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "image/png,image/jpeg,image/webp",
      },
    });
    if (!res.ok) return null;

    const declaredLen = Number(res.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    const data = Buffer.from(arrayBuffer);
    if (data.length === 0 || data.length > maxBytes) return null;

    return {
      data,
      contentType: (res.headers.get("content-type") ?? "").toLowerCase(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
