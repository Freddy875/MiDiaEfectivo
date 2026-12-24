import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  fetchSignInMethodsForEmail,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Menu, Loader2 } from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { BASE_HABITS } from './data/baseHabits';
import { getIsoWeekKey, getLocalIsoDate } from './lib/dateUtils';
import {
  ADMIN_EMAIL,
  LIMITS,
  type ChatMessage,
  type CommunityHabit,
  type ConfirmationCardPayload,
  type Habit,
  type HabitDimension,
  type HabitLog,
  type HabitPeriodicity,
  type MatrixTask,
  type MediaType,
  type NavSection,
  type PaymentReceipt,
  type PublicServerConfig,
  type TaskFrequency,
  type TaskQuadrant,
  type UserProfile,
} from './types';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import { MatrixView } from './components/MatrixView';
import { TodoView } from './components/TodoView';
import { HabitsView } from './components/HabitsView';
import { CommunityView } from './components/CommunityView';
import { TelegramPremiumView } from './components/TelegramPremiumView';
import { AdminView } from './components/AdminView';
import { FloatingAssistant } from './components/FloatingAssistant';

interface MicrosoftTask {
  id: string;
  title: string;
  status: string;
  importance: string;
}

interface PendingServerAction {
  id: string;
  type:
    | 'add_task'
    | 'complete_task'
    | 'move_task'
    | 'log_habit'
    | 'create_habit'
    | 'consume_credits'
    | 'chat_message';
  payload: Record<string, unknown>;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tasks, setTasks] = useState<MatrixTask[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [communityHabits, setCommunityHabits] = useState<CommunityHabit[]>([]);
  const [paymentReceipts, setPaymentReceipts] = useState<PaymentReceipt[]>([]);

  // Client-side ephemeral confirmation card payloads keyed by message ID
  const [pendingCardByMsgId, setPendingCardByMsgId] = useState<
    Record<string, ConfirmationCardPayload>
  >({});

  // UI Navigation & Modals
  const [activeSection, setActiveSection] = useState<NavSection>('matriz');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalIsoDate());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Assistant UI state (minimizable to draggable bubble without losing context)
  const [chatOpen, setChatOpen] = useState(true);
  const [activeHabitForChat, setActiveHabitForChat] = useState<Habit | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [autoStartDictationToken, setAutoStartDictationToken] = useState(0);

  // Server Config & Microsoft To Do
  const [serverConfig, setServerConfig] = useState<PublicServerConfig>({
    appUrl: window.location.origin,
    microsoftConfigured: false,
    telegramConfigured: false,
    telegramBotUsername: 'MiDiaEfectivoRexFett_bot',
    adminEmail: ADMIN_EMAIL,
    pago: {
      nombre: 'Pendiente de configurar (PAGO_NOMBRE)',
      cliente: 'Pendiente de configurar (PAGO_CLIENTE)',
      clabe: 'Pendiente de configurar (PAGO_CLABE)',
      correo: ADMIN_EMAIL,
      montoMxn: 89,
      precioRegularMxn: 189,
      configured: false,
    },
    models: {
      free: 'gemini-3.5-flash-lite',
      premium: 'gemini-4-hydrogen',
    },
  });
  const [msConnected, setMsConnected] = useState(false);
  const [msEmail, setMsEmail] = useState<string | null>(null);
  const [msTasks, setMsTasks] = useState<MicrosoftTask[]>([]);
  const [msLoading, setMsLoading] = useState(false);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const seedingLockRef = useRef(false);
  const creditResetLockRef = useRef(false);
  const cleanupLockRef = useRef(false);
  const adminUpgradeLockRef = useRef(false);

  const configuredAdminEmail = (serverConfig.adminEmail || ADMIN_EMAIL).toLowerCase();
  const isAdmin = Boolean(
    user?.email &&
      user.emailVerified &&
      (user.email.toLowerCase() === configuredAdminEmail ||
        user.email.toLowerCase() === ADMIN_EMAIL),
  );

  // Load public server config once
  useEffect(() => {
    fetch('/api/config/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setServerConfig(data as PublicServerConfig);
      })
      .catch(() => undefined);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setTasks([]);
        setHabits([]);
        setHabitLogs([]);
        setChatMessages([]);
        setPaymentReceipts([]);
      }
    });
    return unsub;
  }, []);

  // Ensure UserProfile document exists on first login
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    const userDocRef = doc(db, 'users', uid);

    const ensureProfile = async () => {
      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          const today = getLocalIsoDate();
          const week = getIsoWeekKey();
          await setDoc(userDocRef, {
            uid,
            email: (user.email || '').slice(0, 254),
            displayName: (user.displayName || 'Usuario').slice(0, 120),
            photoURL: (user.photoURL || '').slice(0, 600),
            plan: 'free',
            dailyCredits: LIMITS.FREE_DAILY_CREDITS,
            weeklyCredits: 0,
            lastDailyResetDate: today,
            lastWeeklyResetWeek: week,
            matrixStartTime: '06:50',
            dayRecapTime: '20:00',
            telegramLinkCode: '',
            telegramChatId: '',
            telegramUsername: '',
            telegramLinkedAt: '',
            habitsSeeded: false,
            premiumCode: '',
            missionLegacy: '',
            missionValues: '',
            missionObjective: '',
            missionFullText: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    };

    void ensureProfile();
  }, [authReady, user]);

  // Real-time Firestore Subscriptions (strictly gated on authReady && user)
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    // 1. User Profile
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
    );

    // 2. Matrix Tasks
    const tasksQuery = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      limit(150),
    );
    const unsubTasks = onSnapshot(
      tasksQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatrixTask, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setTasks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/tasks`),
    );

    // 3. Habits
    const habitsQuery = query(
      collection(db, 'users', uid, 'habits'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const unsubHabits = onSnapshot(
      habitsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Habit, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setHabits(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/habits`),
    );

    // 4. Habit Logs
    const logsQuery = query(
      collection(db, 'users', uid, 'habitLogs'),
      where('ownerId', '==', uid),
      limit(250),
    );
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HabitLog, 'id'>) }));
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setHabitLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/habitLogs`),
    );

    // 5. Chat Messages
    const chatQuery = query(
      collection(db, 'users', uid, 'chatMessages'),
      where('ownerId', '==', uid),
      limit(120),
    );
    const unsubChat = onSnapshot(
      chatQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return ta - tb;
        });
        setChatMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/chatMessages`),
    );

    // 6. Community Habits
    const commQuery = query(
      collection(db, 'communityHabits'),
      where('visibility', '==', 'public'),
      limit(60),
    );
    const unsubComm = onSnapshot(
      commQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityHabit, 'id'>),
        }));
        list.sort((a, b) => (b.adoptionsCount ?? 0) - (a.adoptionsCount ?? 0));
        setCommunityHabits(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communityHabits'),
    );

    // 7. Payment Receipts (Admin sees all; regular user sees only their own)
    const receiptsQuery = isAdmin
      ? query(collection(db, 'paymentReceipts'), limit(100))
      : query(collection(db, 'paymentReceipts'), where('userId', '==', uid), limit(20));

    const unsubReceipts = onSnapshot(
      receiptsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentReceipt, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setPaymentReceipts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'paymentReceipts'),
    );

    return () => {
      unsubProfile();
      unsubTasks();
      unsubHabits();
      unsubLogs();
      unsubChat();
      unsubComm();
      unsubReceipts();
    };
  }, [authReady, user, isAdmin]);

  // Seed exact 12 base habits once when profile.habitsSeeded === false
  useEffect(() => {
    if (!user || !profile || profile.habitsSeeded || seedingLockRef.current) return;
    seedingLockRef.current = true;
    const uid = user.uid;

    const seedBaseHabits = async () => {
      try {
        const batch = writeBatch(db);
        for (const seed of BASE_HABITS) {
          const ref = doc(db, 'users', uid, 'habits', seed.id);
          batch.set(ref, {
            ownerId: uid,
            name: seed.name,
            description: seed.description,
            dimension: seed.dimension,
            activity: seed.activity,
            module: seed.module,
            isBaseHabit: true,
            order: seed.order,
            periodicity: seed.periodicity,
            customDays: [],
            dailyTarget: seed.dailyTarget,
            paused: false,
            guideQuestion: seed.guideQuestion,
            guideExample: seed.guideExample,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'users', uid), {
          habitsSeeded: true,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        seedingLockRef.current = false;
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/habits`);
      }
    };

    void seedBaseHabits();
  }, [user, profile]);

  // Automatically grant Plan Premium to the Administrator account
  useEffect(() => {
    if (!user || !profile || !isAdmin || profile.plan === 'premium' || adminUpgradeLockRef.current) {
      return;
    }
    adminUpgradeLockRef.current = true;
    const uid = user.uid;

    const grantAdminPremium = async () => {
      try {
        await updateDoc(doc(db, 'users', uid), {
          plan: 'premium',
          dailyCredits: LIMITS.PREMIUM_DAILY_CREDITS,
          weeklyCredits: LIMITS.PREMIUM_WEEKLY_CREDITS,
          premiumCode: profile.premiumCode || 'ADMIN-PREMIUM',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        adminUpgradeLockRef.current = false;
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    };

    void grantAdminPremium();
  }, [user, profile, isAdmin]);

  // Automatic Daily (24h) & Weekly Credit Recharge
  useEffect(() => {
    if (!user || !profile || creditResetLockRef.current) return;
    const today = getLocalIsoDate();
    const week = getIsoWeekKey();
    const needsDailyReset = profile.lastDailyResetDate !== today;
    const needsWeeklyReset =
      profile.plan === 'premium' && profile.lastWeeklyResetWeek !== week;

    if (!needsDailyReset && !needsWeeklyReset) return;
    creditResetLockRef.current = true;

    const recharge = async () => {
      try {
        const nextDaily = needsDailyReset
          ? profile.plan === 'premium'
            ? LIMITS.PREMIUM_DAILY_CREDITS
            : LIMITS.FREE_DAILY_CREDITS
          : profile.dailyCredits;
        const nextWeekly = needsWeeklyReset
          ? LIMITS.PREMIUM_WEEKLY_CREDITS
          : profile.plan === 'premium'
            ? profile.weeklyCredits
            : 0;

        await updateDoc(doc(db, 'users', user.uid), {
          dailyCredits: nextDaily,
          lastDailyResetDate: today,
          weeklyCredits: nextWeekly,
          lastWeeklyResetWeek: week,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Credit recharge error:', err);
      } finally {
        creditResetLockRef.current = false;
      }
    };

    void recharge();
  }, [user, profile]);

  // Automatic 24-Hour Chat Cleanup for Web Conversation Messages
  useEffect(() => {
    if (!user || chatMessages.length === 0 || cleanupLockRef.current) return;
    const now = Date.now();
    const expired = chatMessages.filter((m) => {
      const ms = m.createdAt?.toMillis?.();
      return typeof ms === 'number' && now - ms > LIMITS.CHAT_RETENTION_MS;
    });
    if (expired.length === 0) return;

    cleanupLockRef.current = true;
    const prune = async () => {
      try {
        const batch = writeBatch(db);
        for (const msg of expired.slice(0, 50)) {
          batch.delete(doc(db, 'users', user.uid, 'chatMessages', msg.id));
        }
        await batch.commit();
      } catch (err) {
        console.error('24h chat cleanup error:', err);
      } finally {
        cleanupLockRef.current = false;
      }
    };
    void prune();
  }, [user, chatMessages]);

  // Microsoft To Do Status & Tasks Refresh
  const refreshMicrosoft = useCallback(async () => {
    setMsLoading(true);
    try {
      const statusRes = await fetch('/api/microsoft/status', { credentials: 'include' });
      if (!statusRes.ok) return;
      const statusData = (await statusRes.json()) as {
        connected: boolean;
        userEmail: string | null;
      };
      setMsConnected(statusData.connected);
      setMsEmail(statusData.userEmail);

      if (statusData.connected) {
        const tasksRes = await fetch('/api/microsoft/tasks', { credentials: 'include' });
        if (tasksRes.ok) {
          const tData = (await tasksRes.json()) as { tasks: MicrosoftTask[] };
          setMsTasks(tData.tasks || []);
        }
      } else {
        setMsTasks([]);
      }
    } finally {
      setMsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      void refreshMicrosoft();
    }
  }, [authReady, user, refreshMicrosoft]);

  // ==================== CORE FIRESTORE MUTATIONS ====================

  const consumeCredits = useCallback(
    async (cost: number) => {
      if (!user || !profile) return;
      let remaining = cost;
      let nextDaily = profile.dailyCredits;
      let nextWeekly = profile.weeklyCredits;

      if (nextDaily >= remaining) {
        nextDaily -= remaining;
        remaining = 0;
      } else {
        remaining -= nextDaily;
        nextDaily = 0;
        nextWeekly = Math.max(0, nextWeekly - remaining);
      }

      try {
        await updateDoc(doc(db, 'users', user.uid), {
          dailyCredits: nextDaily,
          weeklyCredits: nextWeekly,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile],
  );

  const addTask = useCallback(
    async (
      title: string,
      quadrant: TaskQuadrant,
      opts?: {
        notes?: string;
        frequency?: TaskFrequency;
        source?: MatrixTask['source'];
        date?: string;
      },
    ) => {
      if (!user) return;
      const id = crypto.randomUUID();
      const targetDate = opts?.date || selectedDate;
      try {
        await setDoc(doc(db, 'users', user.uid, 'tasks', id), {
          ownerId: user.uid,
          title: title.trim().slice(0, LIMITS.TASK_TITLE_MAX),
          notes: (opts?.notes || '').trim().slice(0, LIMITS.TASK_NOTES_MAX),
          quadrant,
          completed: false,
          date: targetDate,
          frequency: opts?.frequency || 'pending',
          order: Date.now() % 100000,
          exportedToMicrosoft: false,
          microsoftTaskId: '',
          source: opts?.source || 'manual',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/tasks/${id}`);
      }
    },
    [user, selectedDate],
  );

  const toggleTask = useCallback(
    async (task: MatrixTask) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'tasks', task.id), {
          completed: !task.completed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/tasks/${task.id}`);
      }
    },
    [user],
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      updates: { title: string; notes: string; quadrant: TaskQuadrant; frequency: TaskFrequency },
    ) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'tasks', taskId), {
          title: updates.title.trim().slice(0, LIMITS.TASK_TITLE_MAX),
          notes: updates.notes.trim().slice(0, LIMITS.TASK_NOTES_MAX),
          quadrant: updates.quadrant,
          frequency: updates.frequency,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/tasks/${taskId}`);
      }
    },
    [user],
  );

  const moveTaskQuadrant = useCallback(
    async (taskId: string, targetQuadrant: TaskQuadrant) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'tasks', taskId), {
          quadrant: targetQuadrant,
          order: Date.now() % 100000,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/tasks/${taskId}`);
      }
    },
    [user],
  );

  const setTaskFrequency = useCallback(
    async (taskId: string, frequency: TaskFrequency) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'tasks', taskId), {
          frequency,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/tasks/${taskId}`);
      }
    },
    [user],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!user) return;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'tasks', taskId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/tasks/${taskId}`);
      }
    },
    [user],
  );

  const createHabit = useCallback(
    async (input: {
      name: string;
      description: string;
      dimension: HabitDimension;
      activity: string;
      periodicity: HabitPeriodicity;
      customDays: number[];
      dailyTarget: number;
    }) => {
      if (!user) return;
      const id = `habit-${crypto.randomUUID().slice(0, 12)}`;
      const nextOrder =
        habits.length > 0 ? Math.max(...habits.map((h) => h.order || 0)) + 1 : 13;
      try {
        await setDoc(doc(db, 'users', user.uid, 'habits', id), {
          ownerId: user.uid,
          name: input.name.trim().slice(0, LIMITS.HABIT_NAME_MAX),
          description: input.description.trim().slice(0, LIMITS.HABIT_DESC_MAX),
          dimension: input.dimension,
          activity: input.activity.trim().slice(0, LIMITS.HABIT_ACTIVITY_MAX),
          module: 'simple',
          isBaseHabit: false,
          order: nextOrder,
          periodicity: input.periodicity,
          customDays: input.customDays.slice(0, 7),
          dailyTarget: Math.max(1, Math.min(30, input.dailyTarget)),
          paused: false,
          guideQuestion: '',
          guideExample: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/habits/${id}`);
      }
    },
    [user, habits],
  );

  const updateHabit = useCallback(
    async (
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
    ) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'habits', habitId), {
          name: updates.name.trim().slice(0, LIMITS.HABIT_NAME_MAX),
          description: updates.description.trim().slice(0, LIMITS.HABIT_DESC_MAX),
          dimension: updates.dimension,
          activity: updates.activity.trim().slice(0, LIMITS.HABIT_ACTIVITY_MAX),
          periodicity: updates.periodicity,
          customDays: updates.customDays.slice(0, 7),
          dailyTarget: Math.max(1, Math.min(30, updates.dailyTarget)),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/habits/${habitId}`);
      }
    },
    [user],
  );

  const togglePauseHabit = useCallback(
    async (habit: Habit) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'habits', habit.id), {
          paused: !habit.paused,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/habits/${habit.id}`);
      }
    },
    [user],
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      if (!user) return;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'habits', habitId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/habits/${habitId}`);
      }
    },
    [user],
  );

  const createHabitLog = useCallback(
    async (
      habit: Habit,
      note: string,
      extra?: Partial<HabitLog>,
      source: 'web' | 'chat' | 'telegram' = 'web',
    ) => {
      if (!user) return;
      const id = crypto.randomUUID();
      const payload: Record<string, unknown> = {
        ownerId: user.uid,
        habitId: habit.id,
        habitName: habit.name.slice(0, LIMITS.HABIT_NAME_MAX),
        dimension: (extra?.dimension || habit.dimension) as HabitDimension,
        activity: (extra?.activity || habit.activity).slice(0, LIMITS.HABIT_ACTIVITY_MAX),
        date: getLocalIsoDate(),
        count: Math.max(1, Math.min(50, extra?.count || 1)),
        note: (note || '').slice(0, LIMITS.LOG_NOTE_MAX),
        module: habit.module,
        source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (extra?.topic) payload['topic'] = extra.topic.slice(0, 120);
      if (extra?.paradigmKind) payload['paradigmKind'] = extra.paradigmKind.slice(0, 32);
      if (extra?.beforeBelief) payload['beforeBelief'] = extra.beforeBelief.slice(0, 600);
      if (extra?.nowBelief) payload['nowBelief'] = extra.nowBelief.slice(0, 600);
      if (extra?.story) payload['story'] = extra.story.slice(0, 800);
      if (extra?.situation) payload['situation'] = extra.situation.slice(0, 600);
      if (extra?.circleType) payload['circleType'] = extra.circleType.slice(0, 32);
      if (extra?.circleAction) payload['circleAction'] = extra.circleAction.slice(0, 600);
      if (extra?.depositType) payload['depositType'] = extra.depositType.slice(0, 32);
      if (extra?.depositPerson) payload['depositPerson'] = extra.depositPerson.slice(0, 140);

      try {
        await setDoc(doc(db, 'users', user.uid, 'habitLogs', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/habitLogs/${id}`);
      }
    },
    [user],
  );

  const appendChatMessage = useCallback(
    async (input: {
      role: 'user' | 'assistant';
      text: string;
      mediaType: MediaType;
      source: 'web' | 'telegram';
      card?: ConfirmationCardPayload;
    }): Promise<string | null> => {
      if (!user) return null;
      const id = crypto.randomUUID();
      const docPayload: Record<string, unknown> = {
        ownerId: user.uid,
        role: input.role,
        text: input.text.slice(0, LIMITS.CHAT_TEXT_MAX),
        mediaType: input.mediaType,
        source: input.source,
        createdAt: serverTimestamp(),
      };
      if (input.card) {
        docPayload['cardType'] = input.card.cardType;
        docPayload['cardTitle'] = input.card.title.slice(0, 200);
        docPayload['cardSummary'] = input.card.summary.slice(0, 1200);
        docPayload['cardConfirmed'] = false;
      }
      try {
        await setDoc(doc(db, 'users', user.uid, 'chatMessages', id), docPayload);
        if (input.card) {
          setPendingCardByMsgId((prev) => ({ ...prev, [id]: input.card! }));
        }
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/chatMessages/${id}`);
      }
    },
    [user],
  );

  // ==================== PERSISTENT TELEGRAM REAL-TIME SYNC ====================

  const todayIso = getLocalIsoDate();
  const todayTasks = useMemo(
    () => tasks.filter((t) => t.date === todayIso),
    [tasks, todayIso],
  );
  const selectedDateTasks = useMemo(
    () => tasks.filter((t) => t.date === selectedDate),
    [tasks, selectedDate],
  );

  const todayLogCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of habitLogs) {
      if (l.date === todayIso) {
        map.set(l.habitId, (map.get(l.habitId) || 0) + (l.count || 1));
      }
    }
    return map;
  }, [habitLogs, todayIso]);

  const applyTelegramActions = useCallback(
    async (actions: PendingServerAction[]) => {
      for (const act of actions) {
        if (act.type === 'add_task') {
          await addTask(
            String(act.payload['title'] || ''),
            (Number(act.payload['quadrant']) as TaskQuadrant) || 2,
            {
              notes: String(act.payload['notes'] || ''),
              frequency: 'pending',
              source: 'telegram',
              date: todayIso,
            },
          );
        } else if (act.type === 'complete_task') {
          const match = String(act.payload['titleMatch'] || '').toLowerCase();
          const found = todayTasks.find((t) => t.title.toLowerCase().includes(match));
          if (found && !found.completed) await toggleTask(found);
        } else if (act.type === 'move_task') {
          const match = String(act.payload['titleMatch'] || '').toLowerCase();
          const q = Number(act.payload['quadrant']) as TaskQuadrant;
          const found = todayTasks.find((t) => t.title.toLowerCase().includes(match));
          if (found && [1, 2, 3, 4].includes(q)) await moveTaskQuadrant(found.id, q);
        } else if (act.type === 'log_habit') {
          const hid = String(act.payload['habitId'] || '');
          const h = habits.find((item) => item.id === hid);
          if (h) {
            await createHabitLog(
              h,
              String(act.payload['note'] || ''),
              {
                activity: String(act.payload['activity'] || h.activity),
                count: Number(act.payload['count']) || 1,
              },
              'telegram',
            );
          }
        } else if (act.type === 'create_habit') {
          await createHabit({
            name: String(act.payload['name'] || 'Nuevo hábito'),
            description: String(act.payload['description'] || ''),
            dimension: (act.payload['dimension'] as HabitDimension) || 'Mental',
            activity: String(act.payload['activity'] || 'Hábito'),
            periodicity: (act.payload['periodicity'] as HabitPeriodicity) || 'daily',
            customDays: [],
            dailyTarget: Number(act.payload['dailyTarget']) || 1,
          });
        } else if (act.type === 'consume_credits') {
          await consumeCredits(Number(act.payload['cost']) || 1);
        } else if (act.type === 'chat_message') {
          await appendChatMessage({
            role: act.payload['role'] === 'user' ? 'user' : 'assistant',
            text: String(act.payload['text'] || ''),
            mediaType: (act.payload['mediaType'] as MediaType) || 'text',
            source: 'telegram',
          });
        }
      }
    },
    [
      addTask,
      todayIso,
      todayTasks,
      toggleTask,
      moveTaskQuadrant,
      habits,
      createHabitLog,
      createHabit,
      consumeCredits,
      appendChatMessage,
    ],
  );

  // Sync user snapshot with server so Telegram bot stays live & permanent link persists in Firestore
  useEffect(() => {
    if (!user || !profile) return;

    const runSync = async () => {
      try {
        const res = await fetch('/api/telegram/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snapshot: {
              uid: user.uid,
              displayName: profile.displayName,
              plan: profile.plan,
              dailyCredits: profile.dailyCredits,
              weeklyCredits: profile.weeklyCredits,
              matrixStartTime: profile.matrixStartTime,
              dayRecapTime: profile.dayRecapTime,
              todayDate: todayIso,
              tasks: todayTasks.map((t) => ({
                id: t.id,
                title: t.title,
                quadrant: t.quadrant,
                completed: t.completed,
                frequency: t.frequency,
              })),
              habits: habits.map((h) => ({
                id: h.id,
                name: h.name,
                dimension: h.dimension,
                activity: h.activity,
                module: h.module,
                dailyTarget: h.dailyTarget,
                paused: h.paused,
                todayCount: todayLogCounts.get(h.id) || 0,
              })),
              mission: {
                legacy: profile.missionLegacy || '',
                values: profile.missionValues || '',
                objective: profile.missionObjective || '',
                fullText: profile.missionFullText || '',
              },
            },
            savedTelegramChatId: profile.telegramChatId || '',
            savedTelegramUsername: profile.telegramUsername || '',
            savedTelegramLinkedAt: profile.telegramLinkedAt || '',
            savedTelegramCode: profile.telegramLinkCode || '',
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          link: { chatId: string; username: string; linkedAt: string } | null;
          pendingActions: PendingServerAction[];
        };

        // If Telegram was just linked via the 8-digit code, persist permanently in Firestore!
        if (data.link && data.link.chatId !== (profile.telegramChatId || '')) {
          await updateDoc(doc(db, 'users', user.uid), {
            telegramChatId: data.link.chatId,
            telegramUsername: data.link.username || '',
            telegramLinkedAt: data.link.linkedAt || new Date().toISOString(),
            telegramLinkCode: '',
            updatedAt: serverTimestamp(),
          });
        }

        if (data.pendingActions && data.pendingActions.length > 0) {
          await applyTelegramActions(data.pendingActions);
        }
      } catch {
        // Ignore transient sync errors
      }
    };

    void runSync();
    const timer = window.setInterval(() => {
      void runSync();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [user, profile, todayIso, todayTasks, habits, todayLogCounts, applyTelegramActions]);

  // ==================== GEMINI CHAT & TTS ====================

  const handleSpeakText = useCallback(async (text: string) => {
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
    if (!res.ok || !data.audioBase64) {
      throw new Error(data.error || 'No se pudo generar el audio.');
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }
    const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
    audioPlayerRef.current = audio;
    await audio.play();
  }, []);

  const handleSendAssistantMessage = async (
    text: string,
    media?: { type: 'audio' | 'image' | 'video'; mimeType: string; base64Data: string },
    mediaType: MediaType = 'text',
  ) => {
    if (!user || !profile) return;
    const cost = mediaType === 'text' ? 1 : 2;
    const totalCredits = profile.dailyCredits + profile.weeklyCredits;
    if (totalCredits < cost) return;

    setSendingChat(true);
    try {
      const displayUserMsg =
        text ||
        (mediaType === 'image'
          ? '📷 Imagen enviada para extraer tareas'
          : mediaType === 'video'
            ? '🎬 Video corto enviado (extrayendo audio)'
            : '🎤 Nota de voz enviada');

      await appendChatMessage({
        role: 'user',
        text: displayUserMsg,
        mediaType,
        source: 'web',
      });

      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          media,
          context: {
            todayDate: selectedDate,
            userName: profile.displayName,
            activeView: activeSection,
            activeHabitId: activeHabitForChat?.id || null,
            matrixStartTime: profile.matrixStartTime,
            dayRecapTime: profile.dayRecapTime,
            dailyCredits: Math.max(0, profile.dailyCredits - cost),
            weeklyCredits: profile.weeklyCredits,
            plan: profile.plan,
            tasks: selectedDateTasks.map((t) => ({
              id: t.id,
              title: t.title,
              quadrant: t.quadrant,
              completed: t.completed,
              frequency: t.frequency,
            })),
            habits: habits.map((h) => ({
              id: h.id,
              name: h.name,
              dimension: h.dimension,
              activity: h.activity,
              module: h.module,
              dailyTarget: h.dailyTarget,
              paused: h.paused,
              todayCount: todayLogCounts.get(h.id) || 0,
              guideQuestion: h.guideQuestion,
              guideExample: h.guideExample,
            })),
            mission: {
              legacy: profile.missionLegacy || '',
              values: profile.missionValues || '',
              objective: profile.missionObjective || '',
              fullText: profile.missionFullText || '',
            },
            recentHistory: chatMessages.slice(-10).map((m) => ({
              role: m.role,
              text: m.text,
            })),
          },
        }),
      });

      const aiData = (await response.json()) as {
        error?: string;
        reply?: string;
        tasksToAdd?: Array<{ title: string; quadrant: TaskQuadrant; notes: string }>;
        tasksToComplete?: string[];
        tasksToMove?: Array<{ titleMatch: string; quadrant: TaskQuadrant }>;
        habitsToCreate?: Array<{
          name: string;
          description: string;
          dimension: HabitDimension;
          activity: string;
          periodicity: HabitPeriodicity;
          dailyTarget: number;
        }>;
        habitLogsToRecord?: Array<{
          habitId: string;
          habitName: string;
          dimension: HabitDimension;
          activity: string;
          note: string;
          count: number;
        }>;
        confirmationCard?: {
          hasCard: boolean;
          cardType: 'paradigms' | 'circle' | 'mission' | 'emotional_bank' | 'none';
          habitId: string;
          habitName: string;
          title: string;
          summary: string;
          dimension: HabitDimension;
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
        missionUpdate?: {
          hasUpdate: boolean;
          legacy: string;
          values: string;
          objective: string;
          fullText: string;
        };
      };

      if (!response.ok || !aiData.reply) {
        throw new Error(aiData.error || 'No se pudo obtener respuesta del asistente.');
      }

      // Deduct credits after successful response
      await consumeCredits(cost);

      // Apply Matrix Tasks additions
      for (const t of aiData.tasksToAdd || []) {
        if (t.title?.trim()) {
          await addTask(t.title, t.quadrant || 2, {
            notes: t.notes || '',
            frequency: 'pending',
            source: mediaType === 'image' ? 'image' : mediaType === 'audio' ? 'voice' : 'ai',
          });
        }
      }

      // Apply Matrix Task completions
      for (const titleMatch of aiData.tasksToComplete || []) {
        const found = selectedDateTasks.find((t) =>
          t.title.toLowerCase().includes(titleMatch.toLowerCase()),
        );
        if (found && !found.completed) {
          await toggleTask(found);
        }
      }

      // Apply Matrix Task moves
      for (const mv of aiData.tasksToMove || []) {
        const found = selectedDateTasks.find((t) =>
          t.title.toLowerCase().includes(mv.titleMatch.toLowerCase()),
        );
        if (found && [1, 2, 3, 4].includes(mv.quadrant)) {
          await moveTaskQuadrant(found.id, mv.quadrant);
        }
      }

      // Create new habits requested via chat
      for (const newH of aiData.habitsToCreate || []) {
        if (newH.name?.trim()) {
          await createHabit({
            name: newH.name,
            description: newH.description || '',
            dimension: newH.dimension || 'Mental',
            activity: newH.activity || newH.name,
            periodicity: newH.periodicity || 'daily',
            customDays: [],
            dailyTarget: newH.dailyTarget || 1,
          });
        }
      }

      // Auto-record Simple Habit logs
      for (const hLog of aiData.habitLogsToRecord || []) {
        const targetHabit =
          habits.find((h) => h.id === hLog.habitId) ||
          habits.find((h) => h.name.toLowerCase() === (hLog.habitName || '').toLowerCase());
        if (targetHabit) {
          await createHabitLog(
            targetHabit,
            hLog.note || '',
            {
              dimension: hLog.dimension || targetHabit.dimension,
              activity: hLog.activity || targetHabit.activity,
              count: hLog.count || 1,
            },
            'chat',
          );
        }
      }

      // Apply incremental Mission updates without erasing previous parts
      if (aiData.missionUpdate?.hasUpdate) {
        const mu = aiData.missionUpdate;
        await updateDoc(doc(db, 'users', user.uid), {
          missionLegacy: mu.legacy || profile.missionLegacy || '',
          missionValues: mu.values || profile.missionValues || '',
          missionObjective: mu.objective || profile.missionObjective || '',
          missionFullText: mu.fullText || profile.missionFullText || '',
          updatedAt: serverTimestamp(),
        });
      }

      // Attach complex habit Confirmation Card if present
      let cardPayload: ConfirmationCardPayload | undefined;
      const c = aiData.confirmationCard;
      if (c?.hasCard && c.cardType !== 'none') {
        cardPayload = {
          cardType: c.cardType,
          habitId: c.habitId || activeHabitForChat?.id || 'habit-paradigms',
          habitName: c.habitName || activeHabitForChat?.name || 'Hábito guiado',
          title: c.title || 'Confirmar registro',
          summary: c.summary || c.note || '',
          dimension: c.dimension || 'Espiritual',
          activity: c.activity || 'Reflexión',
          topic: c.topic,
          paradigmKind: c.paradigmKind,
          beforeBelief: c.beforeBelief,
          nowBelief: c.nowBelief,
          story: c.story,
          situation: c.situation,
          circleType: c.circleType,
          circleAction: c.circleAction,
          depositType: c.depositType,
          depositPerson: c.depositPerson,
          note: c.note || c.summary || '',
        };
      }

      await appendChatMessage({
        role: 'assistant',
        text: aiData.reply,
        mediaType: 'text',
        source: 'web',
        card: cardPayload,
      });
    } catch (err) {
      await appendChatMessage({
        role: 'assistant',
        text: `⚠️ ${err instanceof Error ? err.message : 'Ocurrió un error al consultar al asistente.'}`,
        mediaType: 'text',
        source: 'web',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handleConfirmComplexCard = async (
    messageId: string,
    card: ConfirmationCardPayload,
  ) => {
    if (!user) return;
    const habit =
      habits.find((h) => h.id === card.habitId) ||
      habits.find((h) => h.module === card.cardType);

    if (habit) {
      await createHabitLog(
        habit,
        card.note || card.summary,
        {
          dimension: card.dimension,
          activity: card.activity,
          topic: card.topic,
          paradigmKind: card.paradigmKind,
          beforeBelief: card.beforeBelief,
          nowBelief: card.nowBelief,
          story: card.story,
          situation: card.situation,
          circleType: card.circleType,
          circleAction: card.circleAction,
          depositType: card.depositType,
          depositPerson: card.depositPerson,
        },
        'chat',
      );
    }

    try {
      await updateDoc(doc(db, 'users', user.uid, 'chatMessages', messageId), {
        cardConfirmed: true,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `users/${user.uid}/chatMessages/${messageId}`,
      );
    }
  };

  const handleClearWebAndTelegramChats = async () => {
    if (!user) return;
    try {
      const batch = writeBatch(db);
      for (const m of chatMessages) {
        batch.delete(doc(db, 'users', user.uid, 'chatMessages', m.id));
      }
      await batch.commit();
      await fetch('/api/telegram/clear-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: user.uid }),
      }).catch(() => undefined);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/chatMessages`);
    }
  };

  // ==================== OTHER HANDLERS ====================

  const getFirebaseErrorCode = (err: unknown): string => {
    if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
      return (err as { code: string }).code;
    }
    return '';
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Cerraste la ventana de Google antes de completar el acceso. Intenta de nuevo.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.');
      } else {
        setAuthError('No se pudo completar el inicio de sesión con Google. Intenta de nuevo.');
      }
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'El inicio de sesión con correo y contraseña aún no está activado en Firebase Console (Authentication > Sign-in method > Correo electrónico y contraseña). Mientras tanto, entra con Google.',
        );
        return;
      }
      if (code === 'auth/too-many-requests') {
        setAuthError('Demasiados intentos fallidos. Espera unos minutos o usa "¿Olvidaste tu contraseña?".');
        return;
      }
      // Check if email exists under Google provider or does not exist
      try {
        const methods = await fetchSignInMethodsForEmail(auth, email);
        if (methods.includes('google.com') && !methods.includes('password')) {
          setAuthError(
            'Esta cuenta está registrada con Google. Inicia sesión usando el botón "Continuar con Google".',
          );
          return;
        }
        if (code === 'auth/user-not-found' || (methods.length === 0 && code !== 'auth/wrong-password')) {
          setAuthError(
            'Esa cuenta no existe o aún no está registrada con correo y contraseña. Crea tu cuenta en la pestaña "Crear cuenta" o entra con Google si te registraste con Google.',
          );
          return;
        }
      } catch {
        // Email enumeration protection may hide methods; show clear guidance below
      }
      if (code === 'auth/wrong-password') {
        setAuthError(
          'Contraseña incorrecta. Verifica tu contraseña usando el ícono del ojito o recupérala en "¿Olvidaste tu contraseña?".',
        );
      } else if (code === 'auth/user-not-found') {
        setAuthError(
          'Esa cuenta no existe todavía. Puedes registrarte en "Crear cuenta" o entrar con Google.',
        );
      } else if (code === 'auth/invalid-credential') {
        setAuthError(
          'La cuenta no existe o la contraseña no coincide. Si te registraste con Google, entra con "Continuar con Google"; si aún no tienes cuenta, créala en "Crear cuenta".',
        );
      } else if (code === 'auth/invalid-email') {
        setAuthError('El formato del correo electrónico no es válido.');
      } else {
        setAuthError('No pudimos iniciar sesión con ese correo. Verifica tus datos o entra con Google.');
      }
    }
  };

  const handleEmailSignUp = async (name: string, email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 120) });
      }
      sendEmailVerification(cred.user).catch(() => undefined);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'El registro con correo y contraseña aún no está activado en Firebase Console (Authentication > Sign-in method > Correo electrónico y contraseña). Puedes usar "Crear cuenta con Google".',
        );
      } else if (code === 'auth/email-already-in-use') {
        try {
          const methods = await fetchSignInMethodsForEmail(auth, email);
          if (methods.includes('google.com') && !methods.includes('password')) {
            setAuthError(
              'Este correo ya tiene cuenta con Google. Entra directamente con "Continuar con Google".',
            );
            return;
          }
        } catch {
          // Ignore enumeration fallback
        }
        setAuthError(
          'Ya existe una cuenta con ese correo. Cambia a "Iniciar sesión" o recupera tu contraseña.',
        );
      } else if (code === 'auth/weak-password') {
        setAuthError('La contraseña es muy débil. Usa al menos 6 caracteres combinando letras y números.');
      } else if (code === 'auth/invalid-email') {
        setAuthError('El formato del correo electrónico no es válido.');
      } else {
        setAuthError('No se pudo crear tu cuenta. Intenta de nuevo o usa "Crear cuenta con Google".');
      }
    }
  };

  const handleResetPassword = async (email: string) => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthNotice(
        `Si existe una cuenta con correo y contraseña para ${email}, te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o spam (si te registraste con Google, entra directamente con Google).`,
      );
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/user-not-found') {
        setAuthError('No encontramos ninguna cuenta registrada con ese correo.');
      } else if (code === 'auth/invalid-email') {
        setAuthError('Escribe un correo electrónico válido para recuperar tu contraseña.');
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Ya enviamos un correo recientemente. Espera unos minutos antes de volver a intentarlo.');
      } else {
        setAuthError('No se pudo enviar el correo de recuperación. Intenta de nuevo.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleUpdateSchedules = async (matrixStartTime: string, dayRecapTime: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        matrixStartTime,
        dayRecapTime,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleUpdateMission = async (updates: {
    missionLegacy: string;
    missionValues: string;
    missionObjective: string;
    missionFullText: string;
  }) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleExportTasksToMicrosoft = async (tasksToExport: MatrixTask[]): Promise<number> => {
    if (!user) return 0;
    const res = await fetch('/api/microsoft/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        tasks: tasksToExport.map((t) => ({
          id: t.id,
          title: t.title,
          quadrant: t.quadrant,
          notes: t.notes,
          completed: t.completed,
        })),
      }),
    });
    const data = (await res.json()) as {
      exportedCount?: number;
      exported?: Array<{ localId: string; microsoftTaskId: string }>;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Error al exportar a Microsoft To Do.');
    }

    for (const item of data.exported || []) {
      await updateDoc(doc(db, 'users', user.uid, 'tasks', item.localId), {
        exportedToMicrosoft: true,
        microsoftTaskId: item.microsoftTaskId,
        updatedAt: serverTimestamp(),
      });
    }
    await refreshMicrosoft();
    return data.exportedCount || 0;
  };

  const handleDisconnectMicrosoft = async () => {
    await fetch('/api/microsoft/disconnect', {
      method: 'POST',
      credentials: 'include',
    });
    setMsConnected(false);
    setMsEmail(null);
    setMsTasks([]);
  };

  const handlePublishCommunityHabit = async (input: {
    name: string;
    description: string;
    dimension: HabitDimension;
    activity: string;
    recommendedFrequency: string;
    periodicity: HabitPeriodicity;
    dailyTarget: number;
    successStory: string;
    isAnonymous: boolean;
  }) => {
    if (!user || !profile) return;
    const id = crypto.randomUUID();
    try {
      await setDoc(doc(db, 'communityHabits', id), {
        authorId: user.uid,
        authorDisplayName: input.isAnonymous ? 'Anónimo' : profile.displayName,
        isAnonymous: input.isAnonymous,
        visibility: 'public',
        name: input.name,
        description: input.description,
        dimension: input.dimension,
        activity: input.activity,
        recommendedFrequency: input.recommendedFrequency,
        periodicity: input.periodicity,
        dailyTarget: input.dailyTarget,
        successStory: input.successStory,
        adoptionsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `communityHabits/${id}`);
    }
  };

  const handleAdoptCommunityHabit = async (item: CommunityHabit) => {
    if (!user) return;
    await createHabit({
      name: item.name,
      description: item.description,
      dimension: item.dimension,
      activity: item.activity,
      periodicity: item.periodicity,
      customDays: [],
      dailyTarget: item.dailyTarget,
    });
    try {
      await updateDoc(doc(db, 'communityHabits', item.id), {
        adoptionsCount: (item.adoptionsCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `communityHabits/${item.id}`);
    }
  };

  const handleDeleteCommunityHabit = async (habitId: string) => {
    try {
      await deleteDoc(doc(db, 'communityHabits', habitId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `communityHabits/${habitId}`);
    }
  };

  const handleGenerateTelegramCode = async (): Promise<{ code: string; expiresAt: number }> => {
    if (!user) return { code: '', expiresAt: 0 };
    let code = '';
    let expiresAt = Date.now() + 10 * 60 * 1000;
    try {
      const res = await fetch('/api/telegram/generate-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: user.uid }),
      });
      if (res.ok) {
        const data = (await res.json()) as { code?: string; expiresAt?: number };
        if (data.code && /^\d{8}$/.test(data.code)) {
          code = data.code;
          if (typeof data.expiresAt === 'number' && data.expiresAt > Date.now()) {
            expiresAt = data.expiresAt;
          }
        }
      }
    } catch {
      // Fallback below will generate a valid 8-digit code and sync it with server via Firestore + /api/telegram/sync
    }

    if (!code) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      code = String(10000000 + (arr[0] % 90000000));
      expiresAt = Date.now() + 10 * 60 * 1000;
    }

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        telegramLinkCode: code,
        telegramChatId: '',
        telegramUsername: '',
        telegramLinkedAt: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
    return { code, expiresAt };
  };

  const handleUnlinkTelegram = async () => {
    if (!user) return;
    await fetch('/api/telegram/unlink', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: user.uid }),
    });
    await updateDoc(doc(db, 'users', user.uid), {
      telegramLinkCode: '',
      telegramChatId: '',
      telegramUsername: '',
      telegramLinkedAt: '',
      updatedAt: serverTimestamp(),
    });
  };

  const handleSubmitPaymentReceipt = async (input: {
    concept: string;
    receiptImageData: string;
    amountMxn: number;
  }) => {
    if (!user || !profile) return;
    const id = crypto.randomUUID();
    try {
      await setDoc(doc(db, 'paymentReceipts', id), {
        userId: user.uid,
        userEmail: profile.email,
        userName: profile.displayName,
        amountMxn: input.amountMxn,
        concept: input.concept,
        receiptImageData: input.receiptImageData,
        status: 'pending',
        adminNote: '',
        generatedAccessCode: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `paymentReceipts/${id}`);
    }
  };

  const handleApproveReceipt = async (receipt: PaymentReceipt, adminNote: string) => {
    const accessCode = `MDE-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'paymentReceipts', receipt.id), {
        status: 'approved',
        adminNote: adminNote || 'Comprobante validado. Plan Premium activado.',
        generatedAccessCode: accessCode,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', receipt.userId), {
        plan: 'premium',
        dailyCredits: LIMITS.PREMIUM_DAILY_CREDITS,
        weeklyCredits: LIMITS.PREMIUM_WEEKLY_CREDITS,
        premiumCode: accessCode,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${receipt.id}`);
    }
  };

  const handleRejectReceipt = async (receipt: PaymentReceipt, adminNote: string) => {
    try {
      await updateDoc(doc(db, 'paymentReceipts', receipt.id), {
        status: 'rejected',
        adminNote: adminNote || 'No pudimos validar el comprobante. Verifica el monto o la imagen.',
        generatedAccessCode: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${receipt.id}`);
    }
  };

  // ==================== RENDER GATES ====================

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070709] flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#E11D38] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        onGoogleAuth={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onResetPassword={handleResetPassword}
        error={authError}
        notice={authNotice}
        onClearFeedback={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#070709] flex flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="w-7 h-7 text-[#E11D38] animate-spin" />
        <p className="text-sm">Preparando tu espacio de Mi día efectivo...</p>
      </div>
    );
  }

  const providerIds = user.providerData.map((p) => p.providerId);
  const authProviderLabel = providerIds.includes('google.com')
    ? 'Google'
    : providerIds.includes('password')
      ? 'Correo y contraseña'
      : 'Cuenta verificada';

  const totalCredits = profile.dailyCredits + profile.weeklyCredits;
  const pendingReceiptsCount = paymentReceipts.filter((r) => r.status === 'pending').length;
  const myHabitNames = new Set(habits.map((h) => h.name.toLowerCase()));
  const enrichedMessages: ChatMessage[] = chatMessages.map((m) => ({
    ...m,
    pendingCardData: pendingCardByMsgId[m.id],
  }));

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 flex">
      {/* Left Navigation Sidebar */}
      <Sidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'admin' && !isAdmin) return;
          setActiveSection(sec);
        }}
        profile={profile}
        isAdmin={isAdmin}
        matrixCount={selectedDateTasks.filter((t) => !t.completed).length}
        todoCount={msConnected ? msTasks.filter((t) => t.status !== 'completed').length : selectedDateTasks.filter((t) => !t.exportedToMicrosoft).length}
        habitsCount={habits.filter((h) => !h.paused).length}
        pendingReceiptsCount={pendingReceiptsCount}
        microsoftSyncing={msLoading}
        onQuickSyncMicrosoft={() => {
          if (msConnected) {
            void refreshMicrosoft();
          } else {
            setActiveSection('todo');
          }
        }}
        onUpdateSchedules={handleUpdateSchedules}
        onSignOut={() => void handleSignOut()}
        authProviderLabel={authProviderLabel}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header Bar */}
        <header className="lg:hidden sticky top-0 z-30 bg-[#070709]/95 backdrop-blur border-b border-zinc-900 px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-1 text-zinc-300 hover:text-white rounded-lg cursor-pointer"
            aria-label="Abrir menú"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-sm text-white">Mi día efectivo</span>
          <span className="text-xs font-mono tabular-nums text-zinc-400">{totalCredits} cr</span>
        </header>

        <main className="flex-1">
          {activeSection === 'matriz' && (
            <MatrixView
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              tasks={selectedDateTasks}
              profile={profile}
              onAddManualTask={(title, quadrant) =>
                addTask(title, quadrant, { frequency: 'pending', source: 'manual' })
              }
              onToggleTask={toggleTask}
              onUpdateTask={updateTask}
              onMoveTaskQuadrant={moveTaskQuadrant}
              onSetTaskFrequency={setTaskFrequency}
              onDeleteTask={deleteTask}
              onOpenDictationChat={() => {
                setChatOpen(true);
                setAutoStartDictationToken((n) => n + 1);
              }}
              onUploadImageToChat={(file) => {
                setChatOpen(true);
                setPendingImageFile(file);
              }}
              onTriggerDayRecap={() => {
                setChatOpen(true);
                void handleSendAssistantMessage(
                  'Hazme mi recuento positivo del cierre del día con cuántas actividades completé hoy y qué hábitos logré.',
                  undefined,
                  'text',
                );
              }}
            />
          )}

          {activeSection === 'todo' && (
            <TodoView
              tasks={selectedDateTasks}
              serverConfig={serverConfig}
              msConnected={msConnected}
              msEmail={msEmail}
              msTasks={msTasks}
              loading={msLoading}
              onRefreshStatusAndTasks={refreshMicrosoft}
              onExportTasksToMicrosoft={handleExportTasksToMicrosoft}
              onDisconnectMicrosoft={handleDisconnectMicrosoft}
            />
          )}

          {activeSection === 'habitos' && (
            <HabitsView
              profile={profile}
              habits={habits}
              habitLogs={habitLogs}
              hasCredits={totalCredits > 0}
              onCreateHabit={createHabit}
              onUpdateHabit={updateHabit}
              onTogglePauseHabit={togglePauseHabit}
              onDeleteHabit={deleteHabit}
              onQuickLogHabit={(habit, note, extra) => createHabitLog(habit, note, extra, 'web')}
              onUpdateMission={handleUpdateMission}
              onGuideHabitInChat={(habit) => {
                setActiveHabitForChat(habit);
                setChatOpen(true);
                void handleSendAssistantMessage(
                  `Quiero trabajar mi hábito "${habit.name}". Guíame paso a paso.`,
                  undefined,
                  'text',
                );
              }}
              onSpeakText={handleSpeakText}
              onGoToPremium={() => setActiveSection('telegram')}
            />
          )}

          {activeSection === 'comunidad' && (
            <CommunityView
              profile={profile}
              communityHabits={communityHabits}
              myHabitNames={myHabitNames}
              hasCredits={totalCredits > 0}
              onPublishCommunityHabit={handlePublishCommunityHabit}
              onAdoptCommunityHabit={handleAdoptCommunityHabit}
              onDeleteCommunityHabit={handleDeleteCommunityHabit}
              onGoToPremium={() => setActiveSection('telegram')}
            />
          )}

          {activeSection === 'telegram' && (
            <TelegramPremiumView
              profile={profile}
              serverConfig={serverConfig}
              myReceipts={paymentReceipts.filter((r) => r.userId === user.uid)}
              onGenerateTelegramCode={handleGenerateTelegramCode}
              onUnlinkTelegram={handleUnlinkTelegram}
              onClearChatsBoth={handleClearWebAndTelegramChats}
              onSubmitPaymentReceipt={handleSubmitPaymentReceipt}
            />
          )}

          {activeSection === 'admin' && isAdmin && (
            <AdminView
              receipts={paymentReceipts}
              onApproveReceipt={handleApproveReceipt}
              onRejectReceipt={handleRejectReceipt}
            />
          )}
        </main>
      </div>

      {/* Floating Draggable AI Assistant Chat */}
      <FloatingAssistant
        isOpen={chatOpen}
        onSetOpen={setChatOpen}
        messages={enrichedMessages}
        activeHabit={activeHabitForChat}
        onClearActiveHabit={() => setActiveHabitForChat(null)}
        totalCredits={totalCredits}
        sending={sendingChat}
        onSendMessage={handleSendAssistantMessage}
        onConfirmCard={handleConfirmComplexCard}
        onSpeakText={handleSpeakText}
        onClearChatNow={handleClearWebAndTelegramChats}
        onGoToPremium={() => setActiveSection('telegram')}
        pendingImageFile={pendingImageFile}
        onConsumePendingImage={() => setPendingImageFile(null)}
        autoStartDictationToken={autoStartDictationToken}
      />
    </div>
  );
}
