import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  type AssistantContext,
  type AssistantMediaInput,
  getFreeGeminiModel,
  getPremiumGeminiModel,
  runAssistantInteraction,
  synthesizeSpeechWav,
  transcribeAudioClip,
} from './server/geminiService.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getAppUrl,
  getRedirectUri,
  getRequestOrigin,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
} from './server/oauthHelpers.ts';
import {
  clearTelegramHistoryForUser,
  generateLinkCodeForUser,
  getResolvedTelegramBotUsername,
  processTelegramUpdate,
  rememberAppUrlAndEnsureWebhook,
  restorePersistentLinkFromClient,
  startTelegramPollingIfConfigured,
  syncUserSnapshot,
  unlinkTelegramForUser,
  type UserSnapshot,
} from './server/telegramService.ts';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// ==================== PUBLIC NON-SECRET CONFIG ====================

app.get('/api/config/public', async (req, res) => {
  rememberAppUrlAndEnsureWebhook(getRequestOrigin(req));
  const adminEmail = (process.env['ADMIN_EMAIL'] || 'Fer875NandoSM@gmail.com').trim();
  const parsedAmount = Number(process.env['PAGO_MONTO'] || '89');
  const montoMxn = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 89;

  const pagoClabe = (process.env['PAGO_CLABE'] || process.env['PAGO_CABLE'] || '').trim();
  const telegramBotUsername = await getResolvedTelegramBotUsername();

  res.json({
    appUrl: getAppUrl(req),
    microsoftConfigured: Boolean(
      process.env['MICROSOFT_CLIENT_ID'] && process.env['MICROSOFT_CLIENT_SECRET'],
    ),
    telegramConfigured: Boolean(process.env['TELEGRAM_BOT_TOKEN']),
    telegramBotUsername,
    adminEmail,
    pago: {
      nombre: (process.env['PAGO_NOMBRE'] || 'Pendiente de configurar (PAGO_NOMBRE)').trim(),
      cliente: (process.env['PAGO_CLIENTE'] || 'Pendiente de configurar (PAGO_CLIENTE)').trim(),
      clabe: pagoClabe || 'Pendiente de configurar (PAGO_CLABE)',
      correo: (process.env['PAGO_CORREO'] || adminEmail).trim(),
      montoMxn,
      precioRegularMxn: 189,
      configured: Boolean(
        process.env['PAGO_NOMBRE'] && pagoClabe && process.env['PAGO_CORREO'],
      ),
    },
    models: {
      free: getFreeGeminiModel(),
      premium: getPremiumGeminiModel(),
    },
  });
});

// ==================== GEMINI AI ROUTES ====================

app.post('/api/gemini/chat', async (req, res) => {
  try {
    const body = req.body as {
      message?: string;
      context?: AssistantContext;
      media?: AssistantMediaInput;
    };

    if (!body?.context || typeof body.context !== 'object') {
      res.status(400).json({ error: 'Contexto de usuario requerido.' });
      return;
    }

    if (body.media?.base64Data && body.media.base64Data.length > 26 * 1024 * 1024) {
      res.status(413).json({
        error: 'El archivo multimedia es demasiado grande. Usa un video corto o nota de voz.',
      });
      return;
    }

    const result = await runAssistantInteraction(
      typeof body.message === 'string' ? body.message : '',
      body.context,
      body.media,
    );
    res.json(result);
  } catch (err) {
    console.error('Gemini chat error:', err);
    const msg = err instanceof Error ? err.message : 'Error al procesar con Gemini.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const { base64Audio, mimeType } = req.body as {
      base64Audio?: string;
      mimeType?: string;
    };
    if (!base64Audio || typeof base64Audio !== 'string') {
      res.status(400).json({ error: 'Audio requerido para transcripción.' });
      return;
    }
    const text = await transcribeAudioClip(base64Audio, mimeType || 'audio/webm');
    res.json({ text });
  } catch (err) {
    console.error('Gemini transcribe error:', err);
    const msg = err instanceof Error ? err.message : 'No se pudo transcribir el audio.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/gemini/tts', async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Texto requerido para generar audio.' });
      return;
    }
    const wavBase64 = await synthesizeSpeechWav(text);
    res.json({ audioBase64: wavBase64, mimeType: 'audio/wav' });
  } catch (err) {
    console.error('Gemini TTS error:', err);
    const msg = err instanceof Error ? err.message : 'No se pudo generar el audio.';
    res.status(500).json({ error: msg });
  }
});

