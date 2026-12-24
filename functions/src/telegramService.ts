import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAppUrl } from './oauthHelpers';
import {
    type AssistantContext,
    type AssistantMediaInput,
    runAssistantInteraction,
    synthesizeSpeechWav,
    transcribeAudioClip,
} from './geminiService';
import { initializeApp, getApps } from 'firebase-admin/app';

import { getFirestore, FieldValue } from 'firebase-admin/firestore';

if (getApps().length === 0) {
    initializeApp();
}
const db = getFirestore('(default)');

const CHAT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours automatic chat cleanup
const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes linking code validity (once linked, connection is permanent)
const MAX_VIDEO_DURATION_SEC = 60;
const MAX_VIDEO_BYTES = 18 * 1024 * 1024;
const STATE_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(STATE_DIR, 'telegram-state.json');

export interface TelegramLinkInfo {
    uid: string;
    chatId: string;
    username: string;
    linkedAt: string;
}

export interface UserSnapshot {
    uid: string;
    displayName: string;
    plan: 'free' | 'premium';
    dailyCredits: number;
    weeklyCredits: number;
    matrixStartTime: string;
    dayRecapTime: string;
    todayDate: string;
    tasks: Array<{
        id: string;
        title: string;
        quadrant: 1 | 2 | 3 | 4;
        completed: boolean;
        frequency: string;
    }>;
    habits: Array<{
        id: string;
        name: string;
        dimension: string;
        activity: string;
        module: string;
        dailyTarget: number;
        paused: boolean;
        todayCount: number;
    }>;
    mission: {
        legacy: string;
        values: string;
        objective: string;
        fullText: string;
    };
    updatedAt: number;
}

export interface PendingClientAction {
    id: string;
    type: 'add_task' | 'complete_task' | 'move_task' | 'log_habit' | 'create_habit' | 'consume_credits' | 'chat_message';
    payload: Record<string, unknown>;
    createdAt: number;
}

interface TelegramHistoryItem {
    role: 'user' | 'assistant';
    text: string;
    ts: number;
}

interface PersistedTelegramState {
    linksByUid: Record<string, TelegramLinkInfo>;
    uidByChatId: Record<string, string>;
    pendingCodes: Record<string, { uid: string; createdAt: number }>;
    snapshots: Record<string, UserSnapshot>;
    chatHistory: Record<string, TelegramHistoryItem[]>;
    pendingActions: Record<string, PendingClientAction[]>;
    ttsCache: Record<string, { text: string; ts: number }>;
    lastKnownAppUrl?: string;
}

const state: PersistedTelegramState = {
    linksByUid: {},
    uidByChatId: {},
    pendingCodes: {},
    snapshots: {},
    chatHistory: {},
    pendingActions: {},
    ttsCache: {},
    lastKnownAppUrl: '',
};

