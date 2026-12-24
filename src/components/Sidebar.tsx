import React, { useState } from 'react';
import {
  LayoutGrid,
  ListTodo,
  Compass,
  Users,
  Send,
  ShieldAlert,
  RefreshCw,
  LogOut,
  Clock,
  Crown,
  Check,
  X,
} from 'lucide-react';
import type { NavSection, UserProfile } from '../types';
import { formatClock12h } from '../lib/dateUtils';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  profile: UserProfile;
  isAdmin: boolean;
  matrixCount: number;
  todoCount: number;
  habitsCount: number;
  pendingReceiptsCount: number;
  microsoftSyncing: boolean;
  onQuickSyncMicrosoft: () => void;
  onUpdateSchedules: (matrixStartTime: string, dayRecapTime: string) => Promise<void>;
  onSignOut: () => void;
  authProviderLabel?: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  profile,
  isAdmin,
  matrixCount,
  todoCount,
  habitsCount,
  pendingReceiptsCount,
  microsoftSyncing,
  onQuickSyncMicrosoft,
  onUpdateSchedules,
  onSignOut,
  authProviderLabel,
  mobileOpen,
  onCloseMobile,
}) => {
  const [editingSchedules, setEditingSchedules] = useState(false);
  const [startTime, setStartTime] = useState(profile.matrixStartTime || '06:50');
  const [recapTime, setRecapTime] = useState(profile.dayRecapTime || '20:00');
  const [savingTime, setSavingTime] = useState(false);

  const handleSaveSchedules = async () => {
    setSavingTime(true);
    try {
      await onUpdateSchedules(startTime, recapTime);
      setEditingSchedules(false);
    } finally {
      setSavingTime(false);
    }
  };

  const navBtnClass = (isActive: boolean) =>
    `w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
      isActive
        ? 'bg-[#E11D38]/15 text-white border border-[#E11D38]/40'
        : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
    }`;

  const totalCredits = profile.dailyCredits + profile.weeklyCredits;

  const sidebarContent = (
    <aside className="w-[260px] shrink-0 h-full bg-[#050507] border-r border-zinc-900 flex flex-col justify-between select-none">
      {/* Top Brand + Nav */}
      <div className="p-4 space-y-6 overflow-y-auto">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-1 pt-1">
          <button
            type="button"
            onClick={() => {
              onSelectSection('matriz');
              onCloseMobile();
            }}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <img
              src="/favicon.svg"
              alt="Mi día efectivo"
              className="w-8 h-8 rounded-lg shadow-sm shrink-0"
            />
            <span className="font-bold text-[17px] tracking-tight text-white whitespace-nowrap">
              Mi día efectivo
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-zinc-400 hover:text-white rounded-lg cursor-pointer"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5" aria-label="Navegación principal">
          <button
            type="button"
            onClick={() => {
              onSelectSection('matriz');
              onCloseMobile();
            }}
            className={navBtnClass(activeSection === 'matriz')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <LayoutGrid
                className={`w-4 h-4 shrink-0 ${activeSection === 'matriz' ? 'text-[#E11D38]' : 'text-zinc-500'}`}
              />
              <span className="truncate">Matriz</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-300 bg-zinc-900/90 px-2 py-0.5 rounded-full">
              {matrixCount}
            </span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onSelectSection('todo');
                onCloseMobile();
              }}
              className={navBtnClass(activeSection === 'todo')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <ListTodo
                  className={`w-4 h-4 shrink-0 ${activeSection === 'todo' ? 'text-[#E11D38]' : 'text-zinc-500'}`}
                />
                <span className="truncate">To Do</span>
              </span>
              <span className="text-xs font-mono tabular-nums text-zinc-300 bg-zinc-900/90 px-2 py-0.5 rounded-full">
                {todoCount}
              </span>
            </button>
            <button
              type="button"
              onClick={onQuickSyncMicrosoft}
              disabled={microsoftSyncing}
              title="Sincronizar con Microsoft To Do"
              aria-label="Sincronizar con Microsoft To Do"
              className="p-2.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.05] border border-transparent hover:border-zinc-800 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${microsoftSyncing ? 'animate-spin text-[#E11D38]' : ''}`} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectSection('habitos');
              onCloseMobile();
            }}
            className={navBtnClass(activeSection === 'habitos')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Compass
                className={`w-4 h-4 shrink-0 ${activeSection === 'habitos' ? 'text-[#E11D38]' : 'text-zinc-500'}`}
              />
              <span className="truncate">Mis hábitos</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-300 bg-zinc-900/90 px-2 py-0.5 rounded-full">
              {habitsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('comunidad');
              onCloseMobile();
            }}
            className={navBtnClass(activeSection === 'comunidad')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Users
                className={`w-4 h-4 shrink-0 ${activeSection === 'comunidad' ? 'text-[#E11D38]' : 'text-zinc-500'}`}
              />
              <span className="truncate">Comunidad</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('telegram');
              onCloseMobile();
            }}
            className={navBtnClass(activeSection === 'telegram')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Send
                className={`w-4 h-4 shrink-0 ${activeSection === 'telegram' ? 'text-[#E11D38]' : 'text-zinc-500'}`}
              />
              <span className="truncate">Telegram y Plan</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              {totalCredits} cr
            </span>
          </button>

          {/* Admin section: strictly hidden unless authenticated as admin */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onSelectSection('admin');
                onCloseMobile();
              }}
              className={navBtnClass(activeSection === 'admin')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 ${
                    pendingReceiptsCount > 0 || activeSection === 'admin'
                      ? 'text-[#E11D38]'
                      : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">Administrador</span>
              </span>
              {pendingReceiptsCount > 0 && (
                <span className="text-xs font-mono font-semibold tabular-nums text-white bg-[#E11D38] px-2 py-0.5 rounded-full">
                  {pendingReceiptsCount}
                </span>
              )}
            </button>
          )}
        </nav>
      </div>

      {/* Bottom Configurable Schedules & Account */}
      <div className="p-4 border-t border-zinc-900 space-y-4">
        {/* Daily Schedule Configuration */}
        <div className="space-y-2">
          {!editingSchedules ? (
            <button
              type="button"
              onClick={() => {
                setStartTime(profile.matrixStartTime || '06:50');
                setRecapTime(profile.dayRecapTime || '20:00');
                setEditingSchedules(true);
              }}
              className="w-full text-left p-2.5 rounded-xl hover:bg-white/[0.04] transition-colors space-y-1.5 cursor-pointer group"
              title="Haz clic para ajustar tus horarios"
            >
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Horarios diarios
                </span>
                <span className="text-zinc-400 group-hover:text-white transition-colors">Editar</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Empieza con tu matriz:{' '}
                <span className="text-zinc-100 font-semibold tabular-nums">
                  {formatClock12h(profile.matrixStartTime || '06:50')}
                </span>
              </p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Recuento del día:{' '}
                <span className="text-zinc-100 font-semibold tabular-nums">
                  {formatClock12h(profile.dayRecapTime || '20:00')}
                </span>
              </p>
            </button>
          ) : (
            <div className="p-3 rounded-xl bg-[#111115] border border-zinc-800 space-y-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] text-zinc-400">Inicio de la matriz</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-zinc-400">Recuento del día</label>
                <input
                  type="time"
                  value={recapTime}
                  onChange={(e) => setRecapTime(e.target.value)}
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveSchedules}
                  disabled={savingTime}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSchedules(false)}
                  className="py-1.5 px-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Plan & Credits Summary */}
        <button
          type="button"
          onClick={() => {
            onSelectSection('telegram');
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#111115] border border-zinc-800/80 hover:border-zinc-700 transition-colors cursor-pointer text-left"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              {profile.plan === 'premium' && <Crown className="w-3.5 h-3.5 text-[#E11D38]" />}
              <span>{profile.plan === 'premium' ? 'Plan Premium' : 'Plan Gratuito'}</span>
            </div>
            <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
              {profile.dailyCredits} hoy
              {profile.plan === 'premium' ? ` · ${profile.weeklyCredits} sem.` : ' / 10 diarios'}
            </div>
          </div>
          {profile.plan === 'free' && (
            <span className="text-[11px] font-semibold text-[#E11D38] whitespace-nowrap">
              Mejorar
            </span>
          )}
        </button>

        {/* User Profile Row */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-zinc-800 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-200 flex items-center justify-center text-xs font-bold shrink-0">
                {profile.displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-zinc-200 truncate">{profile.displayName}</p>
              <p className="text-[11px] text-zinc-500 truncate">{profile.email}</p>
              {authProviderLabel && (
                <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                  Perfil: <span className="text-zinc-200 font-medium">{authProviderLabel}</span>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded-lg hover:bg-white/[0.05] transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-screen sticky top-0">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