// ==================== MICROSOFT TO DO (AZURE OAUTH + GRAPH) ====================

function getMsEndpoints() {
  const tenant = process.env['MICROSOFT_TENANT_ID'] || 'common';
  return {
    authorize: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`,
    token: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
  };
}

app.get('/api/microsoft/auth/url', (req, res) => {
  const clientId = process.env['MICROSOFT_CLIENT_ID'];
  if (!clientId) {
    res.status(400).json({
      error:
        'MICROSOFT_CLIENT_ID no está configurado aún en Settings > Secrets. Agrega MICROSOFT_CLIENT_ID y MICROSOFT_CLIENT_SECRET de Azure App Registration.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const { authorize } = getMsEndpoints();
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri('/auth/callback', req),
    response_mode: 'query',
    scope: 'offline_access User.Read Tasks.ReadWrite',
    state,
  });

  res.json({ url: `${authorize}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Estado OAuth inválido'));
    return;
  }

  try {
    const { token } = getMsEndpoints();
    const tokenResp = await fetch(token, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['MICROSOFT_CLIENT_ID'] || '',
        client_secret: process.env['MICROSOFT_CLIENT_SECRET'] || '',
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback', req),
        scope: 'offline_access User.Read Tasks.ReadWrite',
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    // Fetch user display info from Microsoft Graph
    let userEmail = '';
    let userName = '';
    try {
      const meResp = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as { mail?: string; userPrincipalName?: string; displayName?: string };
        userEmail = me.mail || me.userPrincipalName || '';
        userName = me.displayName || '';
      }
    } catch {
      // Optional profile display lookup
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      userEmail,
      userName,
    });
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Microsoft OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'No se pudo completar la conexión.'));
  }
});

app.get('/api/microsoft/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  res.json({
    connected: Boolean(session),
    userEmail: session?.userEmail || null,
    userName: session?.userName || null,
    configured: Boolean(process.env['MICROSOFT_CLIENT_ID'] && process.env['MICROSOFT_CLIENT_SECRET']),
  });
});

app.post('/api/microsoft/disconnect', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

async function getOrCreateMicrosoftTodoList(accessToken: string): Promise<string> {
  const listsRes = await fetch('https://graph.microsoft.com/v1.0/me/todo/lists', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listsRes.ok) {
    throw new Error('No se pudieron consultar tus listas de Microsoft To Do.');
  }
  const listsJson = (await listsRes.json()) as {
    value?: Array<{ id: string; displayName: string; wellknownListName?: string }>;
  };
  const existing =
    listsJson.value?.find((l) => l.displayName === 'Mi día efectivo') ||
    listsJson.value?.find((l) => l.wellknownListName === 'defaultList') ||
    listsJson.value?.[0];
  if (existing) return existing.id;

  const createRes = await fetch('https://graph.microsoft.com/v1.0/me/todo/lists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ displayName: 'Mi día efectivo' }),
  });
  if (!createRes.ok) throw new Error('No se pudo crear la lista en Microsoft To Do.');
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

app.get('/api/microsoft/tasks', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Cuenta de Microsoft no conectada.' });
    return;
  }
  try {
    const listId = await getOrCreateMicrosoftTodoList(session.accessToken);
    const tasksRes = await fetch(
      `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(listId)}/tasks?$top=50`,
      { headers: { Authorization: `Bearer ${session.accessToken}` } },
    );
    if (!tasksRes.ok) throw new Error('Error al leer tareas de Microsoft To Do.');
    const data = (await tasksRes.json()) as {
      value?: Array<{ id: string; title: string; status: string; importance: string }>;
    };
    res.json({ tasks: data.value || [] });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando Microsoft To Do';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/microsoft/export', async (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Conecta primero tu cuenta de Microsoft para exportar.' });
    return;
  }

  const { tasks } = req.body as {
    tasks?: Array<{ id: string; title: string; quadrant: number; notes?: string; completed?: boolean }>;
  };
  if (!Array.isArray(tasks) || tasks.length === 0) {
    res.status(400).json({ error: 'No hay tareas seleccionadas para exportar.' });
    return;
  }

  try {
    const listId = await getOrCreateMicrosoftTodoList(session.accessToken);
    const exported: Array<{ localId: string; microsoftTaskId: string }> = [];
    const quadrantLabels: Record<number, string> = {
      1: '[Q1 Urgente e Importante]',
      2: '[Q2 Importante]',
      3: '[Q3 Urgente]',
      4: '[Q4 Opcional]',
    };

    for (const task of tasks.slice(0, 30)) {
      const resp = await fetch(
        `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(listId)}/tasks`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: `${quadrantLabels[task.quadrant] || ''} ${task.title}`.trim(),
            importance: task.quadrant <= 2 ? 'high' : 'normal',
            status: task.completed ? 'completed' : 'notStarted',
            body: {
              contentType: 'text',
              content: task.notes || 'Exportado desde Mi día efectivo',
            },
          }),
        },
      );
      if (resp.ok) {
        const created = (await resp.json()) as { id: string };
        exported.push({ localId: task.id, microsoftTaskId: created.id });
      }
    }

    res.json({ exportedCount: exported.length, exported });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error exportando a Microsoft To Do';
    res.status(500).json({ error: msg });
  }
});