function loadPersistedState(): void {
    try {
        if (fs.existsSync(STATE_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as Partial<PersistedTelegramState>;
            if (parsed.linksByUid) state.linksByUid = parsed.linksByUid;
            if (parsed.uidByChatId) state.uidByChatId = parsed.uidByChatId;
            if (parsed.pendingCodes) state.pendingCodes = parsed.pendingCodes;
            if (parsed.snapshots) state.snapshots = parsed.snapshots;
            if (parsed.chatHistory) state.chatHistory = parsed.chatHistory;
            if (parsed.pendingActions) state.pendingActions = parsed.pendingActions;
            if (parsed.ttsCache) state.ttsCache = parsed.ttsCache;
            if (parsed.lastKnownAppUrl) state.lastKnownAppUrl = parsed.lastKnownAppUrl;
        }
    } catch (err) {
        console.error('Could not load persisted Telegram state:', err);
    }
}

function savePersistedState(): void {
    try {
        if (!fs.existsSync(STATE_DIR)) {
            fs.mkdirSync(STATE_DIR, { recursive: true });
        }
        fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (err) {
        console.error('Could not save persisted Telegram state:', err);
    }
}

loadPersistedState();

/**
 * Automatic 24-hour conversation cleanup for Telegram chats
 * (never touches permanent Telegram link, tasks, or habits).
 */
export function pruneExpiredTelegramChats(): void {
    const cutoff = Date.now() - CHAT_TTL_MS;
    let changed = false;

    for (const chatId of Object.keys(state.chatHistory)) {
        const before = state.chatHistory[chatId].length;
        state.chatHistory[chatId] = state.chatHistory[chatId].filter((m) => m.ts >= cutoff);
        if (state.chatHistory[chatId].length === 0) {
            delete state.chatHistory[chatId];
        }
        if (before !== (state.chatHistory[chatId]?.length ?? 0)) {
            changed = true;
        }
    }

    for (const key of Object.keys(state.ttsCache)) {
        if (state.ttsCache[key].ts < cutoff) {
            delete state.ttsCache[key];
            changed = true;
        }
    }

    // Expire unused linking codes older than 24h (linked chats stay permanent!)
    for (const code of Object.keys(state.pendingCodes)) {
        if (state.pendingCodes[code].createdAt < cutoff) {
            delete state.pendingCodes[code];
            changed = true;
        }
    }

    if (changed) savePersistedState();
}

// Run cleanup every 30 minutes automatically
//setInterval(pruneExpiredTelegramChats, 30 * 60 * 1000);

export function generateLinkCodeForUser(uid: string): { code: string; expiresAt: number } {
    // Remove previous unused codes for this uid
    for (const [code, entry] of Object.entries(state.pendingCodes)) {
        if (entry.uid === uid) {
            delete state.pendingCodes[code];
        }
    }
    const now = Date.now();
    const code = String(crypto.randomInt(10000000, 99999999));
    state.pendingCodes[code] = { uid, createdAt: now };
    savePersistedState();
    return { code, expiresAt: now + CODE_TTL_MS };
}

export async function restorePersistentLinkFromClient(
    uid: string,
    chatId?: string,
    username?: string,
    linkedAt?: string,
    pendingCode?: string,
): Promise<TelegramLinkInfo | null> {
    const db = getFirestore();
    const userRef = db.collection('users').doc(uid);

    // 1. Si el usuario vincula un chatId nuevo desde Telegram o el cliente
    if (chatId) {
        const info: TelegramLinkInfo = {
            uid,
            chatId,
            username: username || '',
            linkedAt: linkedAt || new Date().toISOString(),
        };

        // Guardamos en la memoria volátil del servidor para respuesta rápida
        state.linksByUid[uid] = info;
        state.uidByChatId[chatId] = uid;

        // Guardamos permanentemente en Firestore (Nube 24/7)
        await userRef.set({ telegramLink: info }, { merge: true });
        await db.collection('telegram_chats').doc(chatId).set({ uid });

        return info;
    }

    // 2. Si hay un código de 8 dígitos pendiente
    if (pendingCode && /^\d{8}$/.test(pendingCode) && !state.pendingCodes[pendingCode]) {
        for (const [oldCode, entry] of Object.entries(state.pendingCodes)) {
            if (entry.uid === uid && oldCode !== pendingCode) {
                delete state.pendingCodes[oldCode];
            }
        }
        state.pendingCodes[pendingCode] = { uid, createdAt: Date.now() };
    }

    // 3. Recuperar enlace desde la memoria o desde Firestore
    if (state.linksByUid[uid]) {
        return state.linksByUid[uid];
    }

    try {
        const userDoc = await userRef.get();
        if (userDoc.exists && userDoc.data()?.telegramLink) {
            const persistedLink = userDoc.data()?.telegramLink as TelegramLinkInfo;
            state.linksByUid[uid] = persistedLink;
            state.uidByChatId[persistedLink.chatId] = uid;
            return persistedLink;
        }
    } catch (err) {
        console.error('Error al leer vinculación desde Firestore:', err);
    }

    return null;
}

export function unlinkTelegramForUser(uid: string): void {
    const existing = state.linksByUid[uid];
    if (existing) {
        delete state.uidByChatId[existing.chatId];
        delete state.chatHistory[existing.chatId];
        delete state.linksByUid[uid];
    }
    for (const [code, entry] of Object.entries(state.pendingCodes)) {
        if (entry.uid === uid) delete state.pendingCodes[code];
    }
    savePersistedState();
}

export function clearTelegramHistoryForUser(uid: string): void {
    const link = state.linksByUid[uid];
    if (link) {
        delete state.chatHistory[link.chatId];
        savePersistedState();
    }
}

export function syncUserSnapshot(snapshot: UserSnapshot): {
    link: TelegramLinkInfo | null;
    pendingActions: PendingClientAction[];
} {
    pruneExpiredTelegramChats();
    state.snapshots[snapshot.uid] = { ...snapshot, updatedAt: Date.now() };
    const actions = state.pendingActions[snapshot.uid] ?? [];
    state.pendingActions[snapshot.uid] = [];
    savePersistedState();
    return {
        link: state.linksByUid[snapshot.uid] || null,
        pendingActions: actions,
    };
}

function enqueueClientAction(
    uid: string,
    type: PendingClientAction['type'],
    payload: Record<string, unknown>,
): void {
    if (!state.pendingActions[uid]) state.pendingActions[uid] = [];
    state.pendingActions[uid].push({
        id: crypto.randomUUID(),
        type,
        payload,
        createdAt: Date.now(),
    });
}

function getBotToken(): string {
    return (process.env['TELEGRAM_BOT_TOKEN'] || '').trim();
}

let cachedRealBotUsername: string | null = null;

/**
 * Always resolves the authoritative Telegram bot username via Bot API `getMe`
 * so a typo in TELEGRAM_BOT_USERNAME (e.g. missing final "t") can never break links.
 */
export async function getResolvedTelegramBotUsername(): Promise<string> {
    if (cachedRealBotUsername) return cachedRealBotUsername;

    const token = getBotToken();
    if (token) {
        try {
            const me = await telegramApi<{ username?: string }>('getMe', {});
            if (me?.username && me.username.trim()) {
                cachedRealBotUsername = me.username.trim().replace(/^@/, '');
                return cachedRealBotUsername;
            }
        } catch {
            // Fallback to env/default below
        }
    }

    const envUsername = (process.env['TELEGRAM_BOT_USERNAME'] || '')
        .trim()
        .replace(/^@/, '');
    // Auto-heal obvious "_bo" typo if getMe couldn't be reached
    if (envUsername && !envUsername.endsWith('_bo')) {
        return envUsername;
    }
    return 'MiDiaEfectivoRexFett_bot';
}

function getEffectiveAppUrl(): string {
    if (state.lastKnownAppUrl && !state.lastKnownAppUrl.includes('localhost')) {
        return state.lastKnownAppUrl.replace(/\/+$/, '');
    }
    return getAppUrl();
}

let webhookRegisteredUrl: string | null = null;

export function rememberAppUrlAndEnsureWebhook(origin?: string | null): void {
    if (!origin || !origin.startsWith('http')) return;
    const cleanOrigin = origin.replace(/\/+$/, '');

    // Avoid overwriting a production URL with an internal preview/localhost URL
    const isDevOrigin =
        cleanOrigin.includes('localhost') ||
        cleanOrigin.includes('127.0.0.1') ||
        cleanOrigin.includes('ais-dev-');
    const existingIsProd =
        Boolean(state.lastKnownAppUrl) &&
        !state.lastKnownAppUrl!.includes('localhost') &&
        !state.lastKnownAppUrl!.includes('ais-dev-');

    if (!isDevOrigin || !existingIsProd) {
        if (state.lastKnownAppUrl !== cleanOrigin) {
            state.lastKnownAppUrl = cleanOrigin;
            savePersistedState();
        }
    }

    // On any public HTTPS deployment (Cloud Run / Shared URL, excluding localhost and ais-dev preview),
    // auto-register the official Telegram webhook so Telegram routes updates exclusively to the
    // live deployed server and stops preview containers from intercepting codes via polling.
    const token = getBotToken();
    if (
        token &&
        cleanOrigin.startsWith('https://') &&
        !isDevOrigin &&
        webhookRegisteredUrl !== cleanOrigin
    ) {
        webhookRegisteredUrl = cleanOrigin;
        const webhookUrl = `${cleanOrigin}/api/telegram/webhook`;
        const body: Record<string, unknown> = {
            url: webhookUrl,
            allowed_updates: ['message', 'callback_query'],
        };
        const secret = (process.env['TELEGRAM_WEBHOOK_SECRET'] || '').trim();
        if (secret) body['secret_token'] = secret;

        void telegramApi('setWebhook', body)
            .then(() => {
                pollingActive = false;
                console.log(`Telegram webhook registered: ${webhookUrl}`);
            })
            .catch((err) => {
                webhookRegisteredUrl = null;
                console.error('Telegram setWebhook error:', err);
            });
    }
}

async function telegramApi<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
    const token = getBotToken();
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN no configurado');
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!json.ok) {
        throw new Error(json.description || `Telegram API error on ${method}`);
    }
    return json.result as T;
}

