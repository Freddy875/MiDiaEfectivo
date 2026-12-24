import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  Camera,
  Check,
  Trash2,
  Pencil,
  GripVertical,
  Sparkles,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import type { MatrixTask, TaskFrequency, TaskQuadrant, UserProfile } from '../types';
import {
  formatClock12h,
  formatSpanishDateLabel,
  getLocalIsoDate,
  shiftIsoDate,
} from '../lib/dateUtils';
import { LIMITS } from '../types';

interface MatrixViewProps {
  selectedDate: string;
  onChangeDate: (isoDate: string) => void;
  tasks: MatrixTask[];
  profile: UserProfile;
  onAddManualTask: (title: string, quadrant: TaskQuadrant) => Promise<void>;
  onToggleTask: (task: MatrixTask) => Promise<void>;
  onUpdateTask: (taskId: string, updates: { title: string; notes: string; quadrant: TaskQuadrant; frequency: TaskFrequency }) => Promise<void>;
  onMoveTaskQuadrant: (taskId: string, targetQuadrant: TaskQuadrant) => Promise<void>;
  onSetTaskFrequency: (taskId: string, frequency: TaskFrequency) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onOpenDictationChat: () => void;
  onUploadImageToChat: (file: File) => void;
  onTriggerDayRecap: () => void;
}

const QUADRANT_META: Record<
  TaskQuadrant,
  { number: string; title: string; subtitle: string; selectLabel: string }
> = {
  1: {
    number: '1',
    title: 'Urgente e importante',
    subtitle: 'Hazlo primero',
    selectLabel: '1. Urgente e importante',
  },
  2: {
    number: '2',
    title: 'Importante, no urgente',
    subtitle: 'Planifícalo',
    selectLabel: '2. Importante, no urgente',
  },
  3: {
    number: '3',
    title: 'Urgente, no importante',
    subtitle: 'Hazlo rápido, delega o acota el día',
    selectLabel: '3. Urgente, no importante',
  },
  4: {
    number: '4',
    title: 'Ni urgente ni importante',
    subtitle: 'Evalúa si realmente hace falta',
    selectLabel: '4. Ni urgente ni importante',
  },
};

