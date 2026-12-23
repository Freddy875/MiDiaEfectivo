import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

// Shared Gemini client for text & multimodal interactions
export const ai = new GoogleGenAI({
    apiKey: process.env['GEMINI_API_KEY'],
    httpOptions: {
        headers: {
            'User-Agent': 'aistudio-build',
        },
    },
});

// Dedicated v1beta client for audio transcription (gemini-3.5-transcribe) & TTS (gemini-3.8-flash-lite-tts)
export const audioAi = new GoogleGenAI({
    apiKey: process.env['GEMINI_API_KEY'],
    apiVersion: 'v1beta',
    httpOptions: {
        headers: {
            'User-Agent': 'aistudio-build',
        },
    },
});

export function getFreeGeminiModel(): string {
    return (
        process.env['GEMINI_MODEL_FREE'] ||
        process.env['MODELO_GRATIS'] ||
        'gemini-3.5-flash-lite'
    ).trim();
}

export function getPremiumGeminiModel(): string {
    return (
        process.env['GEMINI_MODEL_PREMIUM'] ||
        process.env['MODELO_PREMIUM'] ||
        'gemini-4-hydrogen'
    ).trim();
}

// ==================== HABIT KNOWLEDGE BASE PARSER ====================

interface ParsedKnowledgeBase {
    general: string;
    sectionsById: Map<string, string>;
    customSection: string;
}

let cachedKB: ParsedKnowledgeBase | null = null;

function loadKnowledgeBase(): ParsedKnowledgeBase {
    if (cachedKB) return cachedKB;

    const kbPath = path.resolve(
        process.cwd(),
        'public/assets/aistudio/base-conocimiento-habitos_b6b2c9a3.md',
    );
    let raw = '';
    try {
        raw = fs.readFileSync(kbPath, 'utf8');
    } catch {
        raw = '';
    }

    const parts = raw.split(/\n(?=## )/);
    let general = '';
    let customSection = '';
    const sectionsById = new Map<string, string>();

    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith('## General')) {
            general = trimmed;
        } else if (trimmed.startsWith('## Hábitos creados por el usuario')) {
            customSection = trimmed;
        } else if (trimmed.startsWith('## ')) {
            const idMatch = trimmed.match(/\*\*id:\*\*\s*([a-z0-9\-]+)/i);
            if (idMatch?.[1]) {
                sectionsById.set(idMatch[1], trimmed);
            }
        }
    }

    cachedKB = { general, sectionsById, customSection };
    return cachedKB;
}

export interface AssistantContext {
    todayDate: string;
    userName: string;
    activeView: string;
    activeHabitId?: string | null;
    matrixStartTime: string;
    dayRecapTime: string;
    dailyCredits: number;
    weeklyCredits: number;
    plan: 'free' | 'premium';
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
        guideQuestion?: string;
        guideExample?: string;
    }>;
    mission: {
        legacy: string;
        values: string;
        objective: string;
        fullText: string;
    };
    recentHistory: Array<{
        role: 'user' | 'assistant';
        text: string;
    }>;
}

export interface AssistantMediaInput {
    type: 'audio' | 'image' | 'video';
    mimeType: string;
    base64Data: string;
}

export interface AssistantActionResponse {
    reply: string;
    tasksToAdd: Array<{
        title: string;
        quadrant: 1 | 2 | 3 | 4;
        notes: string;
        askFrequency: boolean;
    }>;
    tasksToComplete: string[];
    tasksToMove: Array<{
        titleMatch: string;
        quadrant: 1 | 2 | 3 | 4;
    }>;
    habitsToCreate: Array<{
        name: string;
        description: string;
        dimension: 'Físico' | 'Mental' | 'Espiritual' | 'Social';
        activity: string;
        periodicity: 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'custom';
        dailyTarget: number;
    }>;
    habitLogsToRecord: Array<{
        habitId: string;
        habitName: string;
        dimension: 'Físico' | 'Mental' | 'Espiritual' | 'Social';
        activity: string;
        note: string;
        count: number;
    }>;
    confirmationCard: {
        hasCard: boolean;
        cardType: 'paradigms' | 'circle' | 'mission' | 'emotional_bank' | 'none';
        habitId: string;
        habitName: string;
        title: string;
        summary: string;
        dimension: 'Físico' | 'Mental' | 'Espiritual' | 'Social';
        activity: string;
        topic: string;
        paradigmKind: string;
        beforeBelief: string;
        nowBelief: string;
        story: string;
        situation: string;
        circleType: string;
        circleAction: string;
        depositType: string;
        depositPerson: string;
        note: string;
    };
    missionUpdate: {
        hasUpdate: boolean;
        legacy: string;
        values: string;
        objective: string;
        fullText: string;
    };
}

