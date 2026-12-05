import {
  doc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../../services/firebase';
import { realtimeSocket } from '../../services/realtimeSocket';
import { User } from '../../types/chat';

export type ChatGameMode = 'saraha' | 'would_you_rather';

export interface SarahaAnswer {
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  text: string;
  likes: number;
  likedBy: string[];
  createdAt: number;
}

export interface SarahaRoundState {
  roundId: string;
  questionIndex: number;
  questionText: string;
  startedById: string;
  startedByName: string;
  startedAt: number;
  answers: SarahaAnswer[];
}

export interface WouldYouRatherDilemma {
  id: string;
  category: string;
  optionA: string;
  optionB: string;
}

export interface WouldYouRatherVote {
  choice: 'A' | 'B';
  name: string;
  votedAt: number;
}

export interface WouldYouRatherRoundState {
  roundId: string;
  dilemmaIndex: number;
  category: string;
  optionA: string;
  optionB: string;
  startedById: string;
  startedByName: string;
  startedAt: number;
  votes: Record<string, WouldYouRatherVote>;
}

export interface ChatGameSessionState {
  scopeId: string;
  activeMode: ChatGameMode | null;
  sarahaUsedIndices: number[];
  wyrUsedIndices: number[];
  saraha: SarahaRoundState | null;
  wouldYouRather: WouldYouRatherRoundState | null;
  updatedAt: number;
}

export const SARAHA_QUESTIONS: string[] = [
  'ما هي الصفة التي تحبها في نفسك أكثر من أي شيء آخر؟',
  'لو رجع بك الزمن 5 سنوات للخلف، ما القرار الذي ستغيره؟',
  'ما أجمل ذكرى جمعتك بصديق ولن تنساها أبداً؟',
  'ما الشيء الذي يجعلك تبتسم فوراً مهما كان يومك صعباً؟',
  'هل سبق وسامحت شخصاً رغم أنه أخطأ في حقك كثيراً؟ ولماذا؟',
  'ما الحلم الذي ما زلت تعمل على تحقيقه ولم تخبر به أحداً هنا؟',
  'ما أكثر موقف محرج مررت به وضحكت عليه لاحقاً؟',
  'من هو الشخص الذي تلجأ إليه دائماً عندما تضيق بك الدنيا؟',
  'هل تثق في الناس بسهولة أم تحتاج وقتاً طويلاً لتمنح ثقتك؟',
  'ما الموهبة الخفية التي تمتلكها ولا يعرفها أغلب أصدقائك؟',
  'لو حصلت على إجازة مدفوعة لمدة شهر في أي بلد، أين ستسافر؟',
  'ما العبارة أو النصيحة التي غيّرت نظرتك للحياة؟',
  'هل تعبّر عن مشاعرك بالكلام أم تحتفظ بها لنفسك غالباً؟',
  'ما أكثر شيء تفتقده من أيام الطفولة والمدرسة؟',
  'ما الصفة التي لا يمكنك تحملها أبداً في أي شخص تقابله؟',
  'لو بإمكانك قضاء يوم كامل مع شخصية تاريخية أو مشهورة، من تختار؟',
  'ما الإنجاز الصغير أو الكبير الذي تشعر بالفخر تجاهه هذا العام؟',
  'هل تفضل الجلوس مع نفسك في هدوء أم وسط تجمع صاخب من الأصدقاء؟',
  'ما الأغنية أو السورة التي تمنحك راحة نفسية فورية عند سماعها؟',
  'لو كتبت رسالة قصيرة لنفسك بعد 10 سنوات، ماذا ستكتب فيها؟',
  'ما أغرب أكلة جربتها وأعجبتك رغم توقعك العكس؟',
  'هل تؤمن بالصداقة الحقيقية عبر الإنترنت؟ وما تجربتك معها؟',
  'ما العادة اليومية التي تتمنى أن تكتسبها وتستمر عليها؟',
  'ما أكثر صفة يمدحها الناس فيك دائماً عند التعرف عليك؟',
  'لو امتلكت مصباحاً سحرياً بأمنية واحدة للناس جميعاً، ماذا ستتمنى؟',
  'ما اللحظة التي شعرت فيها بأنك تغيّرت ونضجت فعلاً؟',
];

export const WYR_DILEMMAS: WouldYouRatherDilemma[] = [
  { id: 'wyr_1', category: 'حياة', optionA: 'تعيش في مدينة ساحلية هادئة طوال حياتك', optionB: 'تعيش في عاصمة مزدحمة مليئة بالفرص والفعاليات' },
  { id: 'wyr_2', category: 'قوة خارقة', optionA: 'تمتلك القدرة على قراءة أفكار الآخرين', optionB: 'تمتلك القدرة على السفر عبر الزمن ليوم واحد فقط' },
  { id: 'wyr_3', category: 'مال ووقت', optionA: 'تحصل على مليون جنيه الآن فوراً', optionB: 'تحصل على راتب شهري ثابت ومضمون مدى الحياة دون عمل' },
  { id: 'wyr_4', category: 'صداقة', optionA: 'يكون لديك صديق واحد مخلص تثق به 100%', optionB: 'يكون لديك 20 صديقاً للمرح والخروجات لكن بحدود' },
  { id: 'wyr_5', category: 'طعام', optionA: 'تتناول أكلتك المفضلة فقط لمدة شهر كامل', optionB: 'تجرب كل يوم أكلة عشوائية جديدة من مطبخ عالمي مختلف' },
  { id: 'wyr_6', category: 'سفر', optionA: 'رحلة بحرية فاخرة لمدة أسبوعين حول المتوسط', optionB: 'مغامرة تخييم واستكشاف في الطبيعة والجبال' },
  { id: 'wyr_7', category: 'تقنية', optionA: 'تستغني عن الهاتف الذكي لمدة شهر مقابل مكافأة ضخمة', optionB: 'تحتفظ بهاتفك لكن تستخدمه ساعتين فقط يومياً مدى الحياة' },
  { id: 'wyr_8', category: 'روتين', optionA: 'تستيقظ في الخامسة فجراً نشيطاً كل يوم', optionB: 'تسهر حتى الفجر وتعمل ليلاً بأعلى تركيز' },
  { id: 'wyr_9', category: 'معرفة', optionA: 'تتكلم كل لغات العالم بطلاقة تامة', optionB: 'تعزف على كل الآلات الموسيقية باحتراف' },
  { id: 'wyr_10', category: 'مفاجآت', optionA: 'تعرف كل ما سيحدث لك في المستقبل بالتفصيل', optionB: 'تعيش كل يوم بمفاجآته دون أي علم مسبق' },
  { id: 'wyr_11', category: 'شهرة', optionA: 'تكون مشهوراً عالمياً ومحل أنظار الجميع', optionB: 'تكون ثرياً جداً لكن لا يعرفك أحد' },
  { id: 'wyr_12', category: 'شتاء أم صيف', optionA: 'شتاء بارد وممطر طوال السنة مع كوب ساخن', optionB: 'صيف مشمس ودافئ على شاطئ البحر طوال السنة' },
  { id: 'wyr_13', category: 'ذاكرة', optionA: 'تنسى كل الذكريات المؤلمة تماماً', optionB: 'لا تنسى أي لحظة جميلة عشتها ولو بتفصيلة صغيرة' },
  { id: 'wyr_14', category: 'عمل', optionA: 'تعمل من المنزل بمرونة كاملة وراتب جيد', optionB: 'تعمل في مقر فخم مع فريق رائع وراتب أعلى بنسبة 30%' },
  { id: 'wyr_15', category: 'مغامرة', optionA: 'القفز بالمظلة من طائرة مع مدرب محترف', optionB: 'الغوص وسط الشعاب المرجانية في أعماق البحر الأحمر' },
  { id: 'wyr_16', category: 'ذوق', optionA: 'قهوة ساخنة في هدوء الصباح الباكر', optionB: 'سهرة شاي ونقاش ممتع مع الأصدقاء عند الغروب' },
  { id: 'wyr_17', category: 'قدرات', optionA: 'تكتشف الكذب فوراً من نبرة صوت أي شخص', optionB: 'تجعل أي شخص يصدقك وتقنعه بسهولة دائماً' },
  { id: 'wyr_18', category: 'سيارات', optionA: 'سيارة رياضية فارهة تسوقها بنفسك', optionB: 'سيارة فاخرة مريحة بسائق خاص يوصلك أينما تشاء' },
  { id: 'wyr_19', category: 'هوايات', optionA: 'تقضي عطلة نهاية الأسبوع في قراءة رواية مشوقة', optionB: 'تقضيها في لعب التحديات والألعاب الجماعية أونلاين' },
  { id: 'wyr_20', category: 'قرار', optionA: 'تعتذر فوراً إذا أخطأت ولو كان الاعتذار صعباً', optionB: 'تصلح الخطأ بالأفعال دون أن تنطق كلمة اعتذار' },
  { id: 'wyr_21', category: 'تحدي', optionA: 'تمشي 10 كم يومياً بصحة ممتازة', optionB: 'تنقل أينما تريد مجاناً بالسيارة لكن تمارس الرياضة بصعوبة' },
  { id: 'wyr_22', category: 'أجواء', optionA: 'سهرة أفلام في المنزل مع فشار وعصائر', optionB: 'خروجة سينما ومطعم وسط أضواء المدينة' },
  { id: 'wyr_23', category: 'تواصل', optionA: 'رسائل نصية طويلة وعميقة', optionB: 'مكالمة صوتية سريعة تسمع فيها نبرة الصوت والضحكة' },
  { id: 'wyr_24', category: 'وقت', optionA: 'تضيف ساعتين إضافيتين لكل يوم للراحة والهوايات', optionB: 'تنام 4 ساعات فقط وتستيقظ بكامل طاقتك ونشاطك' },
];

const LOCAL_GAMES_PREFIX = 'shat_masr_chat_game_';
const localGameMemoryCache = new Map<string, ChatGameSessionState>();
const localGameListeners = new Map<string, Set<(s: ChatGameSessionState) => void>>();

function pickNextNonRepeatingIndex(total: number, used: number[], excludeIdx?: number): { index: number; nextUsed: number[] } {
  const safeUsed = Array.isArray(used) ? used.filter((n) => typeof n === 'number' && n >= 0 && n < total) : [];
  let candidates = Array.from({ length: total }, (_, i) => i).filter((i) => !safeUsed.includes(i));
  let resetUsed = safeUsed;
  if (candidates.length === 0) {
    candidates = Array.from({ length: total }, (_, i) => i).filter((i) => i !== excludeIdx);
    resetUsed = [];
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
  return {
    index: picked,
    nextUsed: [...resetUsed, picked],
  };
}

function defaultChatGameState(scopeId: string): ChatGameSessionState {
  return {
    scopeId,
    activeMode: null,
    sarahaUsedIndices: [],
    wyrUsedIndices: [],
    saraha: null,
    wouldYouRather: null,
    updatedAt: Date.now(),
  };
}

function mapDocToChatGameState(scopeId: string, raw: any): ChatGameSessionState {
  if (!raw || typeof raw !== 'object') return defaultChatGameState(scopeId);
  return {
    scopeId: String(raw.scopeId || scopeId),
    activeMode: raw.activeMode === 'saraha' || raw.activeMode === 'would_you_rather' ? raw.activeMode : null,
    sarahaUsedIndices: Array.isArray(raw.sarahaUsedIndices) ? raw.sarahaUsedIndices : [],
    wyrUsedIndices: Array.isArray(raw.wyrUsedIndices) ? raw.wyrUsedIndices : [],
    saraha: raw.saraha && typeof raw.saraha === 'object'
      ? {
          roundId: String(raw.saraha.roundId || ''),
          questionIndex: Number(raw.saraha.questionIndex) || 0,
          questionText: String(raw.saraha.questionText || ''),
          startedById: String(raw.saraha.startedById || ''),
          startedByName: String(raw.saraha.startedByName || 'عضو'),
          startedAt: Number(raw.saraha.startedAt) || Date.now(),
          answers: Array.isArray(raw.saraha.answers) ? raw.saraha.answers : [],
        }
      : null,
    wouldYouRather: raw.wouldYouRather && typeof raw.wouldYouRather === 'object'
      ? {
          roundId: String(raw.wouldYouRather.roundId || ''),
          dilemmaIndex: Number(raw.wouldYouRather.dilemmaIndex) || 0,
          category: String(raw.wouldYouRather.category || 'تحدي'),
          optionA: String(raw.wouldYouRather.optionA || ''),
          optionB: String(raw.wouldYouRather.optionB || ''),
          startedById: String(raw.wouldYouRather.startedById || ''),
          startedByName: String(raw.wouldYouRather.startedByName || 'عضو'),
          startedAt: Number(raw.wouldYouRather.startedAt) || Date.now(),
          votes: raw.wouldYouRather.votes && typeof raw.wouldYouRather.votes === 'object' ? raw.wouldYouRather.votes : {},
        }
      : null,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function readCachedChatGameState(scopeId: string): ChatGameSessionState {
  const mem = localGameMemoryCache.get(scopeId);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(`${LOCAL_GAMES_PREFIX}${scopeId}`);
    if (raw) {
      const parsed = mapDocToChatGameState(scopeId, JSON.parse(raw));
      localGameMemoryCache.set(scopeId, parsed);
      return parsed;
    }
  } catch {}
  return defaultChatGameState(scopeId);
}

function persistAndBroadcastChatGameState(scopeId: string, state: ChatGameSessionState, emitRemote: boolean = true) {
  localGameMemoryCache.set(scopeId, state);
  try {
    localStorage.setItem(`${LOCAL_GAMES_PREFIX}${scopeId}`, JSON.stringify(state));
  } catch {}
  localGameListeners.get(scopeId)?.forEach((cb) => {
    try {
      cb(state);
    } catch {}
  });
  if (emitRemote) {
    realtimeSocket.sendChatGameUpdate(scopeId, state);
    fetch(`/api/chat-games/${encodeURIComponent(scopeId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    }).catch(() => {});
  }
}

export function subscribeToChatGame(
  scopeId: string,
  onState: (state: ChatGameSessionState | null) => void
): () => void {
  if (!scopeId) {
    onState(null);
    return () => {};
  }

  let latestUpdatedAt = 0;
  const emitIfNewer = (nextState: ChatGameSessionState) => {
    if ((nextState.updatedAt || 0) >= latestUpdatedAt || latestUpdatedAt === 0) {
      latestUpdatedAt = nextState.updatedAt || Date.now();
      localGameMemoryCache.set(scopeId, nextState);
      try {
        localStorage.setItem(`${LOCAL_GAMES_PREFIX}${scopeId}`, JSON.stringify(nextState));
      } catch {}
      onState(nextState);
    }
  };

  if (!localGameListeners.has(scopeId)) {
    localGameListeners.set(scopeId, new Set());
  }
  const localCb = (s: ChatGameSessionState) => emitIfNewer(s);
  localGameListeners.get(scopeId)!.add(localCb);

  const initial = readCachedChatGameState(scopeId);
  emitIfNewer(initial);

  // Seed from Express REST store for instant state across refreshes
  fetch(`/api/chat-games/${encodeURIComponent(scopeId)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok && res.state) {
        emitIfNewer(mapDocToChatGameState(scopeId, res.state));
      }
    })
    .catch(() => {});

  // Real-time WebSocket updates (instant even if Firestore quota throttles)
  const unsubSocket = realtimeSocket.subscribeToChatGameUpdates(scopeId, (rawState) => {
    emitIfNewer(mapDocToChatGameState(scopeId, rawState));
  });

  // Live Firestore onSnapshot
  let unsubFs: (() => void) | null = null;
  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      unsubFs = onSnapshot(
        gameRef,
        (snap) => {
          if (!snap.exists()) return;
          emitIfNewer(mapDocToChatGameState(scopeId, snap.data()));
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `chat_games/${scopeId}`);
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `chat_games/${scopeId}`);
    }
  }

  return () => {
    localGameListeners.get(scopeId)?.delete(localCb);
    unsubSocket();
    if (unsubFs) unsubFs();
  };
}

export async function startOrNextSarahaRound(
  scopeId: string,
  starterUser: User
): Promise<SarahaRoundState | null> {
  if (!scopeId) return null;
  const now = Date.now();
  const buildNext = (current: ChatGameSessionState): { nextState: ChatGameSessionState; round: SarahaRoundState } => {
    const { index, nextUsed } = pickNextNonRepeatingIndex(
      SARAHA_QUESTIONS.length,
      current.sarahaUsedIndices,
      current.saraha?.questionIndex
    );
    const round: SarahaRoundState = {
      roundId: `saraha_${now}_${Math.random().toString(36).slice(2, 6)}`,
      questionIndex: index,
      questionText: SARAHA_QUESTIONS[index],
      startedById: starterUser.id,
      startedByName: starterUser.name || 'عضو شات مصر',
      startedAt: now,
      answers: [],
    };
    const nextState: ChatGameSessionState = {
      scopeId,
      activeMode: 'saraha',
      sarahaUsedIndices: nextUsed,
      wyrUsedIndices: current.wyrUsedIndices,
      saraha: round,
      wouldYouRather: current.wouldYouRather,
      updatedAt: now,
    };
    return { nextState, round };
  };

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      let chosenState: ChatGameSessionState | null = null;
      const round = await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        const current = snap.exists()
          ? mapDocToChatGameState(scopeId, snap.data())
          : readCachedChatGameState(scopeId);
        const built = buildNext(current);
        chosenState = built.nextState;
        tx.set(gameRef, built.nextState, { merge: true });
        return built.round;
      });
      if (chosenState) persistAndBroadcastChatGameState(scopeId, chosenState, true);
      return round;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/saraha_next`);
    }
  }

  const built = buildNext(readCachedChatGameState(scopeId));
  persistAndBroadcastChatGameState(scopeId, built.nextState, true);
  return built.round;
}

export async function submitSarahaAnswer(
  scopeId: string,
  user: User,
  text: string
): Promise<boolean> {
  const cleanText = text.trim();
  if (!scopeId || !cleanText) return false;
  const now = Date.now();
  const buildNext = (current: ChatGameSessionState): ChatGameSessionState => {
    let saraha = current.saraha;
    if (!saraha) {
      saraha = {
        roundId: `saraha_${now}`,
        questionIndex: 0,
        questionText: SARAHA_QUESTIONS[0],
        startedById: user.id,
        startedByName: user.name || 'عضو',
        startedAt: now,
        answers: [],
      };
    }
    const nextAnswer: SarahaAnswer = {
      id: `ans_${now}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      userName: user.name || 'عضو شات مصر',
      userAvatar: user.avatar || '',
      text: cleanText.slice(0, 400),
      likes: 0,
      likedBy: [],
      createdAt: now,
    };
    const updatedAnswers = [nextAnswer, ...(saraha.answers || [])].slice(0, 50);
    return {
      ...current,
      scopeId,
      activeMode: 'saraha',
      saraha: {
        ...saraha,
        answers: updatedAnswers,
      },
      updatedAt: now,
    };
  };

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      let chosenState: ChatGameSessionState | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        const current = snap.exists()
          ? mapDocToChatGameState(scopeId, snap.data())
          : readCachedChatGameState(scopeId);
        chosenState = buildNext(current);
        tx.set(gameRef, chosenState, { merge: true });
      });
      if (chosenState) persistAndBroadcastChatGameState(scopeId, chosenState, true);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/saraha_answer`);
    }
  }

  const next = buildNext(readCachedChatGameState(scopeId));
  persistAndBroadcastChatGameState(scopeId, next, true);
  return true;
}

export async function toggleSarahaAnswerLike(
  scopeId: string,
  answerId: string,
  userId: string
): Promise<void> {
  if (!scopeId || !answerId || !userId) return;
  const applyLike = (current: ChatGameSessionState): ChatGameSessionState | null => {
    if (!current.saraha) return null;
    const nextAnswers = current.saraha.answers.map((ans) => {
      if (ans.id !== answerId) return ans;
      const likedSet = new Set(Array.isArray(ans.likedBy) ? ans.likedBy : []);
      if (likedSet.has(userId)) likedSet.delete(userId);
      else likedSet.add(userId);
      const likedBy = Array.from(likedSet);
      return { ...ans, likedBy, likes: likedBy.length };
    });
    return {
      ...current,
      saraha: { ...current.saraha, answers: nextAnswers },
      updatedAt: Date.now(),
    };
  };

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      let chosenState: ChatGameSessionState | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        const current = snap.exists()
          ? mapDocToChatGameState(scopeId, snap.data())
          : readCachedChatGameState(scopeId);
        chosenState = applyLike(current);
        if (!chosenState) return;
        tx.set(gameRef, chosenState, { merge: true });
      });
      if (chosenState) persistAndBroadcastChatGameState(scopeId, chosenState, true);
      return;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/saraha_like`);
    }
  }

  const next = applyLike(readCachedChatGameState(scopeId));
  if (next) persistAndBroadcastChatGameState(scopeId, next, true);
}

