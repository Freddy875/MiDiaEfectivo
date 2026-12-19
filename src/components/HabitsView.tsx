import React, { useMemo, useState } from 'react';
import {
  Plus,
  Check,
  Pause,
  Play,
  Pencil,
  Trash2,
  MessageSquare,
  Volume2,
  BookOpen,
  History,
  Sparkles,
  Lock,
  X,
} from 'lucide-react';
import type {
  Habit,
  HabitDimension,
  HabitLog,
  HabitPeriodicity,
  UserProfile,
} from '../types';
import { LIMITS } from '../types';
import {
  formatSpanishDateLabel,
  getLocalIsoDate,
  isHabitScheduledForDate,
  periodicityLabel,
} from '../lib/dateUtils';

interface HabitsViewProps {
  profile: UserProfile;
  habits: Habit[];
  habitLogs: HabitLog[];
  hasCredits: boolean;
  onCreateHabit: (input: {
    name: string;
    description: string;
    dimension: HabitDimension;
    activity: string;
    periodicity: HabitPeriodicity;
    customDays: number[];
    dailyTarget: number;
  }) => Promise<void>;
  onUpdateHabit: (
    habitId: string,
    updates: {
      name: string;
      description: string;
      dimension: HabitDimension;
      activity: string;
      periodicity: HabitPeriodicity;
      customDays: number[];
      dailyTarget: number;
    },
  ) => Promise<void>;
  onTogglePauseHabit: (habit: Habit) => Promise<void>;
  onDeleteHabit: (habitId: string) => Promise<void>;
  onQuickLogHabit: (habit: Habit, note: string, extra?: Partial<HabitLog>) => Promise<void>;
  onUpdateMission: (updates: {
    missionLegacy: string;
    missionValues: string;
    missionObjective: string;
    missionFullText: string;
  }) => Promise<void>;
  onGuideHabitInChat: (habit: Habit) => void;
  onSpeakText: (text: string) => Promise<void>;
  onGoToPremium: () => void;
}

const DIMENSIONS: Array<'Todos' | HabitDimension> = [
  'Todos',
  'Físico',
  'Mental',
  'Espiritual',
  'Social',
];

const WEEKDAYS = [
  { id: 1, label: 'L' },
  { id: 2, label: 'M' },
  { id: 3, label: 'X' },
  { id: 4, label: 'J' },
  { id: 5, label: 'V' },
  { id: 6, label: 'S' },
  { id: 0, label: 'D' },
];