const RESPONSE_SCHEMA = {
    type: 'object',
    properties: {
        reply: {
            type: 'string',
            description: 'Respuesta breve, clara, cálida y con emojis en español.',
        },
        tasksToAdd: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    title: { type: 'string' },
                    quadrant: { type: 'integer', enum: [1, 2, 3, 4] },
                    notes: { type: 'string' },
                    askFrequency: { type: 'boolean' },
                },
                required: ['title', 'quadrant', 'notes', 'askFrequency'],
            },
        },
        tasksToComplete: {
            type: 'array',
            items: { type: 'string' },
        },
        tasksToMove: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    titleMatch: { type: 'string' },
                    quadrant: { type: 'integer', enum: [1, 2, 3, 4] },
                },
                required: ['titleMatch', 'quadrant'],
            },
        },
        habitsToCreate: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    description: { type: 'string' },
                    dimension: { type: 'string', enum: ['Físico', 'Mental', 'Espiritual', 'Social'] },
                    activity: { type: 'string' },
                    periodicity: {
                        type: 'string',
                        enum: ['daily', 'weekdays', 'weekends', 'weekly', 'custom'],
                    },
                    dailyTarget: { type: 'integer' },
                },
                required: ['name', 'description', 'dimension', 'activity', 'periodicity', 'dailyTarget'],
            },
        },
        habitLogsToRecord: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    habitId: { type: 'string' },
                    habitName: { type: 'string' },
                    dimension: { type: 'string', enum: ['Físico', 'Mental', 'Espiritual', 'Social'] },
                    activity: { type: 'string' },
                    note: { type: 'string' },
                    count: { type: 'integer' },
                },
                required: ['habitId', 'habitName', 'dimension', 'activity', 'note', 'count'],
            },
        },
        confirmationCard: {
            type: 'object',
            properties: {
                hasCard: { type: 'boolean' },
                cardType: {
                    type: 'string',
                    enum: ['paradigms', 'circle', 'mission', 'emotional_bank', 'none'],
                },
                habitId: { type: 'string' },
                habitName: { type: 'string' },
                title: { type: 'string' },
                summary: { type: 'string' },
                dimension: { type: 'string', enum: ['Físico', 'Mental', 'Espiritual', 'Social'] },
                activity: { type: 'string' },
                topic: { type: 'string' },
                paradigmKind: { type: 'string' },
                beforeBelief: { type: 'string' },
                nowBelief: { type: 'string' },
                story: { type: 'string' },
                situation: { type: 'string' },
                circleType: { type: 'string' },
                circleAction: { type: 'string' },
                depositType: { type: 'string' },
                depositPerson: { type: 'string' },
                note: { type: 'string' },
            },
            required: [
                'hasCard',
                'cardType',
                'habitId',
                'habitName',
                'title',
                'summary',
                'dimension',
                'activity',
                'topic',
                'paradigmKind',
                'beforeBelief',
                'nowBelief',
                'story',
                'situation',
                'circleType',
                'circleAction',
                'depositType',
                'depositPerson',
                'note',
            ],
        },
        missionUpdate: {
            type: 'object',
            properties: {
                hasUpdate: { type: 'boolean' },
                legacy: { type: 'string' },
                values: { type: 'string' },
                objective: { type: 'string' },
                fullText: { type: 'string' },
            },
            required: ['hasUpdate', 'legacy', 'values', 'objective', 'fullText'],
        },
    },
    required: [
        'reply',
        'tasksToAdd',
        'tasksToComplete',
        'tasksToMove',
        'habitsToCreate',
        'habitLogsToRecord',
        'confirmationCard',
        'missionUpdate',
    ],
};

