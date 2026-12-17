const COOKIE_NAME = 'ct_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const encoder = new TextEncoder();

// Simple in-isolate rate limiter for login attempts
const loginAttempts = new Map();
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSha256(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

/**
 * Constant-time string comparison via fixed-length HMAC digest comparison.
 */
export async function safeEqual(a, b, keyMaterial = 'ct-compare-key') {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }
  const [da, db] = await Promise.all([
    hmacSha256(keyMaterial, a),
    hmacSha256(keyMaterial, b),
  ]);
  if (da.length !== db.length) return false;
  let diff = 0;
  for (let i = 0; i < da.length; i++) {
    diff |= da[i] ^ db[i];
  }
  return diff === 0;
}

export function checkLoginRateLimit(clientKey) {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry) return { allowed: true };
  if (entry.lockedUntil && now < entry.lockedUntil) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }
  if (entry.lockedUntil && now >= entry.lockedUntil) {
    loginAttempts.delete(clientKey);
  }
  return { allowed: true };
}

export function recordLoginFailure(clientKey) {
  const entry = loginAttempts.get(clientKey) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCKOUT_MS;
    entry.count = 0;
  }
  loginAttempts.set(clientKey, entry);
}

export function clearLoginFailures(clientKey) {
  loginAttempts.delete(clientKey);
}

export async function createSessionToken(sessionSecret) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `v1.${exp}`;
  const sig = toBase64Url(await hmacSha256(sessionSecret, payload));
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token, sessionSecret) {
  if (!token || !sessionSecret) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = toBase64Url(await hmacSha256(sessionSecret, payload));
  return safeEqual(parts[2], expectedSig, sessionSecret);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    cookies[k] = v;
  }
  return cookies;
}

export function buildSessionCookie(token, isHttps) {
  const attrs = [
    `${COOKIE_NAME}=${token}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearCookie(isHttps) {
  const attrs = [
    `${COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export async function isAuthenticated(request, env) {
  // 1. Check Bearer API key (for iOS Shortcuts webhook & Scriptable widget)
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ') && env.API_KEY) {
    const providedKey = authHeader.slice(7).trim();
    if (await safeEqual(providedKey, env.API_KEY, env.SESSION_SECRET || 'api-key')) {
      return { ok: true, mode: 'api_key' };
    }
  }

  // 2. Check HttpOnly signed session cookie (for PWA browser)
  const cookies = parseCookies(request.headers.get('Cookie'));
  const sessionToken = cookies[COOKIE_NAME];
  if (sessionToken && env.SESSION_SECRET) {
    if (await verifySessionToken(sessionToken, env.SESSION_SECRET)) {
      return { ok: true, mode: 'cookie' };
    }
  }

  return { ok: false, mode: null };
}