// ==================== TELEGRAM PERMANENT BOT ROUTES ====================

app.post('/api/telegram/generate-code', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido.' });
    return;
  }
  rememberAppUrlAndEnsureWebhook(getRequestOrigin(req));
  const { uid } = req.body as { uid?: string };
  if (!uid || typeof uid !== 'string' || !/^[a-zA-Z0-9_\-]{4,128}$/.test(uid)) {
    res.status(400).json({ error: 'UID inválido.' });
    return;
  }
  const { code, expiresAt } = generateLinkCodeForUser(uid);
  res.json({ code, expiresAt });
});

app.post('/api/telegram/sync', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido.' });
    return;
  }
  rememberAppUrlAndEnsureWebhook(getRequestOrigin(req));
  const body = req.body as {
    snapshot?: UserSnapshot;
    savedTelegramChatId?: string;
    savedTelegramUsername?: string;
    savedTelegramLinkedAt?: string;
    savedTelegramCode?: string;
  };
  if (!body?.snapshot?.uid || !/^[a-zA-Z0-9_\-]{4,128}$/.test(body.snapshot.uid)) {
    res.status(400).json({ error: 'Snapshot de usuario inválido.' });
    return;
  }

  // Ensure persistent link saved in Firestore is restored to server if server restarted
  restorePersistentLinkFromClient(
    body.snapshot.uid,
    body.savedTelegramChatId || undefined,
    body.savedTelegramUsername || undefined,
    body.savedTelegramLinkedAt || undefined,
    body.savedTelegramCode || undefined,
  );

  const result = syncUserSnapshot(body.snapshot);
  res.json(result);
});

app.post('/api/telegram/unlink', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido.' });
    return;
  }
  const { uid } = req.body as { uid?: string };
  if (!uid || typeof uid !== 'string' || !/^[a-zA-Z0-9_\-]{4,128}$/.test(uid)) {
    res.status(400).json({ error: 'UID inválido.' });
    return;
  }
  unlinkTelegramForUser(uid);
  res.json({ ok: true });
});

app.post('/api/telegram/clear-history', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido.' });
    return;
  }
  const { uid } = req.body as { uid?: string };
  if (!uid || typeof uid !== 'string' || !/^[a-zA-Z0-9_\-]{4,128}$/.test(uid)) {
    res.status(400).json({ error: 'UID inválido.' });
    return;
  }
  clearTelegramHistoryForUser(uid);
  res.json({ ok: true });
});

app.post('/api/telegram/webhook', async (req, res) => {
  const expectedSecret = process.env['TELEGRAM_WEBHOOK_SECRET'];
  if (expectedSecret) {
    const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (incomingSecret !== expectedSecret) {
      res.status(403).json({ error: 'Invalid Telegram webhook secret' });
      return;
    }
  }
  res.sendStatus(200);
  try {
    await processTelegramUpdate(req.body as Record<string, unknown>);
  } catch (err) {
    console.error('Telegram webhook processing error:', err);
  }
});

// ==================== SERVER STARTUP ====================

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Mi día efectivo server running on http://0.0.0.0:${port}`);
    startTelegramPollingIfConfigured();
  });
}

startServer();