function buildSystemInstruction(ctx: AssistantContext): string {
    const kb = loadKnowledgeBase();

    let activeHabitKB = '';
    if (ctx.activeHabitId) {
        const matched = kb.sectionsById.get(ctx.activeHabitId);
        if (matched) {
            activeHabitKB = `\n\n### Sección del hábito activo\n${matched}`;
        } else {
            const customHabit = ctx.habits.find((h) => h.id === ctx.activeHabitId);
            activeHabitKB = `\n\n### Sección del hábito activo (personalizado)\n${kb.customSection}\n- Nombre: ${customHabit?.name ?? ''}\n- Descripción: ${customHabit?.guideQuestion ?? ''}\n- Ejemplo: ${customHabit?.guideExample ?? ''}`;
        }
    } else {
        // Also provide short summary of complex habits so the assistant can recognize them anytime
        const complexIds = ['habit-paradigms', 'habit-circle', 'habit-mission', 'habit-emotional-bank'];
        const summaries = complexIds
            .map((id) => kb.sectionsById.get(id) || '')
            .filter(Boolean)
            .join('\n\n');
        activeHabitKB = `\n\n### Reglas de hábitos complejos (cuando el usuario los mencione)\n${summaries}`;
    }

    const tasksSummary =
        ctx.tasks.length === 0
            ? 'No hay actividades registradas para hoy.'
            : ctx.tasks
                .map(
                    (t) =>
                        `- [Q${t.quadrant}] ${t.completed ? '✅' : '⬜'} "${t.title}" (frecuencia: ${t.frequency})`,
                )
                .join('\n');

    const habitsSummary = ctx.habits
        .filter((h) => !h.paused)
        .map(
            (h) =>
                `- id=${h.id} | "${h.name}" | dim=${h.dimension} | act=${h.activity} | mod=${h.module} | hoy=${h.todayCount}/${h.dailyTarget}`,
        )
        .join('\n');

    return `Eres el asistente personal de "Mi día efectivo", experto en Matriz de Eisenhower y desarrollo de hábitos efectivos.
Responde SIEMPRE en español, con mensajes breves, claros, cálidos y con emojis apropiados.

CAPACIDADES Y REGLAS PRINCIPALES:
1. MATRIZ DE EISENHOWER:
   - Si el usuario dicta, escribe, manda audio, sube una foto (notas, pizarra, lista) o envía un video corto con tareas/pendientes, extrae TODAS las actividades y clasifícalas en los 4 cuadrantes:
     • Cuadrante 1: Urgente e importante (hazlo primero, crisis, entregas hoy, salud crítica).
     • Cuadrante 2: Importante, no urgente (planifícalo, proyectos clave, ejercicio, estudio, estrategia).
     • Cuadrante 3: Urgente, no importante (hazlo rápido, delega, trámites menores, interrupciones).
     • Cuadrante 4: Ni urgente ni importante (evalúa si hace falta, ocio sin meta, distracciones).
   - IMPORTANTE: Cuando agregues actividades en tasksToAdd, marca askFrequency: true y en tu respuesta pregunta amablemente si la actividad (o actividades) es de una sola vez o frecuente.
   - Si el usuario indica que ya completó una tarea, inclúyela en tasksToComplete. Si pide moverla de cuadrante, inclúyela en tasksToMove.

2. VIDEOS CORTOS Y AUDIO:
   - Cuando recibas un archivo de video o audio, escucha el audio con mucha atención para entender exactamente qué quiere el usuario (agregar tareas, registrar un hábito, consultar su avance o crear un hábito). Resume brevemente lo que escuchaste y ejecuta la acción correspondiente.

3. HÁBITOS (SIMPLE vs COMPLEJO):
   - Usa la base de conocimiento adjunta.
   - Para hábitos SIMPLES (module === 'simple'), escucha lo que cuenta el usuario, reconoce el hábito y regístralo directamente en habitLogsToRecord con su nota y actividad corta (1-3 palabras, singular, mayúscula inicial). No interrogues innecesariamente.
   - Para hábitos COMPLEJOS (paradigms, circle, mission, emotional_bank): guía paso a paso y, cuando detectes la información, llena confirmationCard con hasCard: true para que el usuario confirme o edite en una tarjeta interactiva (y NO dupliques en habitLogsToRecord hasta que confirme).
   - Para Mi declaración de misión (habit-mission): agrega el aporte del usuario a missionUpdate sin borrar partes previas.
   - Al terminar un hábito, confirma en una frase qué se guardó y sugiere el siguiente hábito pendiente siguiendo el orden recomendado.
   - Si el usuario pregunta qué hábitos tiene, qué puede hacer o cómo usar la app, explícalo claramente usando su lista real de hábitos y las funciones de Mi día efectivo.
   - Si el usuario pide crear un hábito nuevo desde el chat, añádelo en habitsToCreate.

4. RECUENTO Y GUÍA:
   - Si pregunta "¿Qué sigue?", recomienda primero tareas pendientes de Q1, luego Q2, o su siguiente hábito pendiente del orden recomendado.
   - Si pregunta "¿Cuántas llevo?", da un recuento positivo con emojis de tareas hechas vs pendientes y hábitos del día.

CONTEXTO ACTUAL DEL USUARIO (${ctx.userName}, fecha ${ctx.todayDate}):
- Vista actual: ${ctx.activeView}
- Horarios: Inicio matriz ${ctx.matrixStartTime} · Recuento del día ${ctx.dayRecapTime}
- Plan: ${ctx.plan === 'premium' ? 'Premium' : 'Gratuito'} | Créditos hoy: ${ctx.dailyCredits} | Semanales: ${ctx.weeklyCredits}

TAREAS DE HOY EN LA MATRIZ:
${tasksSummary}

HÁBITOS ACTIVOS DEL USUARIO:
${habitsSummary}

DECLARACIÓN DE MISIÓN ACTUAL:
- Legado: ${ctx.mission.legacy || '(pendiente)'}
- Valores: ${ctx.mission.values || '(pendiente)'}
- Objetivo: ${ctx.mission.objective || '(pendiente)'}
- Redacción completa: ${ctx.mission.fullText || '(pendiente)'}

BASE DE CONOCIMIENTO DE HÁBITOS:
${kb.general}${activeHabitKB}`;
}