async function downloadTelegramFile(fileId: string): Promise<{ buffer: Buffer; filePath: string }> {
    const token = getBotToken();
    const fileMeta = await telegramApi<{ file_path: string; file_size?: number }>('getFile', {
        file_id: fileId,
    });
    if (fileMeta.file_size && fileMeta.file_size > MAX_VIDEO_BYTES) {
        throw new Error('FILE_TOO_LARGE');
    }
    const downloadRes = await fetch(
        `https://api.telegram.org/file/bot${token}/${fileMeta.file_path}`,
    );
    if (!downloadRes.ok) {
        throw new Error('No se pudo descargar el archivo desde Telegram.');
    }
    const arr = await downloadRes.arrayBuffer();
    return { buffer: Buffer.from(arr), filePath: fileMeta.file_path };
}

function formatTelegramStatusBlock(snapshot: UserSnapshot): string {
    const qIcons: Record<number, string> = { 1: '🔴', 2: '🟠', 3: '🟡', 4: '⚪' };
    const activeTasks = snapshot.tasks.slice(0, 8);
    const tasksLines =
        activeTasks.length > 0
            ? activeTasks
                .map((t) => `${qIcons[t.quadrant] || '•'} ${t.completed ? '✅' : '⬜'} ${t.title}`)
                .join('\n')
            : '⬜ Sin actividades registradas hoy';

    const activeHabits = snapshot.habits.filter((h) => !h.paused).slice(0, 8);
    const habitLines =
        activeHabits.length > 0
            ? activeHabits
                .map((h) => `${h.todayCount >= h.dailyTarget ? '✅' : '⬜'} ${h.name} (${h.todayCount}/${h.dailyTarget})`)
                .join('\n')
            : '⬜ Sin hábitos activos';

    const creditsLine =
        snapshot.plan === 'premium'
            ? `⚡ Créditos: ${snapshot.dailyCredits} hoy · ${snapshot.weeklyCredits} semanales (Premium)`
            : `⚡ Créditos restantes hoy: ${snapshot.dailyCredits}/10`;

    return `\n\n📌 *Matriz de hoy:*\n${tasksLines}\n\n🌱 *Hábitos de hoy:*\n${habitLines}\n\n${creditsLine}`;
}

