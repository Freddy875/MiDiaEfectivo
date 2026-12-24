import React, { useEffect, useRef, useState } from 'react';
import {
  Minus,
  Send,
  Camera,
  Mic,
  Video,
  Volume2,
  Check,
  X,
  MessageSquare,
  Trash2,
  Lock,
  Loader2,
  Sparkles,
  GripHorizontal,
} from 'lucide-react';
import type {
  ChatMessage,
  ConfirmationCardPayload,
  Habit,
  MediaType,
} from '../types';
import {
  compressImageFileToDataUrl,
  formatSpanishDateLabel,
  getLocalIsoDate,
  getVideoDurationSeconds,
  readFileAsBase64,
  tryExtractAudioFromVideo,
} from '../lib/dateUtils';

interface FloatingAssistantProps {
  isOpen: boolean;
  onSetOpen: (open: boolean) => void;
  messages: ChatMessage[];
  activeHabit: Habit | null;
  onClearActiveHabit: () => void;
  totalCredits: number;
  sending: boolean;
  onSendMessage: (
    text: string,
    media?: { type: 'audio' | 'image' | 'video'; mimeType: string; base64Data: string },
    mediaType?: MediaType,
  ) => Promise<void>;
  onConfirmCard: (messageId: string, card: ConfirmationCardPayload) => Promise<void>;
  onSpeakText: (text: string) => Promise<void>;
  onClearChatNow: () => Promise<void>;
  onGoToPremium: () => void;
  pendingImageFile: File | null;
  onConsumePendingImage: () => void;
  autoStartDictationToken: number;
}

