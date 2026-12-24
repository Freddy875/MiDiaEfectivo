import type { Timestamp } from 'firebase/firestore';

export type NavSection = 'matriz' | 'todo' | 'habitos' | 'comunidad' | 'telegram' | 'admin';

export type HabitDimension = 'Físico' | 'Mental' | 'Espiritual' | 'Social';
export type HabitModule = 'paradigms' | 'circle' | 'mission' | 'emotional_bank' | 'simple';
export type HabitPeriodicity = 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'custom';
export type TaskQuadrant = 1 | 2 | 3 | 4;
export type TaskFrequency = 'once' | 'frequent' | 'pending';
export type MediaType = 'text' | 'audio' | 'image' | 'video';

export const ADMIN_EMAIL = 'fer875nandosm@gmail.com';

export const LIMITS = {
  TASK_TITLE_MAX: 280,
  TASK_NOTES_MAX: 1000,
  HABIT_NAME_MAX: 140,
  HABIT_DESC_MAX: 500,
  HABIT_ACTIVITY_MAX: 80,
  LOG_NOTE_MAX: 1500,
  CHAT_TEXT_MAX: 4000,
  COMMUNITY_STORY_MAX: 800,
  RECEIPT_CONCEPT_MAX: 300,
  FREE_DAILY_CREDITS: 10,
  PREMIUM_DAILY_CREDITS: 80,
  PREMIUM_WEEKLY_CREDITS: 400,
  CHAT_RETENTION_MS: 24 * 60 * 60 * 1000,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  plan: 'free' | 'premium';
  dailyCredits: number;
  weeklyCredits: number;
  lastDailyResetDate: string;
  lastWeeklyResetWeek: string;
  matrixStartTime: string;
  dayRecapTime: string;
  telegramLinkCode?: string;
  telegramChatId?: string;
  telegramUsername?: string;
  telegramLinkedAt?: string;
  habitsSeeded: boolean;
  premiumCode?: string;
  missionLegacy?: string;
  missionValues?: string;
  missionObjective?: string;
  missionFullText?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MatrixTask {
  id: string;
  ownerId: string;
  title: string;
  notes?: string;
  quadrant: TaskQuadrant;
  completed: boolean;
  date: string;
  frequency: TaskFrequency;
  order: number;
  exportedToMicrosoft: boolean;
  microsoftTaskId?: string;
  source: 'manual' | 'ai' | 'image' | 'voice' | 'telegram';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Habit {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  dimension: HabitDimension;
  activity: string;
  module: HabitModule;
  isBaseHabit: boolean;
  order: number;
  periodicity: HabitPeriodicity;
  customDays: number[]; // 0=Dom .. 6=Sab
  dailyTarget: number;
  paused: boolean;
  guideQuestion?: string;
  guideExample?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HabitLog {
  id: string;
  ownerId: string;
  habitId: string;
  habitName: string;
  dimension: HabitDimension;
  activity: string;
  date: string;
  count: number;
  note: string;
  module: HabitModule;
  topic?: string;
  paradigmKind?: string;
  beforeBelief?: string;
  nowBelief?: string;
  story?: string;
  situation?: string;
  circleType?: string;
  circleAction?: string;
  depositType?: string;
  depositPerson?: string;
  source: 'web' | 'chat' | 'telegram';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  mediaType: MediaType;
  source: 'web' | 'telegram';
  cardType?: string;
  cardTitle?: string;
  cardSummary?: string;
  cardConfirmed?: boolean;
  createdAt?: Timestamp;
  // Client-only interactive confirmation payload (not persisted raw if complex)
  pendingCardData?: ConfirmationCardPayload;
}

export interface ConfirmationCardPayload {
  cardType: 'paradigms' | 'circle' | 'mission' | 'emotional_bank';
  habitId: string;
  habitName: string;
  title: string;
  summary: string;
  dimension: HabitDimension;
  activity: string;
  topic?: string;
  paradigmKind?: string;
  beforeBelief?: string;
  nowBelief?: string;
  story?: string;
  situation?: string;
  circleType?: string;
  circleAction?: string;
  depositType?: string;
  depositPerson?: string;
  note: string;
}

export interface CommunityHabit {
  id: string;
  authorId: string;
  authorDisplayName: string;
  isAnonymous: boolean;
  visibility: 'public';
  name: string;
  description: string;
  dimension: HabitDimension;
  activity: string;
  recommendedFrequency: string;
  periodicity: HabitPeriodicity;
  dailyTarget: number;
  successStory: string;
  adoptionsCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentReceipt {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  amountMxn: number;
  concept: string;
  receiptImageData: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  generatedAccessCode?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicServerConfig {
  appUrl: string;
  microsoftConfigured: boolean;
  telegramConfigured: boolean;
  telegramBotUsername: string;
  adminEmail: string;
  pago: {
    nombre: string;
    cliente: string;
    clabe: string;
    correo: string;
    montoMxn: number;
    precioRegularMxn: number;
    configured: boolean;
  };
  models: {
    free: string;
    premium: string;
  };
}
