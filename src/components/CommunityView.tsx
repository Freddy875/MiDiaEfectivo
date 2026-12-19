import React, { useMemo, useState } from 'react';
import { Plus, Check, Users, Sparkles, Lock, X, Trash2 } from 'lucide-react';
import type {
  CommunityHabit,
  HabitDimension,
  HabitPeriodicity,
  UserProfile,
} from '../types';
import { LIMITS } from '../types';

interface CommunityViewProps {
  profile: UserProfile;
  communityHabits: CommunityHabit[];
  myHabitNames: Set<string>;
  hasCredits: boolean;
  onPublishCommunityHabit: (input: {
    name: string;
    description: string;
    dimension: HabitDimension;
    activity: string;
    recommendedFrequency: string;
    periodicity: HabitPeriodicity;
    dailyTarget: number;
    successStory: string;
    isAnonymous: boolean;
  }) => Promise<void>;
  onAdoptCommunityHabit: (habit: CommunityHabit) => Promise<void>;
  onDeleteCommunityHabit: (habitId: string) => Promise<void>;
  onGoToPremium: () => void;
}

const DIMENSIONS: Array<'Todos' | HabitDimension> = [
  'Todos',
  'Físico',
  'Mental',
  'Espiritual',
  'Social',
];

export const CommunityView: React.FC<CommunityViewProps> = ({
  profile,
  communityHabits,
  myHabitNames,
  hasCredits,
  onPublishCommunityHabit,
  onAdoptCommunityHabit,
  onDeleteCommunityHabit,
  onGoToPremium,
}) => {
  const [dimFilter, setDimFilter] = useState<'Todos' | HabitDimension>('Todos');
  const [publishOpen, setPublishOpen] = useState(false);
  const [adoptingId, setAdoptingId] = useState<string | null>(null);

  // Publish Form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [dimension, setDimension] = useState<HabitDimension>('Físico');
  const [activity, setActivity] = useState('');
  const [recommendedFrequency, setRecommendedFrequency] = useState('Todos los días · 1 vez al día');
  const [periodicity, setPeriodicity] = useState<HabitPeriodicity>('daily');
  const [dailyTarget, setDailyTarget] = useState(1);
  const [successStory, setSuccessStory] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const filtered = useMemo(() => {
    return communityHabits.filter((h) => (dimFilter === 'Todos' ? true : h.dimension === dimFilter));
  }, [communityHabits, dimFilter]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim() || !successStory.trim() || publishing) return;
    setPublishing(true);
    try {
      await onPublishCommunityHabit({
        name: name.trim().slice(0, LIMITS.HABIT_NAME_MAX),
        description: description.trim().slice(0, LIMITS.HABIT_DESC_MAX),
        dimension,
        activity: (activity.trim() || name.trim()).slice(0, LIMITS.HABIT_ACTIVITY_MAX),
        recommendedFrequency: recommendedFrequency.trim().slice(0, 120),
        periodicity,
        dailyTarget: Math.max(1, Math.min(30, dailyTarget)),
        successStory: successStory.trim().slice(0, LIMITS.COMMUNITY_STORY_MAX),
        isAnonymous,
      });
      setName('');
      setDescription('');
      setActivity('');
      setSuccessStory('');
      setIsAnonymous(false);
      setPublishOpen(false);
    } finally {
      setPublishing(false);
    }
  };

  const handleAdopt = async (item: CommunityHabit) => {
    if (!hasCredits) {
      onGoToPremium();
      return;
    }
    setAdoptingId(item.id);
    try {
      await onAdoptCommunityHabit(item);
    } finally {
      setAdoptingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Comunidad de hábitos</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Explora hábitos reales compartidos por otros usuarios, conoce sus resultados y agrégalos a tu rutina con un clic.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPublishOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Publicar un hábito
        </button>
      </div>

      {/* Dimension Filters */}
      <div className="flex items-center gap-1 p-1 bg-[#111115] border border-zinc-800/80 rounded-xl w-fit overflow-x-auto max-w-full">
        {DIMENSIONS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDimFilter(d)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              dimFilter === d ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {/* Community Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-zinc-600 mx-auto" />
          <h2 className="text-base font-bold text-white">Sé el primero en compartir un hábito</h2>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">
            Comparte un hábito que te esté funcionando (de forma pública o anónima) con su frecuencia recomendada y el beneficio real que lograste.
          </p>
          <button
            type="button"
            onClick={() => setPublishOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer"
          >
            Publicar hábito en la comunidad
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((item) => {
            const alreadyAdded = myHabitNames.has(item.name.toLowerCase());
            const isAuthor = item.authorId === profile.uid;
            return (
              <article
                key={item.id}
                className="rounded-2xl bg-[#111115] border border-zinc-800 p-5 flex flex-col justify-between gap-4 hover:border-zinc-700 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-white leading-snug">{item.name}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mt-1">
                        <span className="text-zinc-300 font-medium">{item.dimension}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.activity}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.recommendedFrequency}</span>
                      </div>
                    </div>
                    {isAuthor && (
                      <button
                        type="button"
                        onClick={() => void onDeleteCommunityHabit(item.id)}
                        title="Eliminar publicación"
                        className="p-1.5 text-zinc-500 hover:text-[#E11D38] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <p className="text-sm text-zinc-300 leading-relaxed">{item.description}</p>

                  <div className="p-3.5 rounded-xl bg-[#0A0A0D] border border-zinc-800/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E11D38]">
                      <Sparkles className="w-3.5 h-3.5" />
                      Caso de éxito / beneficio
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{item.successStory}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-800/70">
                  <div className="text-xs text-zinc-500">
                    Por <span className="text-zinc-300 font-medium">{item.authorDisplayName}</span> ·{' '}
                    <span className="tabular-nums">{item.adoptionsCount}</span> lo agregaron
                  </div>

                  <button
                    type="button"
                    disabled={alreadyAdded || adoptingId === item.id}
                    onClick={() => void handleAdopt(item)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:cursor-default ${
                      alreadyAdded
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : hasCredits
                          ? 'bg-[#E11D38] hover:bg-[#F42442] text-white'
                          : 'bg-zinc-900 border border-zinc-700 text-zinc-300'
                    }`}
                  >
                    {alreadyAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        En mis hábitos
                      </>
                    ) : !hasCredits ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[#E11D38]" />
                        Requiere Premium
                      </>
                    ) : adoptingId === item.id ? (
                      'Agregando...'
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        Agregar a mis hábitos
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Publish Community Habit Modal */}
      {publishOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handlePublish}
            className="max-w-lg w-full bg-[#111115] border border-zinc-800 rounded-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Publicar hábito en la comunidad</h3>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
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
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={LIMITS.HABIT_NAME_MAX}
                  placeholder="Ej. Tomar 8 vasos de agua"
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Descripción breve</label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={LIMITS.HABIT_DESC_MAX}
                  placeholder="¿En qué consiste el hábito de forma práctica?"
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Dimensión</label>
                  <select
                    value={dimension}
                    onChange={(e) => setDimension(e.target.value as HabitDimension)}
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  >
                    <option value="Físico">Físico</option>
                    <option value="Mental">Mental</option>
                    <option value="Espiritual">Espiritual</option>
                    <option value="Social">Social</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Actividad</label>
                  <input
                    type="text"
                    required
                    value={activity}
                    onChange={(e) => setActivity(e.target.value)}
                    maxLength={LIMITS.HABIT_ACTIVITY_MAX}
                    placeholder="Ej. Tomar agua, Lectura"
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Frecuencia recomendada</label>
                  <input
                    type="text"
                    required
                    value={recommendedFrequency}
                    onChange={(e) => setRecommendedFrequency(e.target.value)}
                    placeholder="Ej. Todos los días · 8 veces"
                    className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Periodicidad</label>
                    <select
                      value={periodicity}
                      onChange={(e) => setPeriodicity(e.target.value as HabitPeriodicity)}
                      className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-2 py-2.5 text-xs text-white"
                    >
                      <option value="daily">Diario</option>
                      <option value="weekdays">Lun-Vie</option>
                      <option value="weekends">Fin sem.</option>
                      <option value="weekly">Semanal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Veces/día</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={dailyTarget}
                      onChange={(e) => setDailyTarget(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                      className="w-full bg-[#09090C] border border-zinc-800 rounded-xl px-2.5 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Caso de éxito o beneficio concreto
                </label>
                <textarea
                  rows={3}
                  required
                  value={successStory}
                  onChange={(e) => setSuccessStory(e.target.value)}
                  maxLength={LIMITS.COMMUNITY_STORY_MAX}
                  placeholder="Cuenta el resultado real que notaste al practicarlo..."
                  className="w-full bg-[#09090C] border border-zinc-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-[#E11D38]"
                />
              </div>

              {/* Public vs Anonymous toggle */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#0A0A0D] border border-zinc-800">
                <div>
                  <p className="text-xs font-semibold text-white">Privacidad al publicar</p>
                  <p className="text-[11px] text-zinc-400">
                    {isAnonymous
                      ? 'Se mostrará como "Anónimo"'
                      : `Se mostrará tu nombre: ${profile.displayName}`}
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setIsAnonymous(false)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      !isAnonymous ? 'bg-[#E11D38] text-white' : 'text-zinc-400'
                    }`}
                  >
                    Público
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAnonymous(true)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      isAnonymous ? 'bg-[#E11D38] text-white' : 'text-zinc-400'
                    }`}
                  >
                    Anónimo
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-900 text-zinc-300 text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={publishing || !name.trim() || !description.trim() || !successStory.trim()}
                className="px-5 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {publishing ? 'Publicando...' : 'Publicar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