export const FloatingAssistant: React.FC<FloatingAssistantProps> = ({
  isOpen,
  onSetOpen,
  messages,
  activeHabit,
  onClearActiveHabit,
  totalCredits,
  sending,
  onSendMessage,
  onConfirmCard,
  onSpeakText,
  onClearChatNow,
  onGoToPremium,
  pendingImageFile,
  onConsumePendingImage,
  autoStartDictationToken,
}) => {
  const [input, setInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [confirmingCardId, setConfirmingCardId] = useState<string | null>(null);

  // Voice recording state: microphone -> speak -> ✓ finish (transcribe for review) or ✕ cancel
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);

  // Draggable bubble coordinates (persisted in component state while minimized)
  const [bubblePos, setBubblePos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(20, window.innerWidth - 88) : 24,
    y: typeof window !== 'undefined' ? Math.max(20, window.innerHeight - 92) : 24,
  }));
  const dragStateRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Draggable expanded chat panel coordinates (null = default bottom-right anchor until dragged)
  const [chatPos, setChatPos] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const chatDragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    width: number;
    height: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, width: 410, height: 620 });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // Keep bubble & chat panel inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setBubblePos((prev) => ({
        x: Math.min(Math.max(16, prev.x), Math.max(16, window.innerWidth - 76)),
        y: Math.min(Math.max(16, prev.y), Math.max(16, window.innerHeight - 76)),
      }));
      setChatPos((prev) => {
        if (!prev) return null;
        const rect = panelRef.current?.getBoundingClientRect();
        const w = rect?.width ?? 410;
        const h = rect?.height ?? 620;
        return {
          x: Math.min(Math.max(8, prev.x), Math.max(8, window.innerWidth - w - 8)),
          y: Math.min(Math.max(8, prev.y), Math.max(8, window.innerHeight - h - 8)),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, sending]);

  // Handle image uploaded directly from Matrix hero banner
  useEffect(() => {
    if (!pendingImageFile) return;
    const file = pendingImageFile;
    onConsumePendingImage();
    void handleImageFile(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingImageFile]);

  // Handle "Dictar mis actividades" CTA from Matrix banner
  useEffect(() => {
    if (autoStartDictationToken > 0 && totalCredits > 0 && !recording) {
      void startRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartDictationToken]);

  const handleSubmitText = async (e?: React.FormEvent, customText?: string) => {
    e?.preventDefault();
    const text = (customText ?? input).trim();
    if (!text || sending) return;
    if (totalCredits < 1) {
      setLocalError('Te quedaste sin créditos para usar el chat IA. Pasa a Premium para continuar.');
      return;
    }
    setLocalError(null);
    if (!customText) setInput('');
    await onSendMessage(text, undefined, 'text');
  };

  const handleImageFile = async (file: File) => {
    if (totalCredits < 2) {
      setLocalError('Necesitas al menos 2 créditos para analizar una imagen.');
      return;
    }
    setLocalError(null);
    try {
      const { base64, mimeType } = await compressImageFileToDataUrl(file, 1200, 0.8);
      await onSendMessage(
        input.trim() || 'Extrae las actividades o notas de esta imagen y acomódalas en mi matriz.',
        { type: 'image', mimeType, base64Data: base64 },
        'image',
      );
      setInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'No se pudo procesar la imagen.');
    }
  };

  const handleVideoFile = async (file: File) => {
    if (totalCredits < 2) {
      setLocalError('Necesitas al menos 2 créditos para procesar un video corto.');
      return;
    }
    setLocalError(null);
    if (file.size > 18 * 1024 * 1024) {
      setLocalError(
        'Este video supera el tamaño máximo (18 MB). Envía un video corto (máximo 60s) o una nota de voz.',
      );
      return;
    }
    try {
      const duration = await getVideoDurationSeconds(file);
      if (duration > 60) {
        setLocalError(
          `Este video dura ${Math.round(duration)}s y es muy largo (máximo 60 segundos). Envía un video más corto o una nota de voz.`,
        );
        return;
      }

      // Try extracting the audio track in the browser first so Gemini hears the exact spoken request quickly
      const extractedAudio = await tryExtractAudioFromVideo(file);
      if (extractedAudio) {
        await onSendMessage(
          input.trim() || 'Escucha el audio extraído de mi video corto y ayúdame con lo que pedí.',
          { type: 'audio', mimeType: extractedAudio.mimeType, base64Data: extractedAudio.base64 },
          'video',
        );
      } else {
        // Fallback: send the short video directly so Gemini extracts the audio server-side
        const base64 = await readFileAsBase64(file);
        await onSendMessage(
          input.trim() || 'Extrae y escucha el audio de este video corto para saber qué necesito.',
          { type: 'video', mimeType: file.type || 'video/mp4', base64Data: base64 },
          'video',
        );
      }
      setInput('');
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'No pudimos procesar ese video. Intenta con un video corto en MP4/WebM o una nota de voz.',
      );
    }
  };

  const startRecording = async () => {
    setLocalError(null);
    if (totalCredits < 2) {
      setLocalError('Necesitas al menos 2 créditos para dictar por voz.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      discardRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (discardRecordingRef.current || audioChunksRef.current.length === 0) return;

        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        setTranscribing(true);
        try {
          const base64Audio = await readFileAsBase64(audioBlob);
          const res = await fetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base64Audio,
              mimeType: audioBlob.type || 'audio/webm',
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text) {
            // Fallback: send raw audio directly to Gemini chat
            await onSendMessage(
              '',
              { type: 'audio', mimeType: audioBlob.type || 'audio/webm', base64Data: base64Audio },
              'audio',
            );
          } else {
            // Put transcribed text into input so user can review and send (exact KB workflow)
            setInput((prev) => (prev ? `${prev} ${data.text}` : data.text || ''));
          }
        } catch (err) {
          setLocalError(
            err instanceof Error ? err.message : 'No se pudo transcribir tu nota de voz.',
          );
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setLocalError('Permite el acceso al micrófono para dictar tus actividades o hábitos.');
    }
  };

  const finishRecording = () => {
    discardRecordingRef.current = false;
    mediaRecorderRef.current?.stop();
  };

  const cancelRecording = () => {
    discardRecordingRef.current = true;
    mediaRecorderRef.current?.stop();
  };

  const handlePlayTts = async (msgId: string, text: string) => {
    setSpeakingId(msgId);
    try {
      await onSpeakText(text);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'No se pudo reproducir el audio.');
    } finally {
      setSpeakingId(null);
    }
  };

  // Draggable Bubble Pointer Handlers
  const handleBubblePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: bubblePos.x,
      origY: bubblePos.y,
    };
  };

  const handleBubblePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      st.moved = true;
    }
    const nextX = Math.min(Math.max(12, st.origX + dx), window.innerWidth - 72);
    const nextY = Math.min(Math.max(12, st.origY + dy), window.innerHeight - 72);
    setBubblePos({ x: nextX, y: nextY });
  };

  const handleBubblePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    dragStateRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    if (!st.moved) {
      onSetOpen(true);
    }
  };

  // Minimized Draggable Bubble
  if (!isOpen) {
    return (
      <button
        type="button"
        onPointerDown={handleBubblePointerDown}
        onPointerMove={handleBubblePointerMove}
        onPointerUp={handleBubblePointerUp}
        style={{
          transform: `translate3d(${bubblePos.x}px, ${bubblePos.y}px, 0)`,
        }}
        title="Abrir Asistente IA (arrastra para mover)"
        aria-label="Abrir Asistente IA"
        className="fixed top-0 left-0 z-50 w-14 h-14 rounded-full bg-[#E11D38] hover:bg-[#F42442] text-white shadow-xl shadow-black/60 border border-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none transition-colors"
      >
        <MessageSquare className="w-6 h-6" />
      </button>
    );
  }

  // Draggable Expanded Chat Window Pointer Handlers
  const handleChatHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Do not start dragging when clicking action buttons inside the header
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    chatDragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (!chatPos) {
      setChatPos({ x: rect.left, y: rect.top });
    }
  };

  const handleChatHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = chatDragRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const maxX = Math.max(8, window.innerWidth - st.width - 8);
    const maxY = Math.max(8, window.innerHeight - st.height - 8);
    const nextX = Math.min(Math.max(8, st.origX + dx), maxX);
    const nextY = Math.min(Math.max(8, st.origY + dy), maxY);
    setChatPos({ x: nextX, y: nextY });
  };

  const handleChatHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    chatDragRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  };

  const quickPrompts = [
    'Dictar mis actividades de hoy',
    '¿Qué sigue?',
    '¿Cuántas llevo?',
    'Agregar un hábito',
  ];

  return (
    <section
      ref={panelRef}
      aria-label="Asistente IA"
      style={
        chatPos
          ? { transform: `translate3d(${chatPos.x}px, ${chatPos.y}px, 0)` }
          : undefined
      }
      className={`fixed z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[min(620px,calc(100vh-5rem))] bg-[#0B0B0E] border border-[#E11D38]/55 rounded-2xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden ${
        chatPos ? 'top-0 left-0' : 'bottom-4 right-4'
      }`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleChatHeaderPointerDown}
        onPointerMove={handleChatHeaderPointerMove}
        onPointerUp={handleChatHeaderPointerUp}
        onPointerCancel={handleChatHeaderPointerUp}
        title="Arrastra desde aquí para mover el chat por toda la pantalla"
        className="px-4 py-3 border-b border-zinc-900 flex items-center justify-between gap-2 bg-[#0E0E12] cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-zinc-600 shrink-0" />
          <Sparkles className="w-4 h-4 text-[#E11D38] shrink-0" />
          <span className="font-bold text-sm text-white whitespace-nowrap">Asistente</span>
          <span className="text-xs text-zinc-400 truncate">
            {formatSpanishDateLabel(getLocalIsoDate())}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void onClearChatNow()}
            title="Limpiar conversación ahora (también se limpia automáticamente cada 24h)"
            aria-label="Limpiar conversación"
            className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded-lg hover:bg-white/[0.05] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSetOpen(false)}
            title="Minimizar a burbuja arrastrable"
            aria-label="Minimizar asistente"
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.05] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Guided Habit Context Strip */}
      {activeHabit && (
        <div className="px-4 py-2 bg-[#160D10] border-b border-[#E11D38]/30 flex items-center justify-between gap-2 text-xs">
          <span className="text-zinc-200 truncate">
            Guiando hábito: <strong className="text-white">{activeHabit.name}</strong>
          </span>
          <button
            type="button"
            onClick={onClearActiveHabit}
            className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
            aria-label="Salir de guía de hábito"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="bg-[#18181F] border border-zinc-800/80 rounded-2xl p-4 text-sm text-zinc-200 leading-relaxed flex items-start justify-between gap-2">
            <p>
              ¡Hola! Empecemos con tu día efectivo: dicta, escribe, sube una foto o envía un video corto con tus actividades o hábitos y los acomodo por ti.
            </p>
            <button
              type="button"
              onClick={() =>
                void handlePlayTts(
                  'welcome',
                  '¡Hola! Empecemos con tu día efectivo: dicta, escribe, sube una foto o envía un video corto con tus actividades o hábitos y los acomodo por ti.',
                )
              }
              title="Escuchar mensaje"
              className="p-1 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
            >
              <Volume2 className={`w-4 h-4 ${speakingId === 'welcome' ? 'text-[#E11D38] animate-pulse' : ''}`} />
            </button>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[#E11D38] text-white'
                    : 'bg-[#18181F] border border-zinc-800/80 text-zinc-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => void handlePlayTts(msg.id, msg.text)}
                      title="Escuchar respuesta"
                      aria-label="Escuchar respuesta"
                      className="p-1 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                    >
                      <Volume2
                        className={`w-4 h-4 ${speakingId === msg.id ? 'text-[#E11D38] animate-pulse' : ''}`}
                      />
                    </button>
                  )}
                </div>

                {/* Confirmation Card for Complex Habits (Paradigms, Circle, Mission, Emotional Bank) */}
                {!isUser && msg.cardTitle && (
                  <div className="mt-3 p-3 rounded-xl bg-[#0D0D11] border border-[#E11D38]/35 space-y-2">
                    <p className="text-xs font-bold text-white">{msg.cardTitle}</p>
                    {msg.cardSummary && (
                      <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                        {msg.cardSummary}
                      </p>
                    )}
                    {msg.cardConfirmed ? (
                      <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        Guardado en tu historial
                      </p>
                    ) : msg.pendingCardData ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={confirmingCardId === msg.id}
                          onClick={async () => {
                            if (!msg.pendingCardData) return;
                            setConfirmingCardId(msg.id);
                            try {
                              await onConfirmCard(msg.id, msg.pendingCardData);
                            } finally {
                              setConfirmingCardId(null);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {confirmingCardId === msg.id ? 'Guardando...' : 'Confirmar y guardar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInput('Quiero editar esa tarjeta: ')}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs cursor-pointer"
                        >
                          Editar
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}

                {msg.source === 'telegram' && (
                  <p className={`text-[10px] mt-1 ${isUser ? 'text-white/75' : 'text-zinc-500'}`}>
                    vía Telegram
                  </p>
                )}
              </div>
            </div>
          );
        })}

        {(sending || transcribing) && (
          <div className="flex items-center gap-2 text-xs text-zinc-400 px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E11D38]" />
            <span>{transcribing ? 'Transcribiendo tu voz...' : 'Pensando y organizando...'}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Error Toast */}
      {localError && (
        <div className="mx-3 mb-2 px-3 py-2 rounded-xl bg-[#E11D38]/15 border border-[#E11D38]/40 text-xs text-zinc-100 flex items-center justify-between gap-2">
          <span>{localError}</span>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Suggestion Prompts */}
      {totalCredits > 0 ? (
        <>
          <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => {
                  if (prompt === 'Dictar mis actividades de hoy') {
                    void startRecording();
                  } else {
                    void handleSubmitText(undefined, prompt);
                  }
                }}
                className="px-2.5 py-1 rounded-full bg-[#15151B] hover:bg-[#1E1E27] border border-zinc-800 text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form onSubmit={(e) => void handleSubmitText(e)} className="p-3 border-t border-zinc-900 bg-[#0D0D11] space-y-2">
            {recording ? (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#1A0C10] border border-[#E11D38]/50">
                <div className="flex items-center gap-2 text-xs text-white font-medium">
                  <Mic className="w-4 h-4 text-[#E11D38] animate-pulse" />
                  <span>Grabando... habla con naturalidad</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={cancelRecording}
                    title="Cancelar grabación"
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={finishRecording}
                    title="Terminar y revisar texto"
                    className="p-1.5 rounded-lg bg-[#E11D38] hover:bg-[#F42442] text-white cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escribe o dicta tus actividades..."
                maxLength={4000}
                disabled={sending}
                className="w-full bg-[#15151B] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
              />
            )}

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageFile(f);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleVideoFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={sending || recording}
                  onClick={() => imageInputRef.current?.click()}
                  title="Subir imagen (2 créditos)"
                  aria-label="Subir imagen"
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-40"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={sending || recording}
                  onClick={() => void startRecording()}
                  title="Dictar por voz (2 créditos)"
                  aria-label="Dictar por voz"
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-40"
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={sending || recording}
                  onClick={() => videoInputRef.current?.click()}
                  title="Subir video corto hasta 60s (2 créditos)"
                  aria-label="Subir video corto"
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-40"
                >
                  <Video className="w-4 h-4" />
                </button>
                <span className="text-[11px] text-zinc-500 pl-1 tabular-nums">
                  {totalCredits} cr · auto-limpieza 24h
                </span>
              </div>

              <button
                type="submit"
                disabled={sending || !input.trim() || recording}
                aria-label="Enviar mensaje"
                className="w-9 h-9 rounded-full bg-[#E11D38] hover:bg-[#F42442] text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="p-4 border-t border-zinc-900 bg-[#140C0F] space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#E11D38] shrink-0 mt-0.5" />
            <p className="text-xs text-zinc-300 leading-relaxed">
              Te quedaste sin créditos diarios. Puedes seguir editando manualmente tu Matriz y marcando tus hábitos de hoy, o activar Premium para seguir usando el asistente IA.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onSetOpen(false);
              onGoToPremium();
            }}
            className="w-full py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer"
          >
            Activar Plan Premium
          </button>
        </div>
      )}
    </section>
  );
};