export async function sendTelegramReplyWithControls(
    chatId: string,
    replyText: string,
    snapshot?: UserSnapshot,
): Promise<void> {
    const ttsId = crypto.randomBytes(6).toString('hex');
    state.ttsCache[ttsId] = { text: replyText, ts: Date.now() };
    savePersistedState();

    const fullText = snapshot
        ? `${replyText}${formatTelegramStatusBlock(snapshot)}`
        : replyText;

    const appUrl = getEffectiveAppUrl();
    const buttons: Array<{ text: string; callback_data?: string; url?: string }> = [
        { text: '🔊 Escuchar', callback_data: `tts:${ttsId}` },
    ];
    if (appUrl.startsWith('https://') && !appUrl.includes('localhost')) {
        buttons.push({ text: '🌐 Abrir Mi día efectivo', url: appUrl });
    }

    const payload = {
        chat_id: chatId,
        text: fullText.slice(0, 4000),
        reply_markup: {
            inline_keyboard: [buttons],
        },
    };

    try {
        await telegramApi('sendMessage', {
            ...payload,
            parse_mode: 'Markdown',
        });
    } catch {
        // Fallback without Markdown in case Gemini reply contains unescaped * or _
        await telegramApi('sendMessage', payload);
    }
}

async function sendTelegramWavAudio(chatId: string, wavBuffer: Buffer): Promise<void> {
    const token = getBotToken();
    if (!token) return;
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('title', 'Mi día efectivo — Asistente');
    const blob = new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' });
    form.append('audio', blob, 'asistente.wav');

    await fetch(`https://api.telegram.org/bot${token}/sendAudio`, {
        method: 'POST',
        body: form,
    });
}