export const HabitsView: React.FC<HabitsViewProps> = ({
  profile,
  habits,
  habitLogs,
  hasCredits,
  onCreateHabit,
  onUpdateHabit,
  onTogglePauseHabit,
  onDeleteHabit,
  onQuickLogHabit,
  onUpdateMission,
  onGuideHabitInChat,
  onSpeakText,
  onGoToPremium,
}) => {
  const [subTab, setSubTab] = useState<'hoy' | 'paradigmas' | 'mision' | 'historial'>('hoy');
  const [dimFilter, setDimFilter] = useState<'Todos' | HabitDimension>('Todos');
  const [showPaused, setShowPaused] = useState(false);
  const [paradigmGroupBy, setParadigmGroupBy] = useState<'topic' | 'date'>('topic');
  const [historyHabitFilter, setHistoryHabitFilter] = useState<string>('all');

  // Quick note logging state
  const [loggingHabit, setLoggingHabit] = useState<Habit | null>(null);
  const [logNote, setLogNote] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  // Create / Edit Habit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [hName, setHName] = useState('');
  const [hDesc, setHDesc] = useState('');
  const [hDim, setHDim] = useState<HabitDimension>('Físico');
  const [hAct, setHAct] = useState('');
  const [hPeriodicity, setHPeriodicity] = useState<HabitPeriodicity>('daily');
  const [hCustomDays, setHCustomDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [hDailyTarget, setHDailyTarget] = useState(1);
  const [savingHabit, setSavingHabit] = useState(false);

  // Mission Editor state
  const [legacy, setLegacy] = useState(profile.missionLegacy || '');
  const [values, setValues] = useState(profile.missionValues || '');
  const [objective, setObjective] = useState(profile.missionObjective || '');
  const [fullText, setFullText] = useState(profile.missionFullText || '');
  const [savingMission, setSavingMission] = useState(false);
  const [speakingMission, setSpeakingMission] = useState(false);

  const today = getLocalIsoDate();

  const todayCountsByHabit = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of habitLogs) {
      if (log.date === today) {
        map.set(log.habitId, (map.get(log.habitId) || 0) + (log.count || 1));
      }
    }
    return map;
  }, [habitLogs, today]);

  const sortedHabits = useMemo(() => {
    return [...habits]
      .sort((a, b) => a.order - b.order)
      .filter((h) => (showPaused ? true : !h.paused))
      .filter((h) => (dimFilter === 'Todos' ? true : h.dimension === dimFilter));
  }, [habits, showPaused, dimFilter]);

  const activeHabits = habits.filter((h) => !h.paused);
  const completedTodayCount = activeHabits.filter(
    (h) => (todayCountsByHabit.get(h.id) || 0) >= h.dailyTarget,
  ).length;

  const openCreateModal = () => {
    if (!hasCredits) {
      onGoToPremium();
      return;
    }
    setEditingHabit(null);
    setHName('');
    setHDesc('');
    setHDim('Físico');
    setHAct('');
    setHPeriodicity('daily');
    setHCustomDays([1, 2, 3, 4, 5]);
    setHDailyTarget(1);
    setModalOpen(true);
  };

  const openEditModal = (habit: Habit) => {
    setEditingHabit(habit);
    setHName(habit.name);
    setHDesc(habit.description);
    setHDim(habit.dimension);
    setHAct(habit.activity);
    setHPeriodicity(habit.periodicity);
    setHCustomDays(habit.customDays || []);
    setHDailyTarget(habit.dailyTarget || 1);
    setModalOpen(true);
  };

  const handleSaveHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hName.trim() || savingHabit) return;
    setSavingHabit(true);
    try {
      const payload = {
        name: hName.trim().slice(0, LIMITS.HABIT_NAME_MAX),
        description: hDesc.trim().slice(0, LIMITS.HABIT_DESC_MAX),
        dimension: hDim,
        activity: (hAct.trim() || hName.trim()).slice(0, LIMITS.HABIT_ACTIVITY_MAX),
        periodicity: hPeriodicity,
        customDays: hPeriodicity === 'custom' ? hCustomDays : [],
        dailyTarget: Math.max(1, Math.min(30, Number(hDailyTarget) || 1)),
      };
      if (editingHabit) {
        await onUpdateHabit(editingHabit.id, payload);
      } else {
        await onCreateHabit(payload);
      }
      setModalOpen(false);
    } finally {
      setSavingHabit(false);
    }
  };

  const handleConfirmQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggingHabit || savingLog) return;
    setSavingLog(true);
    try {
      await onQuickLogHabit(loggingHabit, logNote.trim().slice(0, LIMITS.LOG_NOTE_MAX));
      setLoggingHabit(null);
      setLogNote('');
    } finally {
      setSavingLog(false);
    }
  };

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMission(true);
    try {
      await onUpdateMission({
        missionLegacy: legacy.trim(),
        missionValues: values.trim(),
        missionObjective: objective.trim(),
        missionFullText: fullText.trim(),
      });
    } finally {
      setSavingMission(false);
    }
  };

  const handleListenMission = async () => {
    const content =
      fullText.trim() ||
      [legacy && `Mi legado: ${legacy}`, values && `Mis valores: ${values}`, objective && `Mi objetivo: ${objective}`]
        .filter(Boolean)
        .join('. ');
    if (!content) return;
    setSpeakingMission(true);
    try {
      await onSpeakText(content);
    } finally {
      setSpeakingMission(false);
    }
  };

  const paradigmLogs = useMemo(
    () => habitLogs.filter((l) => l.module === 'paradigms' || l.habitId === 'habit-paradigms'),
    [habitLogs],
  );

  const paradigmsByTopic = useMemo(() => {
    const groups = new Map<string, HabitLog[]>();
    for (const log of paradigmLogs) {
      const key = log.topic || 'General';
      const arr = groups.get(key) || [];
      arr.push(log);
      groups.set(key, arr);
    }
    return Array.from(groups.entries());
  }, [paradigmLogs]);

  const filteredHistory = useMemo(() => {
    return habitLogs.filter((l) => (historyHabitFilter === 'all' ? true : l.habitId === historyHabitFilter));
  }, [habitLogs, historyHabitFilter]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Mis hábitos</h1>
          <p className="text-sm text-zinc-400 mt-1">
            {formatSpanishDateLabel(today)} ·{' '}
            <span className="text-zinc-200 font-semibold tabular-nums">
              {completedTodayCount} de {activeHabits.length}
            </span>{' '}
            hábitos cumplidos hoy
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto ${
            hasCredits
              ? 'bg-[#E11D38] hover:bg-[#F42442] text-white'
              : 'bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white'
          }`}
        >
          {hasCredits ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4 text-[#E11D38]" />}
          {hasCredits ? 'Nuevo hábito' : 'Desbloquear nuevos hábitos'}
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 pb-3">
        <div className="flex items-center gap-1 p-1 bg-[#111115] border border-zinc-800/80 rounded-xl">
          {[
            { id: 'hoy', label: 'Hoy' },
            { id: 'paradigmas', label: 'Paradigmas' },
            { id: 'mision', label: 'Mi misión' },
            { id: 'historial', label: 'Historial' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-[#E11D38] text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {subTab === 'hoy' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#111115] border border-zinc-800/80 rounded-xl overflow-x-auto">
              {DIMENSIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDimFilter(d)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    dimFilter === d ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowPaused((v) => !v)}
              className="text-xs text-zinc-400 hover:text-white px-2.5 py-1.5 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {showPaused ? 'Ocultar pausados' : 'Ver pausados'}
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: HOY */}
      {subTab === 'hoy' && (
        <div className="space-y-3">
          {sortedHabits.length === 0 ? (
            <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-400">No hay hábitos en esta dimensión todavía.</p>
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 rounded-xl bg-[#E11D38] text-white text-xs font-semibold cursor-pointer"
              >
                Crear un hábito
              </button>
            </div>
          ) : (
            sortedHabits.map((habit) => {
              const countToday = todayCountsByHabit.get(habit.id) || 0;
              const isDone = countToday >= habit.dailyTarget;
              const isComplex = habit.module !== 'simple';
              const scheduledToday = isHabitScheduledForDate(
                habit.periodicity,
                habit.customDays || [],
                today,
              );

              return (
                <div
                  key={habit.id}
                  className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    habit.paused
                      ? 'bg-[#0C0C0F] border-zinc-900 opacity-60'
                      : isDone
                        ? 'bg-[#121614] border-emerald-500/30'
                        : 'bg-[#111115] border-zinc-800/90 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Quick Check-in Button (always works even with 0 credits!) */}
                    <button
                      type="button"
                      disabled={habit.paused}
                      onClick={() => {
                        if (habit.dailyTarget > 1) {
                          void onQuickLogHabit(habit, `Registro ${countToday + 1}/${habit.dailyTarget}`);
                        } else {
                          setLoggingHabit(habit);
                          setLogNote('');
                        }
                      }}
                      title={
                        habit.dailyTarget > 1
                          ? `Sumar avance (${countToday}/${habit.dailyTarget})`
                          : 'Registrar avance de hoy'
                      }
                      className={`mt-0.5 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        isDone
                          ? 'bg-emerald-500 border-emerald-500 text-black'
                          : 'border-zinc-700 hover:border-[#E11D38] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-4 h-4 stroke-[3]" />
                      ) : (
                        <span className="text-[11px] font-mono tabular-nums">{habit.order}</span>
                      )}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={`text-base font-bold ${isDone ? 'text-emerald-200' : 'text-white'}`}>
                          {habit.name}
                        </h3>
                        {habit.paused && <span className="text-xs text-zinc-500">· Pausado</span>}
                        {!scheduledToday && !habit.paused && (
                          <span className="text-xs text-zinc-500">· Descanso hoy</span>
                        )}
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed">{habit.description}</p>

                      {/* Clean unboxed metadata (Zero-Pill discipline) */}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 pt-0.5">
                        <span className="text-zinc-300 font-medium">{habit.dimension}</span>
                        <span aria-hidden="true">·</span>
                        <span>{habit.activity}</span>
                        <span aria-hidden="true">·</span>
                        <span>{periodicityLabel(habit.periodicity, habit.customDays || [])}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-zinc-300">
                          {countToday}/{habit.dailyTarget} hoy
                        </span>
                        {isComplex && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#E11D38]">Guía paso a paso</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-2">
                    {isComplex ? (
                      <button
                        type="button"
                        disabled={habit.paused}
                        onClick={() => onGuideHabitInChat(habit)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E11D38]/15 hover:bg-[#E11D38]/25 border border-[#E11D38]/40 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#E11D38]" />
                        Guiar en chat
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={habit.paused}
                        onClick={() => {
                          setLoggingHabit(habit);
                          setLogNote('');
                        }}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#18181F] hover:bg-[#22222C] border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5 text-[#E11D38]" />
                        {habit.dailyTarget > 1 ? `+1 (${countToday}/${habit.dailyTarget})` : 'Registrar'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditModal(habit)}
                      title="Editar hábito"
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTogglePauseHabit(habit)}
                      title={habit.paused ? 'Reactivar hábito' : 'Pausar hábito'}
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      {habit.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteHabit(habit.id)}
                      title="Eliminar hábito"
                      className="p-2 rounded-xl text-zinc-400 hover:text-[#E11D38] hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: DIARIO DE PARADIGMAS */}
      {subTab === 'paradigmas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#E11D38]" />
                Diario de paradigmas
              </h2>
              <p className="text-xs text-zinc-400">
                Cada reflexión se agrega a tu historial sin sobrescribir las anteriores.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#111115] border border-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => setParadigmGroupBy('topic')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  paradigmGroupBy === 'topic' ? 'bg-zinc-800 text-white' : 'text-zinc-500'
                }`}
              >
                Por tema
              </button>
              <button
                type="button"
                onClick={() => setParadigmGroupBy('date')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  paradigmGroupBy === 'date' ? 'bg-zinc-800 text-white' : 'text-zinc-500'
                }`}
              >
                Por fecha
              </button>
            </div>
          </div>

          {paradigmLogs.length === 0 ? (
            <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-400">
                Aún no has registrado paradigmas. Platica con el asistente sobre alguna creencia que haya cambiado.
              </p>
              <button
                type="button"
                onClick={() => {
                  const pHabit = habits.find((h) => h.id === 'habit-paradigms');
                  if (pHabit) onGuideHabitInChat(pHabit);
                }}
                className="px-4 py-2 rounded-xl bg-[#E11D38] text-white text-xs font-semibold cursor-pointer"
              >
                Revisar un paradigma con el asistente
              </button>
            </div>
          ) : paradigmGroupBy === 'topic' ? (
            <div className="space-y-4">
              {paradigmsByTopic.map(([topic, entries]) => (
                <div key={topic} className="rounded-2xl bg-[#111115] border border-zinc-800 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">{topic}</h3>
                    <span className="text-xs font-mono text-zinc-500 tabular-nums">
                      {entries.length} registro{entries.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="divide-y divide-zinc-800/80">
                    {entries.map((entry) => (
                      <div key={entry.id} className="py-3 first:pt-0 last:pb-0 space-y-1 text-sm">
                        <div className="text-xs text-zinc-500">
                          {entry.date} · {entry.paradigmKind || 'cambio'}
                        </div>
                        {entry.beforeBelief && (
                          <p className="text-zinc-400">
                            <strong className="text-zinc-200">Antes:</strong> {entry.beforeBelief}
                          </p>
                        )}
                        {entry.nowBelief && (
                          <p className="text-zinc-200">
                            <strong className="text-white">Ahora:</strong> {entry.nowBelief}
                          </p>
                        )}
                        {entry.note && <p className="text-xs text-zinc-400">{entry.note}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {paradigmLogs.map((entry) => (
                <div key={entry.id} className="rounded-2xl bg-[#111115] border border-zinc-800 p-4 space-y-1.5">
                  <div className="text-xs text-zinc-500">
                    {entry.date} · {entry.topic || 'Paradigma'} · {entry.paradigmKind || 'cambio'}
                  </div>
                  {entry.beforeBelief && (
                    <p className="text-sm text-zinc-400">Antes: {entry.beforeBelief}</p>
                  )}
                  {entry.nowBelief && <p className="text-sm text-white">Ahora: {entry.nowBelief}</p>}
                  {entry.note && <p className="text-xs text-zinc-400">{entry.note}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MI DECLARACIÓN DE MISIÓN */}
      {subTab === 'mision' && (
        <form onSubmit={handleSaveMission} className="rounded-2xl bg-[#111115] border border-zinc-800 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#E11D38]" />
                Mi declaración de misión
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Constrúyela poco a poco y repásala o escúchala a diario.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleListenMission()}
              disabled={speakingMission || (!fullText.trim() && !legacy.trim() && !values.trim() && !objective.trim())}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#18181F] hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-100 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Volume2 className={`w-4 h-4 text-[#E11D38] ${speakingMission ? 'animate-pulse' : ''}`} />
              {speakingMission ? 'Reproduciendo...' : 'Escuchar mi misión'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-300">1. Mi legado</label>
              <textarea
                rows={4}
                value={legacy}
                onChange={(e) => setLegacy(e.target.value)}
                placeholder="¿Cómo te gustaría que te recuerden las personas importantes para ti?"
                className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E11D38]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-300">2. Mis valores</label>
              <textarea
                rows={4}
                value={values}
                onChange={(e) => setValues(e.target.value)}
                placeholder="Principios que guían tus decisiones diarias..."
                className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E11D38]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-300">3. Mi objetivo</label>
              <textarea
                rows={4}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Propósito concreto hacia el que orientas tu energía..."
                className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E11D38]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-300">Declaración redactada</label>
            <textarea
              rows={4}
              value={fullText}
              onChange={(e) => setFullText(e.target.value)}
              placeholder="Redacción integrada de tu misión personal..."
              className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E11D38]"
            />
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={savingMission}
              className="px-5 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {savingMission ? 'Guardando...' : 'Guardar misión'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: HISTORIAL */}
      {subTab === 'historial' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#E11D38]" />
              Historial de registros
            </h2>
            <select
              value={historyHabitFilter}
              onChange={(e) => setHistoryHabitFilter(e.target.value)}
              className="bg-[#111115] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-[#E11D38]"
            >
              <option value="all">Todos los hábitos</option>
              {habits.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-8 text-center text-sm text-zinc-500">
              Aún no hay registros guardados en tu historial.
            </div>
          ) : (
            <div className="rounded-2xl bg-[#111115] border border-zinc-800 divide-y divide-zinc-800/80">
              {filteredHistory.map((log) => (
                <div key={log.id} className="p-4 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{log.habitName}</span>
                    <span className="text-xs font-mono text-zinc-500 tabular-nums">{log.date}</span>
                  </div>
                  <div className="text-xs text-zinc-500">
                    {log.dimension} · {log.activity} · +{log.count} · vía {log.source}
                  </div>
                  {log.note && <p className="text-sm text-zinc-300 pt-1">{log.note}</p>}
                  {log.situation && (
                    <p className="text-xs text-zinc-400">
                      Situación: {log.situation} ({log.circleType}) → {log.circleAction}
                    </p>
                  )}
                  {log.depositPerson && (
                    <p className="text-xs text-zinc-400">
                      Depósito ({log.depositType}) con {log.depositPerson}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Simple Habit Check-In Modal */}
      {loggingHabit && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmQuickLog}
            className="max-w-md w-full bg-[#111115] border border-zinc-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">{loggingHabit.name}</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {loggingHabit.dimension} · {loggingHabit.activity}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoggingHabit(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {loggingHabit.guideQuestion && (
              <p className="text-xs text-zinc-300 bg-[#0A0A0D] border border-zinc-800 rounded-xl p-3">
                {loggingHabit.guideQuestion}
              </p>
            )}
            <textarea
              rows={3}
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              maxLength={LIMITS.LOG_NOTE_MAX}
              placeholder={loggingHabit.guideExample || 'Anota brevemente qué hiciste hoy (opcional)...'}
              className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E11D38]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLoggingHabit(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 text-zinc-300 text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingLog}
                className="px-4 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingLog ? 'Guardando...' : 'Guardar avance'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Habit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveHabit}
            className="max-w-lg w-full bg-[#111115] border border-zinc-800 rounded-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {editingHabit ? 'Editar hábito' : 'Crear nuevo hábito'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Nombre del hábito</label>
                <input
                  type="text"
                  required
                  value={hName}
                  onChange={(e) => setHName(e.target.value)}
                  maxLength={LIMITS.HABIT_NAME_MAX}
                  placeholder="Ej. Tomar agua, Meditar 10 min..."
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Descripción breve</label>
                <input
                  type="text"
                  value={hDesc}
                  onChange={(e) => setHDesc(e.target.value)}
                  maxLength={LIMITS.HABIT_DESC_MAX}
                  placeholder="¿Por qué es importante para ti?"
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Dimensión</label>
                  <select
                    value={hDim}
                    onChange={(e) => setHDim(e.target.value as HabitDimension)}
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  >
                    <option value="Físico">Físico</option>
                    <option value="Mental">Mental</option>
                    <option value="Espiritual">Espiritual</option>
                    <option value="Social">Social</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Actividad concreta</label>
                  <input
                    type="text"
                    value={hAct}
                    onChange={(e) => setHAct(e.target.value)}
                    maxLength={LIMITS.HABIT_ACTIVITY_MAX}
                    placeholder="Ej. Tomar agua, Meditación"
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Periodicidad</label>
                  <select
                    value={hPeriodicity}
                    onChange={(e) => setHPeriodicity(e.target.value as HabitPeriodicity)}
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  >
                    <option value="daily">Todos los días</option>
                    <option value="weekdays">Lunes a viernes</option>
                    <option value="weekends">Fines de semana</option>
                    <option value="weekly">Semanal</option>
                    <option value="custom">Días específicos</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Frecuencia diaria (veces al día)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={hDailyTarget}
                    onChange={(e) => setHDailyTarget(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-[#E11D38]"
                  />
                </div>
              </div>

              {hPeriodicity === 'custom' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Selecciona los días</label>
                  <div className="flex items-center gap-1.5">
                    {WEEKDAYS.map((day) => {
                      const active = hCustomDays.includes(day.id);
                      return (
                        <button
                          key={day.id}
                          type="button"
                          onClick={() =>
                            setHCustomDays((prev) =>
                              prev.includes(day.id)
                                ? prev.filter((d) => d !== day.id)
                                : [...prev, day.id],
                            )
                          }
                          className={`w-9 h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E11D38] text-white'
                              : 'bg-[#09090C] border border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-900 text-zinc-300 text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingHabit || !hName.trim()}
                className="px-5 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingHabit ? 'Guardando...' : editingHabit ? 'Guardar cambios' : 'Crear hábito'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