export const MatrixView: React.FC<MatrixViewProps> = ({
  selectedDate,
  onChangeDate,
  tasks,
  profile,
  onAddManualTask,
  onToggleTask,
  onUpdateTask,
  onMoveTaskQuadrant,
  onSetTaskFrequency,
  onDeleteTask,
  onOpenDictationChat,
  onUploadImageToChat,
  onTriggerDayRecap,
}) => {
  const [manualTitle, setManualTitle] = useState('');
  const [manualQuadrant, setManualQuadrant] = useState<TaskQuadrant>(2);
  const [adding, setAdding] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverQuadrant, setDragOverQuadrant] = useState<TaskQuadrant | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editQuadrant, setEditQuadrant] = useState<TaskQuadrant>(1);
  const [editFrequency, setEditFrequency] = useState<TaskFrequency>('once');
  const [showRecapModal, setShowRecapModal] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const today = getLocalIsoDate();
  const completedCount = tasks.filter((t) => t.completed).length;
  const totalCount = tasks.length;
  const progressPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  // Check current hour against configured start/recap schedules
  const now = new Date();
  const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const isRecapWindow = selectedDate === today && currentHHMM >= (profile.dayRecapTime || '20:00');
  const isMorningWindow =
    selectedDate === today &&
    totalCount === 0 &&
    currentHHMM >= (profile.matrixStartTime || '06:50') &&
    !isRecapWindow;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualTitle.trim().slice(0, LIMITS.TASK_TITLE_MAX);
    if (!cleaned || adding) return;
    setAdding(true);
    try {
      await onAddManualTask(cleaned, manualQuadrant);
      setManualTitle('');
    } finally {
      setAdding(false);
    }
  };

  const beginEdit = (task: MatrixTask) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes || '');
    setEditQuadrant(task.quadrant);
    setEditFrequency(task.frequency);
  };

  const saveEdit = async () => {
    if (!editingTaskId || !editTitle.trim()) return;
    await onUpdateTask(editingTaskId, {
      title: editTitle.trim().slice(0, LIMITS.TASK_TITLE_MAX),
      notes: editNotes.trim().slice(0, LIMITS.TASK_NOTES_MAX),
      quadrant: editQuadrant,
      frequency: editFrequency,
    });
    setEditingTaskId(null);
  };

  const handleDropOnQuadrant = async (targetQ: TaskQuadrant) => {
    setDragOverQuadrant(null);
    if (!draggedTaskId) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    if (task && task.quadrant !== targetQ) {
      await onMoveTaskQuadrant(task.id, targetQ);
    }
  };

  const renderQuadrantCard = (q: TaskQuadrant) => {
    const meta = QUADRANT_META[q];
    const qTasks = tasks.filter((t) => t.quadrant === q);
    const isQ1 = q === 1;
    const isDragOver = dragOverQuadrant === q;

    const cardSurface = isQ1
      ? 'bg-gradient-to-br from-[#E51E37] via-[#D81932] to-[#B71227] border-[#FF4A62]/40 text-white'
      : q === 2
        ? 'bg-[#111115] border-[#E11D38]/40 text-zinc-100'
        : 'bg-[#111115] border-zinc-800/90 text-zinc-100';

    return (
      <div
        key={q}
        onDragOver={(e) => {
          e.preventDefault();
          if (dragOverQuadrant !== q) setDragOverQuadrant(q);
        }}
        onDragLeave={() => {
          if (dragOverQuadrant === q) setDragOverQuadrant(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          void handleDropOnQuadrant(q);
        }}
        className={`rounded-2xl border p-5 flex flex-col min-h-[250px] transition-all ${cardSurface} ${
          isDragOver ? 'ring-2 ring-white/70 scale-[1.005]' : ''
        }`}
      >
        {/* Quadrant Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-start gap-3">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm font-bold tabular-nums shrink-0 ${
                isQ1
                  ? 'bg-black/35 text-white'
                  : q === 2
                    ? 'bg-[#E11D38] text-white'
                    : 'bg-zinc-800 text-zinc-200'
              }`}
            >
              {meta.number}
            </span>
            <div>
              <h3 className="text-base font-bold leading-snug text-white">{meta.title}</h3>
              <p className={`text-xs mt-0.5 ${isQ1 ? 'text-white/80' : 'text-zinc-400'}`}>
                {meta.subtitle}
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-mono tabular-nums ${
              isQ1 ? 'text-white/80' : 'text-zinc-500'
            }`}
          >
            {qTasks.length}
          </span>
        </div>

        {/* Task List */}
        {qTasks.length === 0 ? (
          <div
            className={`flex-1 flex items-center text-xs leading-relaxed ${
              isQ1 ? 'text-white/75' : 'text-zinc-500'
            }`}
          >
            Arrastra aquí o pide al asistente que acomode una actividad en este cuadrante.
          </div>
        ) : (
          <ul className="space-y-2 flex-1">
            {qTasks.map((task) => {
              const isEditing = editingTaskId === task.id;
              return (
                <li
                  key={task.id}
                  draggable={!isEditing}
                  onDragStart={() => setDraggedTaskId(task.id)}
                  onDragEnd={() => {
                    setDraggedTaskId(null);
                    setDragOverQuadrant(null);
                  }}
                  className={`rounded-xl px-3 py-2.5 transition-colors group ${
                    isQ1
                      ? 'bg-black/22 hover:bg-black/30 border border-white/15'
                      : 'bg-[#18181E] hover:bg-[#1E1E26] border border-zinc-800/80'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={LIMITS.TASK_TITLE_MAX}
                        className="w-full bg-black/50 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                      />
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Nota opcional..."
                        maxLength={LIMITS.TASK_NOTES_MAX}
                        className="w-full bg-black/40 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-[#E11D38]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={editQuadrant}
                          onChange={(e) => setEditQuadrant(Number(e.target.value) as TaskQuadrant)}
                          className="bg-black/50 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white"
                        >
                          {([1, 2, 3, 4] as TaskQuadrant[]).map((num) => (
                            <option key={num} value={num}>
                              {QUADRANT_META[num].selectLabel}
                            </option>
                          ))}
                        </select>
                        <select
                          value={editFrequency}
                          onChange={(e) => setEditFrequency(e.target.value as TaskFrequency)}
                          className="bg-black/50 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white"
                        >
                          <option value="once">Una sola vez</option>
                          <option value="frequent">Frecuente</option>
                          <option value="pending">Sin definir</option>
                        </select>
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void saveEdit()}
                            className="px-2.5 py-1 bg-[#E11D38] text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="px-2 py-1 bg-zinc-800 text-zinc-300 text-xs rounded-lg cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 cursor-grab opacity-50 group-hover:opacity-100 ${
                            isQ1 ? 'text-white' : 'text-zinc-500'
                          }`}
                          title="Arrastrar a otro cuadrante"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        <button
                          type="button"
                          onClick={() => void onToggleTask(task)}
                          aria-label={task.completed ? 'Marcar como pendiente' : 'Marcar como completada'}
                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            task.completed
                              ? isQ1
                                ? 'bg-white border-white text-[#C8162E]'
                                : 'bg-[#E11D38] border-[#E11D38] text-white'
                              : isQ1
                                ? 'border-white/70 hover:border-white'
                                : 'border-zinc-600 hover:border-zinc-300'
                          }`}
                        >
                          {task.completed && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-sm leading-snug break-words ${
                              task.completed
                                ? isQ1
                                  ? 'line-through text-white/60'
                                  : 'line-through text-zinc-500'
                                : 'text-white font-medium'
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.notes && (
                            <p className={`text-xs mt-0.5 ${isQ1 ? 'text-white/75' : 'text-zinc-400'}`}>
                              {task.notes}
                            </p>
                          )}
                          <div
                            className={`flex flex-wrap items-center gap-2 mt-1 text-[11px] ${
                              isQ1 ? 'text-white/75' : 'text-zinc-500'
                            }`}
                          >
                            <span>
                              {task.frequency === 'frequent'
                                ? 'Frecuente'
                                : task.frequency === 'once'
                                  ? 'Una sola vez'
                                  : '¿Una sola vez o frecuente?'}
                            </span>
                            {task.exportedToMicrosoft && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>En To Do</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => beginEdit(task)}
                            title="Editar actividad"
                            className={`p-1 rounded-md cursor-pointer ${
                              isQ1 ? 'hover:bg-black/25 text-white' : 'hover:bg-zinc-800 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteTask(task.id)}
                            title="Eliminar actividad"
                            className={`p-1 rounded-md cursor-pointer ${
                              isQ1 ? 'hover:bg-black/25 text-white' : 'hover:bg-zinc-800 text-zinc-400 hover:text-[#E11D38]'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Quick one-click answer if frequency is still pending */}
                      {task.frequency === 'pending' && (
                        <div className="pl-11 flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void onSetTaskFrequency(task.id, 'once')}
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                              isQ1
                                ? 'bg-black/30 hover:bg-black/45 text-white'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700'
                            }`}
                          >
                            Una sola vez
                          </button>
                          <button
                            type="button"
                            onClick={() => void onSetTaskFrequency(task.id, 'frequent')}
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                              isQ1
                                ? 'bg-black/30 hover:bg-black/45 text-white'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700'
                            }`}
                          >
                            Frecuente
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
      {/* Header & Date Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Matriz Eisenhower
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Dicta tus actividades y acomódalas por urgencia e importancia.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-[#111115] border border-zinc-800 rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={() => onChangeDate(shiftIsoDate(selectedDate, -1))}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.05] cursor-pointer"
              aria-label="Día anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-medium text-zinc-100 whitespace-nowrap">
              {formatSpanishDateLabel(selectedDate)}
            </span>
            <button
              type="button"
              onClick={() => onChangeDate(shiftIsoDate(selectedDate, 1))}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.05] cursor-pointer"
              aria-label="Día siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChangeDate(today)}
            className="px-3.5 py-2 text-sm font-medium text-zinc-200 bg-[#111115] hover:bg-[#191920] border border-zinc-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            Hoy
          </button>
        </div>
      </div>

      {/* Progress Row */}
      <div className="flex items-center gap-4">
        <span className="text-xs font-medium text-zinc-400 whitespace-nowrap">Tu día</span>
        <div className="flex-1 h-2 rounded-full bg-zinc-900 overflow-hidden">
          <div
            className="h-full bg-[#E11D38] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="text-xs text-zinc-400 tabular-nums whitespace-nowrap">
          <strong className="text-white font-semibold">{completedCount}</strong> de{' '}
          <strong className="text-white font-semibold">{totalCount}</strong> hechas
        </span>
        <button
          type="button"
          onClick={() => setShowRecapModal(true)}
          className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          Recuento del día
        </button>
      </div>

      {/* Contextual Morning / Evening Reminder Banner */}
      {isMorningWindow && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#111115] border border-zinc-800">
          <div className="flex items-center gap-3">
            <Sun className="w-4 h-4 text-[#E11D38] shrink-0" />
            <p className="text-xs sm:text-sm text-zinc-300">
              Recordatorio de inicio ({formatClock12h(profile.matrixStartTime)}): ¿qué actividades clave quieres lograr hoy?
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDictationChat}
            className="text-xs font-semibold text-[#E11D38] hover:text-[#FF4A62] whitespace-nowrap cursor-pointer self-start sm:self-center"
          >
            Planear con el asistente
          </button>
        </div>
      )}

      {isRecapWindow && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#161013] border border-[#E11D38]/35">
          <div className="flex items-center gap-3">
            <Moon className="w-4 h-4 text-[#E11D38] shrink-0" />
            <p className="text-xs sm:text-sm text-zinc-200">
              Cierre del día ({formatClock12h(profile.dayRecapTime)}): completaste{' '}
              <strong className="text-white tabular-nums">{completedCount}</strong> de{' '}
              <strong className="text-white tabular-nums">{totalCount}</strong> actividades hoy. ¡Gran trabajo!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRecapModal(true)}
            className="text-xs font-semibold text-white bg-[#E11D38] hover:bg-[#F42442] px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer self-start sm:self-center"
          >
            Ver cierre positivo
          </button>
        </div>
      )}

      {/* Hero Quick-Start Banner (exact Mi día efectivo aesthetic) */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1A0C10] via-[#120B0D] to-[#111115] border border-[#E11D38]/35 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-xl">
          <h2 className="text-xl font-bold text-white">Empieza tu día aquí</h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Dicta, escribe o sube una foto de tus actividades. El asistente las acomoda por urgencia e importancia.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadImageToChat(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-black/50 hover:bg-black/80 border border-zinc-700 text-zinc-200 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-4 h-4 text-zinc-400" />
            Subir foto
          </button>
          <button
            type="button"
            onClick={onOpenDictationChat}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Mic className="w-4 h-4" />
            Dictar mis actividades
          </button>
        </div>
      </div>

      {/* Manual Quick Add Row */}
      <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <input
          type="text"
          value={manualTitle}
          onChange={(e) => setManualTitle(e.target.value)}
          placeholder="Agregar una actividad a mano..."
          maxLength={LIMITS.TASK_TITLE_MAX}
          className="flex-1 bg-[#111115] border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E11D38]"
        />
        <select
          value={manualQuadrant}
          onChange={(e) => setManualQuadrant(Number(e.target.value) as TaskQuadrant)}
          aria-label="Seleccionar cuadrante"
          className="bg-[#111115] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-[#E11D38]"
        >
          {([1, 2, 3, 4] as TaskQuadrant[]).map((q) => (
            <option key={q} value={q}>
              {QUADRANT_META[q].selectLabel}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={adding || !manualTitle.trim()}
          className="px-5 py-2.5 rounded-xl bg-[#18181E] hover:bg-[#23232C] border border-zinc-800 text-sm font-semibold text-zinc-100 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
        >
          Agregar
        </button>
      </form>

      {/* 2x2 Eisenhower Grid with Axis Labels */}
      <div className="space-y-3">
        {/* Column Headers */}
        <div className="hidden md:grid md:grid-cols-[28px_1fr_1fr] gap-4 text-center">
          <div />
          <div className="text-xs font-medium text-zinc-400">Urgente</div>
          <div className="text-xs font-medium text-zinc-400">No urgente</div>
        </div>

        {/* Row 1: Importante (Q1 + Q2) */}
        <div className="grid grid-cols-1 md:grid-cols-[28px_1fr_1fr] gap-4 items-stretch">
          <div className="hidden md:flex items-center justify-center">
            <span className="-rotate-90 text-xs font-medium text-zinc-400 whitespace-nowrap">
              Importante
            </span>
          </div>
          {renderQuadrantCard(1)}
          {renderQuadrantCard(2)}
        </div>

        {/* Row 2: No importante (Q3 + Q4) */}
        <div className="grid grid-cols-1 md:grid-cols-[28px_1fr_1fr] gap-4 items-stretch">
          <div className="hidden md:flex items-center justify-center">
            <span className="-rotate-90 text-xs font-medium text-zinc-400 whitespace-nowrap">
              No importante
            </span>
          </div>
          {renderQuadrantCard(3)}
          {renderQuadrantCard(4)}
        </div>
      </div>

      <p className="text-xs text-zinc-500">
        Revisa el orden: arrastra tus actividades entre cuadrantes para priorizar lo que realmente importa hoy.
      </p>

      {/* Positive End-of-Day Recap Modal */}
      {showRecapModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#111115] border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#E11D38]/15 border border-[#E11D38]/40 flex items-center justify-center text-[#E11D38]">
                  <Sparkles className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-white">Cierre del día</h3>
                  <p className="text-xs text-zinc-400">{formatSpanishDateLabel(selectedDate)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRecapModal(false)}
                className="p-1 text-zinc-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[#0A0A0D] border border-zinc-800/80 space-y-2">
              <p className="text-2xl font-extrabold text-white tabular-nums">
                {completedCount} de {totalCount} actividades completadas
              </p>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {totalCount === 0
                  ? 'Aún no registras actividades hoy. Cada pequeño paso cuenta: dicta o anota una meta para mañana.'
                  : completedCount === totalCount
                    ? '¡Excelente jornada! Completaste todas tus actividades planeadas. Celebra tu enfoque y descansa bien.'
                    : completedCount > 0
                      ? `¡Muy buen avance! Lograste cerrar ${completedCount} actividad${completedCount === 1 ? '' : 'es'} hoy (${progressPct}%). Lo que quedó pendiente puede pasar con calma a tu siguiente día.`
                      : 'Hoy fue un día retador, pero tener claridad de tus pendientes ya es el primer paso. Mañana seguimos con energía.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowRecapModal(false);
                  onTriggerDayRecap();
                }}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
              >
                Enviar resumen al asistente
              </button>
              <button
                type="button"
                onClick={() => setShowRecapModal(false)}
                className="px-4 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-xs font-semibold text-white cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
