import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  Copy,
  Check,
  Unlink,
  ExternalLink,
  Crown,
  Upload,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Clock,
  Share2,
  Download,
  Link2,
} from 'lucide-react';
import type { PaymentReceipt, PublicServerConfig, UserProfile } from '../types';
import { LIMITS } from '../types';
import { compressImageFileToDataUrl } from '../lib/dateUtils';

interface TelegramPremiumViewProps {
  profile: UserProfile;
  serverConfig: PublicServerConfig;
  myReceipts: PaymentReceipt[];
  onGenerateTelegramCode: () => Promise<{ code: string; expiresAt: number }>;
  onUnlinkTelegram: () => Promise<void>;
  onClearChatsBoth: () => Promise<void>;
  onSubmitPaymentReceipt: (input: {
    concept: string;
    receiptImageData: string;
    amountMxn: number;
  }) => Promise<void>;
}

function makeCaptcha() {
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 9) + 1;
  return { a, b, answer: a + b };
}

export const TelegramPremiumView: React.FC<TelegramPremiumViewProps> = ({
  profile,
  serverConfig,
  myReceipts,
  onGenerateTelegramCode,
  onUnlinkTelegram,
  onClearChatsBoth,
  onSubmitPaymentReceipt,
}) => {
  const [generatingCode, setGeneratingCode] = useState(false);
  const [localGeneratedCode, setLocalGeneratedCode] = useState<string>('');
  const [codeExpiresAt, setCodeExpiresAt] = useState<number>(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedBotLink, setCopiedBotLink] = useState(false);
  const [sharedQrFeedback, setSharedQrFeedback] = useState<string | null>(null);
  const [copiedClabe, setCopiedClabe] = useState(false);
  const [copiedCorreo, setCopiedCorreo] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [cleaningChats, setCleaningChats] = useState(false);

  // Manual Payment Receipt Form
  const [concept, setConcept] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [captcha, setCaptcha] = useState(makeCaptcha);
  const [captchaInput, setCaptchaInput] = useState('');
  const [submittingReceipt, setSubmittingReceipt] = useState(false);
  const [receiptFeedback, setReceiptFeedback] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const isLinked = Boolean(profile.telegramChatId);
  const activeCode = profile.telegramLinkCode || localGeneratedCode;
  const botUsername = (
    serverConfig.telegramBotUsername || 'MiDiaEfectivoRexFett_bot'
  )
    .trim()
    .replace(/^@/, '');
  const baseBotUrl = `https://t.me/${botUsername}`;
  const isCodeExpired = Boolean(activeCode && codeExpiresAt > 0 && secondsLeft <= 0);
  const botUrl = `${baseBotUrl}${activeCode && !isLinked && !isCodeExpired ? `?start=${activeCode}` : ''}`;
  const telegramAppUrl = `tg://resolve?domain=${botUsername}${activeCode && !isLinked && !isCodeExpired ? `&start=${activeCode}` : ''}`;
  const qrImageUrl = '/assets/aistudio/image_54d12027.png';

  // Restore stored 10-minute expiration timestamp for the active code
  useEffect(() => {
    if (!activeCode || isLinked) {
      setCodeExpiresAt(0);
      setSecondsLeft(0);
      return;
    }
    const key = `mde_tg_code_exp_${profile.uid}_${activeCode}`;
    try {
      const saved = Number(localStorage.getItem(key) || '0');
      if (saved > 0) {
        setCodeExpiresAt(saved);
        setSecondsLeft(Math.max(0, Math.ceil((saved - Date.now()) / 1000)));
      }
    } catch {
      // Ignore storage access errors
    }
  }, [activeCode, isLinked, profile.uid]);

  // Live 1-second countdown clock for the 10-minute linking code
  useEffect(() => {
    if (!codeExpiresAt || isLinked) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((codeExpiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [codeExpiresAt, isLinked]);

  const formattedCountdown = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  const handleCopy = async (text: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleShareQr = async () => {
    setSharedQrFeedback(null);
    const shareText = `Chatea con el asistente de Mi día efectivo en Telegram: @${botUsername} (${baseBotUrl})`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const resp = await fetch(qrImageUrl);
          const blob = await resp.blob();
          const file = new File([blob], `QR-${botUsername}.png`, { type: blob.type || 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `Bot de Telegram @${botUsername}`,
              text: shareText,
              files: [file],
            });
            setSharedQrFeedback('Código QR compartido.');
            return;
          }
        } catch {
          // Fallback to URL share below
        }
        await navigator.share({
          title: `Bot de Telegram @${botUsername}`,
          text: shareText,
          url: baseBotUrl,
        });
        setSharedQrFeedback('Enlace compartido.');
        return;
      }
      await navigator.clipboard.writeText(baseBotUrl);
      setSharedQrFeedback('Enlace del bot copiado para compartir.');
      setTimeout(() => setSharedQrFeedback(null), 2500);
    } catch {
      // User cancelled native share sheet
    }
  };

  const handleGenerateCode = async () => {
    setGeneratingCode(true);
    setCodeError(null);
    try {
      const result = await onGenerateTelegramCode();
      if (result.code) {
        const exp = result.expiresAt || Date.now() + 10 * 60 * 1000;
        setLocalGeneratedCode(result.code);
        setCodeExpiresAt(exp);
        setSecondsLeft(Math.max(0, Math.ceil((exp - Date.now()) / 1000)));
        try {
          localStorage.setItem(`mde_tg_code_exp_${profile.uid}_${result.code}`, String(exp));
        } catch {
          // Ignore storage access errors
        }
      } else {
        setCodeError('No se pudo generar el código. Intenta nuevamente.');
      }
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Error al generar el código de 8 dígitos.');
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    try {
      await onUnlinkTelegram();
    } finally {
      setUnlinking(false);
    }
  };

  const handleReceiptFile = async (file: File) => {
    setReceiptError(null);
    try {
      const { dataUrl } = await compressImageFileToDataUrl(file, 900, 0.7);
      if (dataUrl.length > 440000) {
        const smaller = await compressImageFileToDataUrl(file, 650, 0.55);
        setReceiptDataUrl(smaller.dataUrl);
      } else {
        setReceiptDataUrl(dataUrl);
      }
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'No se pudo procesar la imagen del comprobante.');
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setReceiptError(null);
    setReceiptFeedback(null);

    if (!receiptDataUrl) {
      setReceiptError('Sube la imagen de tu comprobante de transferencia.');
      return;
    }
    if (Number(captchaInput.trim()) !== captcha.answer) {
      setReceiptError('La respuesta del captcha es incorrecta. Intenta nuevamente.');
      setCaptcha(makeCaptcha());
      setCaptchaInput('');
      return;
    }

    setSubmittingReceipt(true);
    try {
      await onSubmitPaymentReceipt({
        concept: concept.trim().slice(0, LIMITS.RECEIPT_CONCEPT_MAX),
        receiptImageData: receiptDataUrl,
        amountMxn: serverConfig.pago.montoMxn,
      });
      setConcept('');
      setReceiptDataUrl('');
      setCaptcha(makeCaptcha());
      setCaptchaInput('');
      setReceiptFeedback(
        'Comprobante enviado correctamente. El administrador recibirá una alerta y activará tu Plan Premium al validarlo.',
      );
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'Error al enviar comprobante.');
    } finally {
      setSubmittingReceipt(false);
    }
  };

  const latestPending = useMemo(
    () => myReceipts.find((r) => r.status === 'pending'),
    [myReceipts],
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-8 pb-28">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-white">Telegram y Plan Premium</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Vincula tu bot permanente de Telegram en tiempo real y administra tus créditos diarios y semanales.
        </p>
      </div>

      {/* SECTION 1: PERMANENT TELEGRAM BOT */}
      <section className="rounded-2xl bg-[#111115] border border-zinc-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Send className="w-5 h-5 text-[#E11D38]" />
              Bot permanente de Telegram (@{botUsername})
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
              Vincula tu cuenta una sola vez. La conexión permanece activa sin volver a pedir códigos (a menos que elijas Desvincular o pierdas el chat). Las conversaciones en Web y Telegram se limpian automáticamente cada 24 horas para mantener la comunicación ágil.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={telegramAppUrl}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              title="Abre directamente el chat del bot en tu app de Telegram (Escritorio o Móvil)"
            >
              <Send className="w-4 h-4" />
              Abrir en Telegram App
            </a>
            <a
              href={botUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 transition-colors whitespace-nowrap"
              title="Abrir en Telegram Web (t.me)"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir en web
            </a>
            <button
              type="button"
              onClick={() => void handleCopy(botUrl, setCopiedBotLink)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 cursor-pointer whitespace-nowrap"
              title="Copiar enlace directo del bot de Telegram"
            >
              {copiedBotLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              {copiedBotLink ? 'Enlace copiado' : 'Copiar enlace'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5 items-start">
          <div className="space-y-4">
            {isLinked ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-emerald-200">
                    Telegram vinculado permanentemente
                  </p>
                  <p className="text-xs text-emerald-300/80">
                    Chat ID: <span className="font-mono">{profile.telegramChatId}</span>
                    {profile.telegramUsername ? ` · @${profile.telegramUsername}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={cleaningChats}
                    onClick={async () => {
                      setCleaningChats(true);
                      try {
                        await onClearChatsBoth();
                      } finally {
                        setCleaningChats(false);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/40 hover:bg-black/70 border border-zinc-700 text-xs text-zinc-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {cleaningChats ? 'Limpiando...' : 'Limpiar chats (Web y Telegram)'}
                  </button>
                  <button
                    type="button"
                    disabled={unlinking}
                    onClick={() => void handleUnlink()}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-[#E11D38]/20 border border-zinc-700 hover:border-[#E11D38]/50 text-xs text-zinc-200 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5 text-[#E11D38]" />
                    {unlinking ? 'Desvinculando...' : 'Desvincular'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#0A0A0D] border border-zinc-800/80 space-y-4">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-200">
                    Código único de vinculación (8 dígitos)
                  </p>
                  {activeCode ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-4 py-2 rounded-xl bg-[#16161D] border font-mono text-xl font-bold tracking-[0.2em] tabular-nums ${
                            isCodeExpired
                              ? 'border-zinc-700 text-zinc-500 line-through'
                              : 'border-[#E11D38]/40 text-white'
                          }`}
                        >
                          {activeCode}
                        </span>
                        <button
                          type="button"
                          disabled={isCodeExpired}
                          onClick={() => void handleCopy(activeCode, setCopiedCode)}
                          className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 cursor-pointer disabled:opacity-40"
                        >
                          {copiedCode ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                          {copiedCode ? 'Copiado' : 'Copiar código'}
                        </button>
                      </div>

                      {codeExpiresAt > 0 && (
                        <div className="flex items-center gap-2 text-xs">
                          <Clock
                            className={`w-3.5 h-3.5 ${
                              isCodeExpired ? 'text-[#E11D38]' : 'text-amber-400'
                            }`}
                          />
                          {isCodeExpired ? (
                            <span className="text-[#FF5C72] font-medium">
                              Código expirado (pasaron 10 min) · Genera uno nuevo para vincular.
                            </span>
                          ) : (
                            <span className="text-zinc-300">
                              Código válido por{' '}
                              <strong className="font-mono tabular-nums text-white">
                                {formattedCountdown}
                              </strong>{' '}
                              min · Al vincularse, queda conectado todo el tiempo.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Genera tu código de 8 dígitos (válido por 10 minutos), abre{' '}
                      <span className="text-zinc-200 font-mono">@{botUsername}</span> (o escanea el código QR) y pégalo en el chat. Una vez vinculado, tu cuenta permanece conectada todo el tiempo.
                    </p>
                  )}

                  {codeError && <p className="text-xs text-[#FF5C72]">{codeError}</p>}

                  <button
                    type="button"
                    disabled={generatingCode}
                    onClick={() => void handleGenerateCode()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E11D38]/15 hover:bg-[#E11D38]/25 border border-[#E11D38]/40 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingCode ? 'animate-spin' : ''}`} />
                    {generatingCode
                      ? 'Generando código...'
                      : activeCode
                        ? 'Generar nuevo código'
                        : 'Generar código de 8 dígitos'}
                  </button>
                </div>

                <div className="pt-3 border-t border-zinc-800/80 text-xs text-zinc-400 space-y-1.5 leading-relaxed">
                  <p className="text-zinc-200 font-semibold">Qué recibirás en Telegram:</p>
                  <p>· Lista de hábitos con casillas (✅ cumplido / ⬜ pendiente).</p>
                  <p>· Actualizaciones en tiempo real de tus cuadrantes de la Matriz.</p>
                  <p>· Créditos restantes, enlace directo a esta app web y botón 🔊 Escuchar (audio TTS).</p>
                  <p>· Acepta texto, notas de voz, fotos y videos cortos (extrae el audio).</p>
                </div>
              </div>
            )}
          </div>

          {/* Official QR Card for @MiDiaEfectivoRexFett_bot */}
          <div className="p-4 rounded-xl bg-[#0A0A0D] border border-zinc-800 flex flex-col items-center text-center space-y-3">
            <img
              src={qrImageUrl}
              alt={`Código QR de Telegram @${botUsername}`}
              className="w-44 h-44 rounded-xl object-contain bg-white p-1 border border-zinc-700"
            />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-white">Escanea para abrir el bot</p>
              <p className="text-[11px] font-mono text-zinc-400">@{botUsername}</p>
            </div>
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleShareQr()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#E11D38] hover:bg-[#F42442] text-white text-[11px] font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Compartir
              </button>
              <a
                href={qrImageUrl}
                download={`QR-${botUsername}.png`}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Guardar QR
              </a>
            </div>
            {sharedQrFeedback && (
              <p className="text-[11px] text-emerald-400">{sharedQrFeedback}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-1">
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Limpieza automática del historial de chat (Web y Telegram) cada 24 horas.
          </span>
          <span className="font-mono">
            Enlace directo: {baseBotUrl}
          </span>
        </div>
      </section>

      {/* SECTION 2: CREDITS & PREMIUM PLANS */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Crown className="w-5 h-5 text-[#E11D38]" />
          Créditos y Plan Premium
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Free Tier Card */}
          <div
            className={`rounded-2xl border p-6 space-y-4 ${
              profile.plan === 'free'
                ? 'bg-[#111115] border-zinc-700'
                : 'bg-[#0C0C10] border-zinc-900 opacity-75'
            }`}
          >
            <div className="flex items-baseline justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Cuenta Gratuita</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Ideal para empezar tu rutina diaria</p>
              </div>
              <span className="text-2xl font-extrabold text-white tabular-nums">$0 MXN</span>
            </div>
            <ul className="space-y-2 text-sm text-zinc-300">
              <li>· 10 créditos diarios (recarga automática cada 24h)</li>
              <li>· 1 crédito por mensaje de texto · 2 créditos por audio, imagen o video</li>
              <li>· Edición manual de Matriz y registro de hábitos del día siempre disponibles</li>
              <li className="text-xs text-zinc-400 font-mono">
                · Modelo IA: {serverConfig.models.free}
              </li>
            </ul>
            {profile.plan === 'free' && (
              <div className="pt-2 text-xs font-mono tabular-nums text-zinc-400">
                Saldo actual: <strong className="text-white">{profile.dailyCredits} / 10</strong> créditos hoy
              </div>
            )}
          </div>

          {/* Premium Tier Card */}
          <div className="rounded-2xl bg-gradient-to-br from-[#1C0C11] via-[#130C0F] to-[#111115] border border-[#E11D38]/50 p-6 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-white">Plan Premium</h3>
                <p className="text-xs text-zinc-300 mt-0.5">Para productividad diaria sin fricción</p>
              </div>
              <div className="text-right">
                <span className="text-2xl font-extrabold text-white tabular-nums">
                  ${serverConfig.pago.precioRegularMxn} MXN
                </span>
                <p className="text-[11px] text-[#FF6B81] font-semibold tabular-nums">
                  Transferencia directa: ${serverConfig.pago.montoMxn} MXN
                </p>
              </div>
            </div>
            <ul className="space-y-2 text-sm text-zinc-200">
              <li>· 80 créditos diarios (se recargan cada 24 horas)</li>
              <li>· 400 créditos semanales adicionales (recarga cada semana)</li>
              <li>· Creación ilimitada de hábitos, chat IA multimodal y Telegram prioritario</li>
              <li className="text-xs text-zinc-300 font-mono">
                · Modelo IA: {serverConfig.models.premium}
              </li>
            </ul>
            {profile.plan === 'premium' && (
              <div className="pt-2 text-xs font-mono tabular-nums text-emerald-300">
                Plan activo · {profile.dailyCredits} hoy · {profile.weeklyCredits} semanales
                {profile.premiumCode ? ` · Código: ${profile.premiumCode}` : ''}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: MANUAL TRANSFER PAYMENT (NO GATEWAY) */}
      <section className="rounded-2xl bg-[#111115] border border-zinc-800 p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-white">Activar Premium por transferencia manual</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Realiza tu transferencia por <strong className="text-white">${serverConfig.pago.montoMxn} MXN</strong>, sube tu comprobante y valida el captcha. Sin pasarelas ni suscripciones automáticas.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bank Transfer Info */}
          <div className="p-5 rounded-xl bg-[#0A0A0D] border border-zinc-800 space-y-3 text-sm">
            <h3 className="text-xs font-semibold text-zinc-400">Datos bancarios para transferencia</h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 text-xs">Nombre / Beneficiario</span>
                <span className="text-zinc-100 font-medium text-xs text-right">{serverConfig.pago.nombre}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 text-xs">Banco / Cliente</span>
                <span className="text-zinc-100 font-medium text-xs text-right">{serverConfig.pago.cliente}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 text-xs">CLABE</span>
                <div className="flex items-center gap-2">
                  <span className="text-white font-mono text-xs tabular-nums">{serverConfig.pago.clabe}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(serverConfig.pago.clabe, setCopiedClabe)}
                    className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                    title="Copiar CLABE"
                  >
                    {copiedClabe ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 text-xs">Monto transferencia</span>
                <span className="text-[#E11D38] font-bold font-mono text-sm tabular-nums">
                  ${serverConfig.pago.montoMxn} MXN
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 text-xs">Correo de pago / contacto</span>
                <div className="flex items-center gap-2">
                  <span className="text-zinc-200 font-mono text-xs">{serverConfig.pago.correo}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(serverConfig.pago.correo, setCopiedCorreo)}
                    className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                    title="Copiar correo de pago"
                  >
                    {copiedCorreo ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {latestPending && (
              <div className="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                Tienes un comprobante pendiente de revisión. Te avisaremos en cuanto el administrador lo apruebe.
              </div>
            )}
          </div>

          {/* Receipt Upload + Captcha Form */}
          <form onSubmit={handleSubmitReceipt} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Imagen del comprobante *
              </label>
              <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-[#0A0A0D] border border-dashed border-zinc-700 hover:border-[#E11D38] transition-colors cursor-pointer">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleReceiptFile(f);
                  }}
                />
                {receiptDataUrl ? (
                  <img
                    src={receiptDataUrl}
                    alt="Vista previa de comprobante"
                    className="max-h-36 rounded-lg object-contain border border-zinc-800"
                  />
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-zinc-500" />
                    <span className="text-xs text-zinc-400">
                      Haz clic para subir captura o foto de tu comprobante
                    </span>
                  </>
                )}
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Concepto o referencia (opcional)
              </label>
              <input
                type="text"
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                maxLength={LIMITS.RECEIPT_CONCEPT_MAX}
                placeholder="Ej. Transferencia SPEI 17 dic - Mi cuenta"
                className="w-full bg-[#0A0A0D] border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-[#E11D38]"
              />
            </div>

            {/* Captcha Validation */}
            <div className="p-3 rounded-xl bg-[#0A0A0D] border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <ShieldCheck className="w-4 h-4 text-[#E11D38]" />
                <span>
                  Validación: ¿cuánto es{' '}
                  <strong className="text-white font-mono">
                    {captcha.a} + {captcha.b}
                  </strong>
                  ?
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  required
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value)}
                  placeholder="Resultado"
                  className="w-24 bg-[#14141A] border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-[#E11D38]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCaptcha(makeCaptcha());
                    setCaptchaInput('');
                  }}
                  title="Cambiar operación"
                  className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {receiptError && <p className="text-xs text-[#FF5C72]">{receiptError}</p>}
            {receiptFeedback && <p className="text-xs text-emerald-400">{receiptFeedback}</p>}

            <button
              type="submit"
              disabled={submittingReceipt}
              className="w-full py-2.5 px-4 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {submittingReceipt ? 'Enviando comprobante...' : 'Enviar comprobante para validación'}
            </button>
          </form>
        </div>

        {/* User's own receipt history */}
        {myReceipts.length > 0 && (
          <div className="pt-4 border-t border-zinc-800/80 space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">Mis comprobantes enviados</h3>
            <div className="divide-y divide-zinc-800/70">
              {myReceipts.map((r) => (
                <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-zinc-200 font-medium">${r.amountMxn} MXN</span>
                    {r.concept && <span className="text-zinc-500"> · {r.concept}</span>}
                    {r.generatedAccessCode && (
                      <span className="text-emerald-400 font-mono"> · Código: {r.generatedAccessCode}</span>
                    )}
                    {r.adminNote && <span className="text-zinc-400"> · {r.adminNote}</span>}
                  </div>
                  <span
                    className={`font-semibold ${
                      r.status === 'approved'
                        ? 'text-emerald-400'
                        : r.status === 'rejected'
                          ? 'text-[#E11D38]'
                          : 'text-amber-400'
                    }`}
                  >
                    {r.status === 'approved'
                      ? 'Aprobado'
                      : r.status === 'rejected'
                        ? 'Rechazado'
                        : 'Pendiente'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