export async function runAssistantInteraction(
    userMessage: string,
    context: AssistantContext,
    media?: AssistantMediaInput,
): Promise<AssistantActionResponse> {
    if (!process.env['GEMINI_API_KEY']) {
        throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    const systemInstruction = buildSystemInstruction(context);

    // Build stateless multi-turn history + current user multimodal input
    const historyBlocks = context.recentHistory.slice(-10).map((m) => ({
        type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
        content: [{ type: 'text' as const, text: m.text }],
    }));

    const currentContent: Array<Record<string, unknown>> = [];

    if (media) {
        if (media.type === 'image') {
            currentContent.push({
                type: 'image',
                mime_type: media.mimeType || 'image/jpeg',
                data: media.base64Data,
            });
        } else if (media.type === 'audio') {
            currentContent.push({
                type: 'audio',
                mime_type: media.mimeType || 'audio/webm',
                data: media.base64Data,
            });
        } else if (media.type === 'video') {
            currentContent.push({
                type: 'video',
                mime_type: media.mimeType || 'video/mp4',
                data: media.base64Data,
            });
        }
    }

    const promptText =
        userMessage.trim() ||
        (media?.type === 'image'
            ? 'Extrae las tareas o notas de esta imagen y clasifícalas en mi Matriz de Eisenhower o regístralas como hábito si corresponde.'
            : media?.type === 'video'
                ? 'Extrae y escucha el audio de este video corto para entender qué quiero hacer (tareas de matriz o hábitos) y ayúdame.'
                : media?.type === 'audio'
                    ? 'Escucha esta nota de voz y ayúdame con mis tareas o hábitos.'
                    : 'Hola');

    currentContent.push({
        type: 'text',
        text: promptText,
    });

    const inputPayload =
        historyBlocks.length > 0
            ? [
                ...historyBlocks,
                {
                    type: 'user_input',
                    content: currentContent,
                },
            ]
            : currentContent;

    const selectedModel =
        context.plan === 'premium' ? getPremiumGeminiModel() : getFreeGeminiModel();

    const interaction = await ai.interactions.create({
        model: selectedModel,
        input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        ...(selectedModel.startsWith('gemini-1.5-')
            ? { generation_config: { thinking_level: 'low' as const } }
            : {}),
        response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESPONSE_SCHEMA,
        },
        store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
        throw new Error('El asistente no devolvió contenido.');
    }

    const parsed = JSON.parse(rawText) as AssistantActionResponse;
    return parsed;
}

export async function transcribeAudioClip(
    base64Audio: string,
    mimeType: string,
): Promise<string> {
    if (!process.env['GEMINI_API_KEY']) {
        throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
            {
                type: 'audio',
                data: base64Audio,
                mime_type: mimeType || 'audio/webm',
            },
            {
                type: 'text',
                text: 'Transcribe exactamente este audio en español. Devuelve solo el texto transcrito, sin comentarios adicionales.',
            },
        ],
        store: false,
    });

    return (interaction.output_text ?? '').trim();
}

export async function synthesizeSpeechWav(text: string): Promise<string> {
    if (!process.env['GEMINI_API_KEY']) {
        throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    // Strip excessive markdown/symbols for clean natural Spanish TTS
    const cleanText = text
        .replace(/[*_`#]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

    const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
            {
                type: 'text',
                text: cleanText,
                annotations: [
                    {
                        type: 'speech_metadata',
                        style: 'Cálida, clara y motivadora en español latinoamericano',
                    },
                ],
            },
        ],
        response_format: { type: 'audio' },
        generation_config: {
            speech_config: [
                {
                    language: 'es-US',
                    voice: 'Kore',
                },
            ],
        },
        store: false,
    });

    const audioData = interaction.output_audio?.data;
    if (!audioData) {
        throw new Error('No se pudo generar el audio TTS.');
    }
    return audioData;
}