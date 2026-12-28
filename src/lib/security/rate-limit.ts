/**
 * Rate limiter acotado en memoria por namespace + clave (IP/identificador),
 * con limpieza automática para evitar fugas de memoria bajo tráfico malicioso.
 */

interface RateBucketEntry {
  count: number;
  resetAt: number;
}

const MAX_KEYS_PER_NAMESPACE = 5000;
const namespaces = new Map<string, Map<string, RateBucketEntry>>();

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp.slice(0, 64);

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[0].slice(0, 64);
  }

  return "anonymous";
}

export function checkRateLimit(
  namespace: string,
  key: string,
  options: { windowMs: number; maxRequests: number }
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  let bucket = namespaces.get(namespace);
  if (!bucket) {
    bucket = new Map<string, RateBucketEntry>();
    namespaces.set(namespace, bucket);
  }

  // Purgar entradas caducadas si el mapa crece demasiado
  if (bucket.size >= MAX_KEYS_PER_NAMESPACE) {
    for (const [k, v] of bucket.entries()) {
      if (now > v.resetAt) {
        bucket.delete(k);
      }
      if (bucket.size < MAX_KEYS_PER_NAMESPACE * 0.75) break;
    }
    // Si aún supera el límite, expulsar la entrada más antigua
    if (bucket.size >= MAX_KEYS_PER_NAMESPACE) {
      const oldestKey = bucket.keys().next().value;
      if (oldestKey !== undefined) bucket.delete(oldestKey);
    }
  }

  const entry = bucket.get(key);
  if (!entry || now > entry.resetAt) {
    bucket.set(key, { count: 1, resetAt: now + options.windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, options.maxRequests - 1),
      retryAfterSeconds: Math.ceil(options.windowMs / 1000),
    };
  }

  if (entry.count >= options.maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, options.maxRequests - entry.count),
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}
