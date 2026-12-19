import React, { useState } from 'react';
import {
  LayoutGrid,
  Compass,
  Send,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  Lock,
  User as UserIcon,
  ArrowLeft,
} from 'lucide-react';

interface LoginScreenProps {
  onGoogleAuth: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (name: string, email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  error: string | null;
  notice: string | null;
  onClearFeedback: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleAuth,
  onEmailSignIn,
  onEmailSignUp,
  onResetPassword,
  error,
  notice,
  onClearFeedback,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    onClearFeedback();
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleGoogleClick = async () => {
    setLocalError(null);
    onClearFeedback();
    setGoogleLoading(true);
    try {
      await onGoogleAuth();
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearFeedback();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Escribe un correo electrónico válido.');
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        await onResetPassword(cleanEmail);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setLocalError('Escribe tu nombre para crear tu cuenta.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Las contraseñas no coinciden. Revisa con el ícono del ojito.');
        return;
      }
      setSubmitting(true);
      try {
        await onEmailSignUp(name.trim(), cleanEmail, password);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await onEmailSignIn(cleanEmail, password);
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || error;

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 flex flex-col justify-center items-center px-6 py-10">
      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-10 items-center">
        {/* Left Editorial Pitch */}
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.svg"
              alt="Mi día efectivo"
              className="w-10 h-10 rounded-xl shadow-lg shadow-[#E11D38]/20 shrink-0"
            />
            <span className="text-xl font-extrabold tracking-tight text-white">
              Mi día efectivo
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
            Prioriza lo que importa y construye hábitos que permanecen.
          </h1>

          <p className="text-base text-zinc-400 leading-relaxed max-w-xl">
            Dicta tus actividades, clasifícalas al instante en tu Matriz de Eisenhower, agrega todos los hábitos que quieras y mantén todo sincronizado con Microsoft To Do y Telegram.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-[#111115] border border-zinc-800/90 space-y-1.5">
              <LayoutGrid className="w-4 h-4 text-[#E11D38]" />
              <p className="text-sm font-bold text-white">Matriz Eisenhower + IA</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Texto, voz, fotos o videos cortos acomodados en 4 cuadrantes.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#111115] border border-zinc-800/90 space-y-1.5">
              <Compass className="w-4 h-4 text-[#E11D38]" />
              <p className="text-sm font-bold text-white">Hábitos y Comunidad</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Agrega todos los hábitos que quieras, lleva tu historial diario y adopta hábitos de la comunidad.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#111115] border border-zinc-800/90 space-y-1.5">
              <Send className="w-4 h-4 text-[#E11D38]" />
              <p className="text-sm font-bold text-white">Bot permanente de Telegram</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Vinculación permanente con código de 8 dígitos y audio TTS.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#111115] border border-zinc-800/90 space-y-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#E11D38]" />
              <p className="text-sm font-bold text-white">Microsoft To Do</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Exporta tus tareas priorizadas directo a tu cuenta de Microsoft.
              </p>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="rounded-2xl bg-[#111115] border border-[#E11D38]/35 p-7 sm:p-8 space-y-5">
          {/* Mode Tabs (Login / Register) */}
          {mode !== 'forgot' ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#09090D] border border-zinc-800">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#E11D38] text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#E11D38] text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Crear cuenta
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a iniciar sesión
            </button>
          )}

          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-white">
              {mode === 'login'
                ? 'Inicia sesión'
                : mode === 'register'
                  ? 'Crea tu cuenta'
                  : 'Recupera tu contraseña'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {mode === 'login'
                ? 'Entra con Google o con tu correo y contraseña para sincronizar tu Matriz, tus hábitos y tus créditos.'
                : mode === 'register'
                  ? 'Regístrate rápido con Google o crea una cuenta con cualquier correo (Gmail, Outlook, Yahoo, iCloud, etc.).'
                  : 'Te enviaremos un enlace a tu correo para restablecer tu contraseña de forma segura.'}
            </p>
          </div>

          {activeError && (
            <div className="p-3 rounded-xl bg-[#E11D38]/15 border border-[#E11D38]/40 text-xs text-zinc-100 leading-relaxed">
              {activeError}
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 leading-relaxed">
              {notice}
            </div>
          )}

          {/* Google Primary Button */}
          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => void handleGoogleClick()}
                disabled={googleLoading || submitting}
                className="w-full py-3 px-4 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.7 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.15 14.7 3.25 12.17 3.25 7.23 3.25 3.25 7.23 3.25 12.55s3.98 9.3 8.92 9.3c5.15 0 8.56-3.62 8.56-8.72 0-.59-.06-1.36-.38-2.03z"
                  />
                </svg>
                {googleLoading
                  ? 'Conectando con Google...'
                  : mode === 'register'
                    ? 'Crear cuenta con Google'
                    : 'Continuar con Google'}
              </button>

              <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                <div className="h-px flex-1 bg-zinc-800" />
                <span>o usa otro correo</span>
                <div className="h-px flex-1 bg-zinc-800" />
              </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Tu nombre
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    placeholder="Ej. Ana García"
                    className="w-full bg-[#09090D] border border-zinc-800 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  placeholder="tu@correo.com"
                  className="w-full bg-[#09090D] border border-zinc-800 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-zinc-300">Contraseña</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] text-[#E11D38] hover:text-[#FF4A62] cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={6}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full bg-[#09090D] border border-zinc-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="p-1.5 text-zinc-400 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Confirmar contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={6}
                    placeholder="Repite tu contraseña"
                    className="w-full bg-[#09090D] border border-zinc-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    title={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="p-1.5 text-zinc-400 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-[#E11D38]/60 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'Procesando...'
                : mode === 'login'
                  ? 'Iniciar sesión con correo'
                  : mode === 'register'
                    ? 'Crear cuenta con correo'
                    : 'Enviar enlace de recuperación'}
            </button>
          </form>

          <p className="text-xs text-zinc-500 leading-relaxed pt-1">
            Incluye 10 créditos diarios gratuitos (recarga cada 24 horas) y agrega todos los hábitos que quieras desde el primer día.
          </p>
        </div>
      </div>
    </div>
  );
};
