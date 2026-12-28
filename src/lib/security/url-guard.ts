/**
 * Utilidades puras de validación de URLs e IPs (compatibles con navegador y Node.js)
 * para prevenir XSS por esquemas peligrosos, Open Redirect y SSRF.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "instance-data",
]);

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

/**
 * Devuelve true si la dirección IP pertenece a rangos privados, loopback,
 * link-local (incluido AWS/GCP metadata 169.254.169.254), CGNAT o reservados.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;

  // IPv4-mapped IPv6 (ej. ::ffff:127.0.0.1 o ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (tail.includes(".")) {
      return isPrivateOrReservedIp(tail);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const mapped = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(mapped);
    }
    return true;
  }

  // IPv4 estándar
  const octets = parseIpv4Octets(ip);
  if (octets) {
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
    if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && octets[2] === 2) return true; // TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast / reserved / broadcast
    return false;
  }

  // IPv6
  if (ip.includes(":")) {
    const normalized = ip.split("%")[0];
    if (normalized === "::" || normalized === "::1") return true;
    if (
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") || // fc00::/7 (ULA)
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb") || // fe80::/10 (link-local)
      normalized.startsWith("ff") // multicast
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export function isBlockedHostname(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  // Rechazar IPv4 decimal/octal/hex entero (ej. http://2130706433/ o http://0x7f000001/)
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    return true;
  }

  // IP literal IPv4 o IPv6
  const unbracketed = host.replace(/^\[|\]$/g, "");
  if (parseIpv4Octets(unbracketed) || unbracketed.includes(":")) {
    return isPrivateOrReservedIp(unbracketed);
  }

  return false;
}

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Valida y sanea una URL de imagen segura para membretes o avatares.
 * Solo permite:
 *  - URLs https:// a hosts públicos (sin credenciales embebidas ni IPs privadas)
 *  - data:image/(png|jpeg|webp);base64,... si allowDataUri = true
 * Devuelve cadena vacía si no es segura.
 */
export function sanitizeSafeImageUrl(
  raw: string | null | undefined,
  options?: { allowDataUri?: boolean; maxDataLength?: number; maxUrlLength?: number }
): string {
  const clean = typeof raw === "string" ? raw.trim() : "";
  if (!clean) return "";

  const allowDataUri = options?.allowDataUri ?? true;
  const maxDataLength = options?.maxDataLength ?? 2_800_000; // ~2 MB en base64
  const maxUrlLength = options?.maxUrlLength ?? 2048;

  if (clean.toLowerCase().startsWith("data:")) {
    if (!allowDataUri) return "";
    if (clean.length > maxDataLength) return "";
    return SAFE_DATA_IMAGE_RE.test(clean) ? clean : "";
  }

  if (clean.length > maxUrlLength) return "";
  if (/[\u0000-\u001F\u007F]/.test(clean)) return "";

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return "";
  }

  if (parsed.protocol !== "https:") return "";
  if (parsed.username || parsed.password) return "";
  if (isBlockedHostname(parsed.hostname)) return "";

  return parsed.toString();
}

/**
 * Valida una URL de redirección interna (prevención de Open Redirect).
 */
export function sanitizeInternalRedirectPath(
  rawNext: string | null | undefined,
  allowedPrefix: "/app" | "/portal"
): string {
  if (!rawNext || typeof rawNext !== "string") return allowedPrefix;
  const trimmed = rawNext.trim();
  if (!trimmed || trimmed.length > 512) return allowedPrefix;
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return allowedPrefix;
  if (trimmed.startsWith("//")) return allowedPrefix;

  const isExact = trimmed === allowedPrefix;
  const isChild =
    trimmed.startsWith(`${allowedPrefix}/`) ||
    trimmed.startsWith(`${allowedPrefix}?`);

  if (!isExact && !isChild) return allowedPrefix;

  // Confirmar que al parsearla contra un origen dummy sigue perteneciendo al mismo origen
  try {
    const resolved = new URL(trimmed, "https://lexora.local");
    if (resolved.origin !== "https://lexora.local") return allowedPrefix;
    if (
      resolved.pathname !== allowedPrefix &&
      !resolved.pathname.startsWith(`${allowedPrefix}/`)
    ) {
      return allowedPrefix;
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return allowedPrefix;
  }
}