export async function processTelegramUpdate(update: Record<string, unknown>): Promise<void> {
    pruneExpiredTelegramChats();

    // 1. Handle inline button callbacks ("🔊 Escuchar")
    const callbackQuery = update['callback_query'] as
        | { id: string; data?: string; message?: { chat?: { id: number | string } } }
        | undefined;
    if (callbackQuery) {
        const chatId = String(callbackQuery.message?.chat?.id ?? '');
        const data = callbackQuery.data || '';
        try {
            await telegramApi('answerCallbackQuery', {
                callback_query_id: callbackQuery.id,
                text: data.startsWith('tts:') ? 'Generando audio...' : 'Listo',
            });
            if (data.startsWith('tts:') && chatId) {
                const ttsId = data.slice(4);
                const cached = state.ttsCache[ttsId];
                if (!cached) {
                    await telegramApi('sendMessage', {
                        chat_id: chatId,
                        text: '⏰ Este mensaje expiró tras la limpieza de 24 horas. Envíame otro mensaje para escucharlo.',
                    });
                    return;
                }
                const wavBase64 = await synthesizeSpeechWav(cached.text);
                await sendTelegramWavAudio(chatId, Buffer.from(wavBase64, 'base64'));
            }
        } catch (err) {
            console.error('Telegram callback error:', err);
        }
        return;
    }

    // 2. Handle incoming messages
    const message = update['message'] as
        | {
            chat: { id: number | string; username?: string; first_name?: string };
            text?: string;
            caption?: string;
            voice?: { file_id: string; duration?: number; mime_type?: string };
            audio?: { file_id: string; duration?: number; mime_type?: string };
            photo?: Array<{ file_id: string; file_size?: number }>;
            video?: { file_id: string; duration?: number; file_size?: number; mime_type?: string };
            video_note?: { file_id: string; duration?: number; file_size?: number };
        }
        | undefined;

    if (!message?.chat?.id) return;
    const chatId = String(message.chat.id);
    const textRaw = (message.text || message.caption || '').trim();

    // Check if message contains an 8-digit linking code ("12345678", "vincular 12345678", "/vincular 12345678", or "/start 12345678")
    const codeMatch = textRaw.match(/^(?:(?:\/start|\/?vincular)\s+)?(\d{8})$/i);
    if (codeMatch?.[1]) {
        const code = codeMatch[1];
        const pending = state.pendingCodes[code];
        if (!pending || Date.now() - pending.createdAt > CODE_TTL_MS) {
            if (pending) {
                delete state.pendingCodes[code];
                savePersistedState();
            }
            await telegramApi('sendMessage', {
                chat_id: chatId,
                text: '⏰ Ese código no es válido o ya venció (dura 10 minutos). Genera un código nuevo de 8 dígitos en *Mi día efectivo* → *Telegram y Plan* y pégalo aquí.',
                parse_mode: 'Markdown',
            });
            return;
        }

        const uid = pending.uid;
        delete state.pendingCodes[code];
        // Permanently bind this chatId to the user until explicitly unlinked in the app
        const prevLink = state.linksByUid[uid];
        if (prevLink && prevLink.chatId !== chatId) {
            delete state.uidByChatId[prevLink.chatId];
        }
        const linkInfo: TelegramLinkInfo = {
            uid,
            chatId,
            username: message.chat.username || message.chat.first_name || 'Usuario Telegram',
            linkedAt: new Date().toISOString(),
        };
        state.linksByUid[uid] = linkInfo;
        state.uidByChatId[chatId] = uid;
        savePersistedState();

        const snapshot = state.snapshots[uid];
        await sendTelegramReplyWithControls(
            chatId,
            '🎉 ¡Cuenta vinculada permanentemente con *Mi día efectivo*!\n\nNo tendrás que volver a pedir códigos (solo si eliges *Desvincular* en la app). Además, limpiaremos el historial de la conversación cada 24 horas para mantener todo fluido.\n\nEscríbeme, mándame una nota de voz, una foto o un video corto para organizar tu Matriz y tus Hábitos. 🚀',
            snapshot,
        );
        return;
    }

    // Handle bare /start
    if (textRaw === '/start') {
        const linkedUid = state.uidByChatId[chatId];
        if (linkedUid) {
            await sendTelegramReplyWithControls(
                chatId,
                '👋 ¡Tu cuenta ya está vinculada permanentemente! Cuéntame tus actividades o hábitos del día por texto, audio, foto o video corto.',
                state.snapshots[linkedUid],
            );
        } else {
            await telegramApi('sendMessage', {
                chat_id: chatId,
                text: `👋 ¡Hola! Soy el asistente de *Mi día efectivo*.\n\nPara vincular tu cuenta permanentemente:\n1️⃣ Abre la app: ${getEffectiveAppUrl()}\n2️⃣ Ve a *Telegram y Plan* y genera tu código único de 8 dígitos.\n3️⃣ Pega esos 8 dígitos aquí (o escribe \`vincular 12345678\`) y ¡listo!`,
                parse_mode: 'Markdown',
            });
        }
        return;
    }

    // Buscar primero en memoria y, si el servidor acaba de despertar, consultar Firestore 🗄️
    let uid = state.uidByChatId[chatId];
    if (!uid) {
        try {
            const db = getFirestore();
            const chatDoc = await db.collection('telegram_chats').doc(chatId).get();
            if (chatDoc.exists) {
                uid = chatDoc.data()?.uid;
                if (uid) state.uidByChatId[chatId] = uid; // Recordarlo en memoria para los siguientes mensajes
            }
        } catch (err) {
            console.error('Error al consultar chat en Firestore:', err);
        }
    }

    // Manual chat cleanup command
    if (textRaw === '/limpiar') {
        delete state.chatHistory[chatId];
        savePersistedState();
        await telegramApi('sendMessage', {
            chat_id: chatId,
            text: '🧹 Conversación limpiada. Tus tareas, hábitos y vinculación permanente siguen intactos.',
        });
        return;
    }

    const snapshot = state.snapshots[uid] || {
        uid,
        displayName: message.chat.first_name || 'Usuario',
        plan: 'free' as const,
        dailyCredits: 10,
        weeklyCredits: 0,
        matrixStartTime: '06:50',
        dayRecapTime: '20:00',
        todayDate: new Date().toISOString().slice(0, 10),
        tasks: [],
        habits: [],
        mission: { legacy: '', values: '', objective: '', fullText: '' },
        updatedAt: Date.now(),
    };

    // Detect media and credit cost (1 text, 2 audio/image/video)
    let mediaInput: AssistantMediaInput | undefined;
    let mediaType: 'text' | 'audio' | 'image' | 'video' = 'text';
    let creditCost = 1;
    let effectiveUserPrompt = textRaw;

    try {
        if (message.video || message.video_note) {
            const vid = message.video || message.video_note!;
            const duration = vid.duration || 0;
            const size = vid.file_size || 0;
            if (duration > MAX_VIDEO_DURATION_SEC || size > MAX_VIDEO_BYTES) {
                await telegramApi('sendMessage', {
                    chat_id: chatId,
                    text: '⚠️ Ese video es demasiado largo o pesado (máximo 60 segundos / 18 MB). Envíame un video corto o una nota de voz para procesarlo.',
                });
                return;
            }
            const { buffer } = await downloadTelegramFile(vid.file_id);
            mediaInput = {
                type: 'video',
                mimeType: (message.video?.mime_type || 'video/mp4').split(';')[0] || 'video/mp4',
                base64Data: buffer.toString('base64'),
            };
            mediaType = 'video';
            creditCost = 2;
        } else if (message.voice || message.audio) {
            const aud = message.voice || message.audio!;
            const { buffer } = await downloadTelegramFile(aud.file_id);
            const base64Audio = buffer.toString('base64');
            const cleanMime = (aud.mime_type || 'audio/ogg').split(';')[0].trim() || 'audio/ogg';
            mediaType = 'audio';
            creditCost = 2;

            // Transcribe Telegram voice/audio notes first using dedicated gemini-3.5-transcribe
            // so both Free and Premium models handle Telegram Opus (.ogg) audio 100% reliably
            try {
                const transcript = await transcribeAudioClip(base64Audio, cleanMime);
                if (transcript) {
                    effectiveUserPrompt = textRaw ? `${textRaw}\n${transcript}` : transcript;
                } else {
                    mediaInput = { type: 'audio', mimeType: cleanMime, base64Data: base64Audio };
                }
            } catch (transcribeErr) {
                console.error('Telegram audio transcription fallback:', transcribeErr);
                mediaInput = { type: 'audio', mimeType: cleanMime, base64Data: base64Audio };
            }
        } else if (message.photo && message.photo.length > 0) {
            const largest = message.photo[message.photo.length - 1];
            const { buffer } = await downloadTelegramFile(largest.file_id);
            mediaInput = {
                type: 'image',
                mimeType: 'image/jpeg',
                base64Data: buffer.toString('base64'),
            };
            mediaType = 'image';
            creditCost = 2;
        }
    } catch (err) {
        const msg = err instanceof Error && err.message === 'FILE_TOO_LARGE'
            ? '⚠️ El archivo supera el tamaño máximo permitido (18 MB). Intenta con un video más corto o nota de voz.'
            : '⚠️ No pude procesar ese archivo multimedia. Intenta enviarlo de nuevo o como nota de voz.';
        await telegramApi('sendMessage', { chat_id: chatId, text: msg });
        return;
    }

    // Verify credit balance
    const totalAvailable = snapshot.dailyCredits + snapshot.weeklyCredits;
    if (totalAvailable < creditCost) {
        await sendTelegramReplyWithControls(
            chatId,
            `🔒 Te quedaste sin créditos disponibles (${totalAvailable}). Puedes seguir editando manualmente tu Matriz y marcando tus hábitos del día en la app web, o activar el Plan Premium para obtener 80 créditos diarios y 400 semanales.`,
            snapshot,
        );
        return;
    }

    // Deduct credits in snapshot and queue deduction for Firestore
    let remainingCost = creditCost;
    if (snapshot.dailyCredits >= remainingCost) {
        snapshot.dailyCredits -= remainingCost;
        remainingCost = 0;
    } else {
        remainingCost -= snapshot.dailyCredits;
        snapshot.dailyCredits = 0;
        snapshot.weeklyCredits = Math.max(0, snapshot.weeklyCredits - remainingCost);
    }
    enqueueClientAction(uid, 'consume_credits', { cost: creditCost });

    // Run shared Gemini intelligence
    const history = state.chatHistory[chatId] ?? [];
    const ctx: AssistantContext = {
        todayDate: snapshot.todayDate,
        userName: snapshot.displayName,
        activeView: 'telegram',
        matrixStartTime: snapshot.matrixStartTime,
        dayRecapTime: snapshot.dayRecapTime,
        dailyCredits: snapshot.dailyCredits,
        weeklyCredits: snapshot.weeklyCredits,
        plan: snapshot.plan,
        tasks: snapshot.tasks,
        habits: snapshot.habits,
        mission: snapshot.mission,
        recentHistory: history.map((h) => ({ role: h.role, text: h.text })),
    };

    try {
        const aiRes = await runAssistantInteraction(effectiveUserPrompt, ctx, mediaInput);

        // Apply actions to local snapshot & write directly to Firestore
        const safeUid = (uid || '').trim();
        if (!safeUid) {
            console.error('Cannot write to Firestore: empty uid for chatId', chatId);
        }

        for (const t of aiRes.tasksToAdd || []) {
            const newTask = {
                id: crypto.randomUUID(),
                title: t.title,
                quadrant: t.quadrant,
                completed: false,
                frequency: 'pending',
                notes: t.notes || '',
                source: 'telegram',
                createdAt: Date.now(),
            };
            snapshot.tasks.unshift(newTask);
            if (safeUid) {
                await db.collection('users').doc(safeUid).collection('tasks').doc(newTask.id).set(newTask);
            }
        }

        for (const titleMatch of aiRes.tasksToComplete || []) {
            const found = snapshot.tasks.find((t) =>
                t.title.toLowerCase().includes(titleMatch.toLowerCase()),
            );
            if (found) {
                found.completed = true;
                if (safeUid) {
                    await db.collection('users').doc(safeUid).collection('tasks').doc(found.id).update({
                        completed: true,
                        updatedAt: Date.now(),
                    });
                }
            }
        }

        for (const mv of aiRes.tasksToMove || []) {
            const found = snapshot.tasks.find((t) =>
                t.title.toLowerCase().includes(mv.titleMatch.toLowerCase()),
            );
            if (found) {
                found.quadrant = mv.quadrant;
                if (safeUid) {
                    await db.collection('users').doc(safeUid).collection('tasks').doc(found.id).update({
                        quadrant: mv.quadrant,
                        updatedAt: Date.now(),
                    });
                }
            }
        }

        for (const log of aiRes.habitLogsToRecord || []) {
            const h = snapshot.habits.find((item) => item.id === log.habitId);
            if (h) {
                const inc = log.count || 1;
                h.todayCount += inc;
                if (safeUid) {
                    await db.collection('users').doc(safeUid).collection('habits').doc(h.id).update({
                        todayCount: FieldValue.increment(inc),
                        updatedAt: Date.now(),
                    });
                }
            }
        }

        for (const hNew of aiRes.habitsToCreate || []) {
            const newHabitId = crypto.randomUUID();
            if (safeUid) {
                await db.collection('users').doc(safeUid).collection('habits').doc(newHabitId).set({
                    ...hNew,
                    id: newHabitId,
                    todayCount: 0,
                    paused: false,
                    source: 'telegram',
                    createdAt: Date.now(),
                });
            }
        }

        // Store in 24h Telegram chat history & mirror to web chat
        const now = Date.now();
        if (!state.chatHistory[chatId]) state.chatHistory[chatId] = [];
        const userDisplay =
            textRaw ||
            (mediaType === 'audio'
                ? '🎤 Nota de voz (Telegram)'
                : mediaType === 'image'
                    ? '📷 Imagen (Telegram)'
                    : '🎬 Video corto (Telegram)');
        state.chatHistory[chatId].push({ role: 'user', text: userDisplay, ts: now });
        state.chatHistory[chatId].push({ role: 'assistant', text: aiRes.reply, ts: now + 1 });

        enqueueClientAction(uid, 'chat_message', {
            role: 'user',
            text: userDisplay,
            mediaType,
            source: 'telegram',
        });
        enqueueClientAction(uid, 'chat_message', {
            role: 'assistant',
            text: aiRes.reply,
            mediaType: 'text',
            source: 'telegram',
        });

        state.snapshots[uid] = snapshot;
        savePersistedState();

        await sendTelegramReplyWithControls(chatId, aiRes.reply, snapshot);
    } catch (err) {
        console.error('Telegram Gemini error:', err);
        await telegramApi('sendMessage', {
            chat_id: chatId,
            text: '⚠️ Ocurrió un problema procesando tu mensaje. Intenta de nuevo en unos segundos.',
        });
    }
}

