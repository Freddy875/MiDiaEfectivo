import React, { useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Circle,
  Unlink,
  UploadCloud,
  AlertCircle,
} from 'lucide-react';
import type { MatrixTask, PublicServerConfig } from '../types';

interface MicrosoftTask {
  id: string;
  title: string;
  status: string;
  importance: string;
}

interface TodoViewProps {
  tasks: MatrixTask[];
  serverConfig: PublicServerConfig;
  msConnected: boolean;
  msEmail: string | null;
  msTasks: MicrosoftTask[];
  loading: boolean;
  onRefreshStatusAndTasks: () => Promise<void>;
  onExportTasksToMicrosoft: (tasksToExport: MatrixTask[]) => Promise<number>;
  onDisconnectMicrosoft: () => Promise<void>;
}

export const TodoView: React.FC<TodoViewProps> = ({
  tasks,
  serverConfig,
  msConnected,
  msEmail,
  msTasks,
  loading,
  onRefreshStatusAndTasks,
  onExportTasksToMicrosoft,
  onDisconnectMicrosoft,
}) => {
  const [connecting, setConnecting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        setFeedback('Cuenta de Microsoft conectada correctamente.');
        void onRefreshStatusAndTasks();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'No se pudo conectar con Microsoft.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onRefreshStatusAndTasks]);

  const handleConnect = async () => {
    setError(null);
    setFeedback(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/microsoft/auth/url', { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'No se pudo iniciar la conexión con Microsoft.');
      }

      const popup = window.open(data.url, 'ms_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Activa las ventanas emergentes (popups) para conectar tu cuenta de Microsoft.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await onRefreshStatusAndTasks();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Error conectando con Microsoft.');
    }
  };

  const unexportedTasks = tasks.filter((t) => !t.exportedToMicrosoft);

  const handleExport = async () => {
    if (unexportedTasks.length === 0) {
      setFeedback('Todas tus actividades actuales ya fueron exportadas a Microsoft To Do.');
      return;
    }
    setExporting(true);
    setError(null);
    setFeedback(null);
    try {
      const count = await onExportTasksToMicrosoft(unexportedTasks);
      setFeedback(`Se exportaron ${count} actividad${count === 1 ? '' : 'es'} a tu lista "Mi día efectivo" en Microsoft To Do.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al exportar tareas.');
    } finally {
      setExporting(false);
    }
  };

  const callbackUri = `${window.location.origin}/auth/callback`;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Microsoft To Do</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Conecta tu cuenta de Microsoft mediante Azure OAuth y exporta tus cuadrantes directamente a To Do.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {msConnected ? (
            <>
              <button
                type="button"
                onClick={() => void onRefreshStatusAndTasks()}
                disabled={loading}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#111115] hover:bg-[#1A1A22] border border-zinc-800 text-sm text-zinc-200 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                Sincronizar
              </button>
              <button
                type="button"
                onClick={() => void onDisconnectMicrosoft()}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#111115] hover:bg-zinc-900 border border-zinc-800 text-sm text-zinc-400 hover:text-white cursor-pointer whitespace-nowrap"
              >
                <Unlink className="w-4 h-4" />
                Desconectar
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              {connecting ? 'Conectando...' : 'Conectar cuenta de Microsoft'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-[#E11D38]/12 border border-[#E11D38]/40 text-sm text-zinc-100">
          <AlertCircle className="w-5 h-5 text-[#E11D38] shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {feedback && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p>{feedback}</p>
        </div>
      )}

      {/* Connection Status + Export Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Matrix -> Microsoft To Do Export Card */}
        <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">Exportar desde tu Matriz</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {unexportedTasks.length} pendiente{unexportedTasks.length === 1 ? '' : 's'} de exportar hoy · {tasks.length} totales
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={!msConnected || exporting || unexportedTasks.length === 0}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              {exporting ? 'Exportando...' : 'Exportar a To Do'}
            </button>
          </div>

          {tasks.length === 0 ? (
            <p className="text-sm text-zinc-500 py-6 text-center">
              Agrega actividades en tu Matriz Eisenhower para exportarlas aquí.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-800/70">
              {tasks.map((task) => (
                <li key={task.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-sm truncate ${task.completed ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>
                      {task.title}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Cuadrante {task.quadrant} · {task.exportedToMicrosoft ? 'Exportada' : 'Pendiente de exportar'}
                    </p>
                  </div>
                  {task.exportedToMicrosoft ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-zinc-600 shrink-0" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Connected Microsoft Account & Azure OAuth Info */}
        <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">Lista en Microsoft To Do</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {msConnected
                  ? `Conectado como ${msEmail || 'Cuenta Microsoft'}`
                  : 'Listo para configuración de Azure OAuth (Microsoft Graph)'}
              </p>
            </div>
          </div>

          {msConnected ? (
            msTasks.length === 0 ? (
              <p className="text-sm text-zinc-500 py-6 text-center">
                No hay tareas todavía en tu lista &quot;Mi día efectivo&quot; de Microsoft To Do.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-800/70 max-h-80 overflow-y-auto">
                {msTasks.map((mt) => (
                  <li key={mt.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className={mt.status === 'completed' ? 'line-through text-zinc-500' : 'text-zinc-200'}>
                      {mt.title}
                    </span>
                    <span className="text-xs text-zinc-500 shrink-0">
                      {mt.importance === 'high' ? 'Alta' : 'Normal'}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <div className="space-y-3 text-xs text-zinc-400 leading-relaxed">
              <p>
                {serverConfig.microsoftConfigured
                  ? 'Tus credenciales de Azure están listas. Haz clic en "Conectar cuenta de Microsoft" para sincronizar tus tareas.'
                  : 'Para activar la sincronización directa con tu cuenta de Microsoft To Do, registra una aplicación en Azure Portal (Microsoft Entra ID) con los permisos Tasks.ReadWrite y User.Read.'}
              </p>
              <div className="p-3 rounded-xl bg-black/50 border border-zinc-800 space-y-1.5 font-mono text-[11px] text-zinc-300">
                <p className="text-zinc-500">Redirect URI:</p>
                <p className="break-all select-all">{callbackUri}</p>
                <p className="text-zinc-500 pt-1">Secrets en AI Studio:</p>
                <p>MICROSOFT_CLIENT_ID · MICROSOFT_CLIENT_SECRET</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
