import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
    nonceHash: string;
    expiresAt: number;
}

interface MicrosoftSessionEntry {
    accessToken: string;
    refreshToken?: string;
    userEmail?: string;
    userName?: string;
    expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
    __msOAuthPendingStates?: Map<string, PendingStateEntry>;
    __msOAuthSessions?: Map<string, MicrosoftSessionEntry>;
};

const pendingStates = (globalStore.__msOAuthPendingStates ??= new Map());
const sessions = (globalStore.__msOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'ms_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'ms_oauth_session';

export interface RequestLike {
    headers: Record<string, string | string[] | undefined>;
    protocol?: string;
}

function getHeaderString(req: RequestLike | undefined, name: string): string {
    const val = req?.headers?.[name];
    if (Array.isArray(val)) return val[0] || '';
    return typeof val === 'string' ? val : '';
}

export function getRequestOrigin(req?: RequestLike): string | null {
    if (!req) return null;
    const forwardedHost = getHeaderString(req, 'x-forwarded-host').split(',')[0]?.trim();
    const host = forwardedHost || getHeaderString(req, 'host').trim();
    if (!host) return null;
    const forwardedProto = getHeaderString(req, 'x-forwarded-proto').split(',')[0]?.trim();
    const proto =
        forwardedProto ||
        req.protocol ||
        (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${host}`;
}

export function getAppUrl(req?: RequestLike): string {
    const envRaw = (process.env['APP_URL'] || '').trim();
    if (envRaw && envRaw !== 'MY_APP_URL') {
        return envRaw.replace(/\/+$/, '');
    }
    const reqOrigin = getRequestOrigin(req);
    if (reqOrigin) return reqOrigin.replace(/\/+$/, '');
    return 'http://localhost:3000';
}

export function getExpectedOrigin(req?: RequestLike): string {
    return new URL(getAppUrl(req)).origin;
}

export function isAllowedRequestOrigin(req: RequestLike): boolean {
    const originHeader = getHeaderString(req, 'origin').trim();
    const secFetchSite = getHeaderString(req, 'sec-fetch-site').trim().toLowerCase();
    const reqOrigin = getRequestOrigin(req);
    const envUrl = (process.env['APP_URL'] || '').trim();
    const envOrigin =
        envUrl && envUrl !== 'MY_APP_URL'
            ? (() => {
                try {
                    return new URL(envUrl).origin;
                } catch {
                    return null;
                }
            })()
            : null;

    // Allow browsers that omit Origin on same-origin requests when Sec-Fetch-Site confirms same-origin
    if (!originHeader) {
        return secFetchSite === 'same-origin';
    }
    if (reqOrigin && originHeader === reqOrigin) return true;
    if (envOrigin && originHeader === envOrigin) return true;
    if (process.env['NODE_ENV'] !== 'production' && originHeader === 'http://localhost:3000') {
        return true;
    }
    return false;
}

export function getRedirectUri(callbackPath = '/auth/callback', req?: RequestLike): string {
    return `${getAppUrl(req)}${callbackPath}`;
}

function sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
    const now = Date.now();
    for (const [key, entry] of pendingStates.entries()) {
        if (entry.expiresAt <= now) pendingStates.delete(key);
    }
    while (pendingStates.size >= MAX_PENDING_STATES) {
        const oldestKey = pendingStates.keys().next().value;
        if (!oldestKey) break;
        pendingStates.delete(oldestKey);
    }
    const state = crypto.randomBytes(32).toString('hex');
    const nonce = crypto.randomBytes(32).toString('hex');
    pendingStates.set(state, {
        nonceHash: sha256Hex(nonce),
        expiresAt: now + STATE_TTL_MS,
    });
    return { state, nonce };
}

export function consumeOAuthState(
    incomingState: string | undefined,
    cookieNonce: string | undefined,
): boolean {
    if (!incomingState || !cookieNonce) return false;
    const entry = pendingStates.get(incomingState);
    if (!entry) return false;
    pendingStates.delete(incomingState);
    if (entry.expiresAt <= Date.now()) return false;

    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    return (
        expectedBuf.length === actualBuf.length &&
        crypto.timingSafeEqual(expectedBuf, actualBuf)
    );
}

export function saveSession(
    sessionId: string,
    entry: Omit<MicrosoftSessionEntry, 'expiresAt'>,
): void {
    const now = Date.now();
    for (const [key, existing] of sessions.entries()) {
        if (existing.expiresAt <= now) sessions.delete(key);
    }
    while (sessions.size >= MAX_SESSIONS) {
        const oldestKey = sessions.keys().next().value;
        if (!oldestKey) break;
        sessions.delete(oldestKey);
    }
    sessions.set(sessionId, { ...entry, expiresAt: now + SESSION_TTL_MS });
}

export function getSession(sessionId: string | undefined): MicrosoftSessionEntry | null {
    if (!sessionId) return null;
    const entry = sessions.get(sessionId);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
        sessions.delete(sessionId);
        return null;
    }
    return entry;
}

export function deleteSession(sessionId: string | undefined): void {
    if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
    success: boolean,
    errorMessage?: string,
): string {
    const payload = success
        ? { type: 'OAUTH_AUTH_SUCCESS' }
        : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Error de autenticación con Microsoft' };
    const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
    const statusText = success
        ? 'Cuenta de Microsoft conectada correctamente. Esta ventana se cerrará automáticamente.'
        : 'No se pudo completar la conexión con Microsoft. Puedes cerrar esta ventana e intentar de nuevo.';

    return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Conexión con Microsoft To Do</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #070709; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { max-width: 420px; line-height: 1.5; color: #d4d4d8; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}