// Optional long-polling loop when TELEGRAM_BOT_TOKEN is configured and webhook isn't actively receiving
let pollingActive = false;
let lastUpdateOffset = 0;

export function startTelegramPollingIfConfigured(): void {
    const token = getBotToken();
    if (!token || pollingActive) return;

    // Check if a webhook is already active on Telegram before starting long-polling
    // so preview/dev containers NEVER collide with a deployed Cloud Run webhook.
    void (async () => {
        try {
            const info = await telegramApi<{ url?: string }>('getWebhookInfo', {});
            if (info?.url) {
                console.log(`Telegram webhook already active (${info.url}); skipping polling.`);
                return;
            }
        } catch {
            // Proceed to polling if webhook lookup fails transiently
        }

        if (pollingActive) return;
        pollingActive = true;

        while (pollingActive) {
            try {
                const res = await fetch(
                    `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${lastUpdateOffset}`,
                );
                if (res.status === 409) {
                    // Webhook took over (e.g. Cloud Run production instance); stop polling cleanly
                    pollingActive = false;
                    console.log('Telegram webhook active (409); stopping polling cleanly.');
                    break;
                }
                if (res.ok) {
                    const data = (await res.json()) as {
                        ok: boolean;
                        result?: Array<Record<string, unknown> & { update_id: number }>;
                    };
                    if (data.ok && Array.isArray(data.result)) {
                        for (const upd of data.result) {
                            lastUpdateOffset = Math.max(lastUpdateOffset, upd.update_id + 1);
                            await processTelegramUpdate(upd);
                        }
                    }
                }
            } catch {
                await new Promise((r) => setTimeout(r, 5000));
            }
            await new Promise((r) => setTimeout(r, 800));
        }
    })();
}