export async function startOrNextWouldYouRatherRound(
  scopeId: string,
  starterUser: User
): Promise<WouldYouRatherRoundState | null> {
  if (!scopeId) return null;
  const now = Date.now();
  const buildNext = (
    current: ChatGameSessionState
  ): { nextState: ChatGameSessionState; round: WouldYouRatherRoundState } => {
    const { index, nextUsed } = pickNextNonRepeatingIndex(
      WYR_DILEMMAS.length,
      current.wyrUsedIndices,
      current.wouldYouRather?.dilemmaIndex
    );
    const dilemma = WYR_DILEMMAS[index];
    const round: WouldYouRatherRoundState = {
      roundId: `wyr_${now}_${Math.random().toString(36).slice(2, 6)}`,
      dilemmaIndex: index,
      category: dilemma.category,
      optionA: dilemma.optionA,
      optionB: dilemma.optionB,
      startedById: starterUser.id,
      startedByName: starterUser.name || 'عضو شات مصر',
      startedAt: now,
      votes: {},
    };
    const nextState: ChatGameSessionState = {
      scopeId,
      activeMode: 'would_you_rather',
      sarahaUsedIndices: current.sarahaUsedIndices,
      wyrUsedIndices: nextUsed,
      saraha: current.saraha,
      wouldYouRather: round,
      updatedAt: now,
    };
    return { nextState, round };
  };

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      let chosenState: ChatGameSessionState | null = null;
      const round = await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        const current = snap.exists()
          ? mapDocToChatGameState(scopeId, snap.data())
          : readCachedChatGameState(scopeId);
        const built = buildNext(current);
        chosenState = built.nextState;
        tx.set(gameRef, built.nextState, { merge: true });
        return built.round;
      });
      if (chosenState) persistAndBroadcastChatGameState(scopeId, chosenState, true);
      return round;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/wyr_next`);
    }
  }

  const built = buildNext(readCachedChatGameState(scopeId));
  persistAndBroadcastChatGameState(scopeId, built.nextState, true);
  return built.round;
}

export async function castWouldYouRatherVote(
  scopeId: string,
  user: User,
  choice: 'A' | 'B'
): Promise<boolean> {
  if (!scopeId || !user?.id) return false;
  const now = Date.now();
  const buildNext = (current: ChatGameSessionState): ChatGameSessionState => {
    let round = current.wouldYouRather;
    if (!round) {
      const d = WYR_DILEMMAS[0];
      round = {
        roundId: `wyr_${now}`,
        dilemmaIndex: 0,
        category: d.category,
        optionA: d.optionA,
        optionB: d.optionB,
        startedById: user.id,
        startedByName: user.name || 'عضو',
        startedAt: now,
        votes: {},
      };
    }
    const nextVotes = {
      ...(round.votes || {}),
      [user.id]: {
        choice,
        name: user.name || 'عضو',
        votedAt: now,
      },
    };
    return {
      ...current,
      scopeId,
      activeMode: 'would_you_rather',
      wouldYouRather: {
        ...round,
        votes: nextVotes,
      },
      updatedAt: now,
    };
  };

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      let chosenState: ChatGameSessionState | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        const current = snap.exists()
          ? mapDocToChatGameState(scopeId, snap.data())
          : readCachedChatGameState(scopeId);
        chosenState = buildNext(current);
        tx.set(gameRef, chosenState, { merge: true });
      });
      if (chosenState) persistAndBroadcastChatGameState(scopeId, chosenState, true);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/wyr_vote`);
    }
  }

  const next = buildNext(readCachedChatGameState(scopeId));
  persistAndBroadcastChatGameState(scopeId, next, true);
  return true;
}

export async function dismissActiveRoomChatGame(scopeId: string): Promise<void> {
  if (!scopeId) return;
  const current = readCachedChatGameState(scopeId);
  const dismissed: ChatGameSessionState = {
    ...current,
    activeMode: null,
    updatedAt: Date.now(),
  };
  persistAndBroadcastChatGameState(scopeId, dismissed, true);

  if (db) {
    const gameRef = doc(db, 'chat_games', scopeId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameRef);
        if (!snap.exists()) return;
        tx.set(
          gameRef,
          {
            activeMode: null,
            updatedAt: dismissed.updatedAt,
          },
          { merge: true }
        );
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_games/${scopeId}/dismiss`);
    }
  }
}
