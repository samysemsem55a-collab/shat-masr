import React, { useMemo, useState } from 'react';
import {
  Check,
  Heart,
  MessageSquareHeart,
  RefreshCw,
  Scale,
  Send,
  Share2,
  Users,
} from 'lucide-react';
import { User } from '../../types/chat';
import { sounds } from '../../utils/soundEffects';
import { toast } from '../../utils/appToast';
import {
  castWouldYouRatherVote,
  ChatGameMode,
  ChatGameSessionState,
  startOrNextSarahaRound,
  startOrNextWouldYouRatherRound,
  submitSarahaAnswer,
  toggleSarahaAnswerLike,
} from './chatGamesService';
import { useChatGameSubscription } from './useChatGamesHooks';

interface ChatGamesPanelProps {
  scopeId: string;
  mode: ChatGameMode;
  currentUser: User;
  externalState?: ChatGameSessionState | null;
  onPostToRoomChat?: (text: string) => void;
}

export const ChatGamesPanel: React.FC<ChatGamesPanelProps> = ({
  scopeId,
  mode,
  currentUser,
  externalState,
  onPostToRoomChat,
}) => {
  const [internalState, setInternalState] = useState<ChatGameSessionState | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useChatGameSubscription(
    scopeId,
    externalState === undefined,
    (next) => setInternalState(next)
  );

  const gameState = externalState !== undefined ? externalState : internalState;
  const saraha = gameState?.saraha || null;
  const wyr = gameState?.wouldYouRather || null;

  const wyrStats = useMemo(() => {
    const entries = Object.entries(wyr?.votes || {});
    let countA = 0;
    let countB = 0;
    const votersA: string[] = [];
    const votersB: string[] = [];
    entries.forEach(([, vote]) => {
      if (vote?.choice === 'A') {
        countA += 1;
        if (vote.name) votersA.push(vote.name);
      } else if (vote?.choice === 'B') {
        countB += 1;
        if (vote.name) votersB.push(vote.name);
      }
    });
    const total = countA + countB;
    const pctA = total > 0 ? Math.round((countA / total) * 100) : 0;
    const pctB = total > 0 ? Math.max(0, 100 - pctA) : 0;
    const myVote = wyr?.votes?.[currentUser.id]?.choice || null;
    return { countA, countB, total, pctA, pctB, votersA, votersB, myVote };
  }, [wyr?.votes, currentUser.id]);

  const handleNextSaraha = async () => {
    if (isBusy) return;
    setIsBusy(true);
    sounds.playMessageSent();
    try {
      const round = await startOrNextSarahaRound(scopeId, currentUser);
      if (round) {
        toast.success('تم طرح سؤال صراحة جديد للجميع 🎭');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitSaraha = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = answerText.trim();
    if (!clean || isBusy) return;
    setIsBusy(true);
    sounds.playMessageSent();
    try {
      const ok = await submitSarahaAnswer(scopeId, currentUser, clean);
      if (ok) {
        setAnswerText('');
        toast.success('تم نشر صراحتك للجميع ✨');
      } else {
        toast.error('تعذر نشر الإجابة، حاول مجدداً');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleNextWyr = async () => {
    if (isBusy) return;
    setIsBusy(true);
    sounds.playMessageSent();
    try {
      const round = await startOrNextWouldYouRatherRound(scopeId, currentUser);
      if (round) {
        toast.success('تم بدء تحدي لو خيروك الجديد ⚖️');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleVoteWyr = async (choice: 'A' | 'B') => {
    if (isBusy) return;
    setIsBusy(true);
    sounds.playCoinsReward();
    try {
      await castWouldYouRatherVote(scopeId, currentUser, choice);
    } finally {
      setIsBusy(false);
    }
  };

  if (mode === 'saraha') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4 text-right" dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 flex items-center justify-center shrink-0">
              <MessageSquareHeart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                لعبة الصراحة التفاعلية
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                سؤال متجدد للجميع · أجب بصراحة وتفاعل مع إجابات الأصدقاء مباشرة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onPostToRoomChat && saraha?.questionText && (
              <button
                type="button"
                onClick={() =>
                  onPostToRoomChat(`🎭 سؤال الصراحة الآن:\n"${saraha.questionText}"\nشاركنا إجابتك في لعبة الصراحة!`)
                }
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>نشر بالشات</span>
              </button>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={handleNextSaraha}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>{saraha ? 'سؤال جديد' : 'ابدأ سؤال الصراحة'}</span>
            </button>
          </div>
        </div>

        {!saraha ? (
          <div className="py-8 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-center space-y-3">
            <div className="text-3xl">🎭</div>
            <p className="text-sm font-black text-slate-800 dark:text-slate-100">
              جاهز لجولة صراحة حقيقية مع المتواجدين؟
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              اضغط على «ابدأ سؤال الصراحة» ليظهر سؤال جديد لجميع المتواجدين في نفس اللحظة.
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleNextSaraha}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm cursor-pointer transition active:scale-95"
            >
              اسحب أول سؤال الآن 🎭
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-br from-rose-50 via-amber-50/60 to-white dark:from-rose-950/50 dark:via-slate-900 dark:to-slate-900 border border-rose-200/90 dark:border-rose-800/70 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-300 font-bold">
                <span>سؤال الجولة · طرحه {saraha.startedByName}</span>
                <span className="tabular-nums">{saraha.answers.length} إجابة</span>
              </div>
              <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-relaxed">
                « {saraha.questionText} »
              </p>
            </div>

            <form onSubmit={handleSubmitSaraha} className="flex items-center gap-2">
              <input
                type="text"
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                maxLength={400}
                placeholder="اكتب إجابتك بصراحة هنا..."
                className="flex-1 min-w-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={!answerText.trim() || isBusy}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition whitespace-nowrap cursor-pointer disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                <span>إرسال</span>
              </button>
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {saraha.answers.length === 0 ? (
                <div className="py-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  كن أول من يجيب على هذا السؤال بصراحة! ✨
                </div>
              ) : (
                saraha.answers.map((ans) => {
                  const likedByMe = Array.isArray(ans.likedBy) && ans.likedBy.includes(currentUser.id);
                  return (
                    <div
                      key={ans.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-rose-100 dark:bg-rose-900/50 border border-rose-200 dark:border-rose-700 flex items-center justify-center text-xs font-black text-rose-700 dark:text-rose-200 shrink-0">
                          {ans.userAvatar ? (
                            <img
                              src={ans.userAvatar}
                              alt={ans.userName}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span>{(ans.userName || 'ع').charAt(0)}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                            {ans.userName}
                          </div>
                          <p className="text-xs sm:text-[13px] font-bold text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                            {ans.text}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          sounds.playCoinsReward();
                          toggleSarahaAnswerLike(scopeId, ans.id, currentUser.id);
                        }}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-black flex items-center gap-1 shrink-0 transition active:scale-90 cursor-pointer ${
                          likedByMe
                            ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-500'
                        }`}
                        title="إعجاب بالإجابة"
                      >
                        <Heart className={`w-3.5 h-3.5 ${likedByMe ? 'fill-rose-500 text-rose-500' : ''}`} />
                        <span className="tabular-nums">{ans.likes || 0}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#1E96E8] flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              لعبة لو خيروك (تصويت فوري)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              اختر أحد الخيارين وشاهد نسب تصويت جميع الأعضاء مباشرة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onPostToRoomChat && wyr?.optionA && (
            <button
              type="button"
              onClick={() =>
                onPostToRoomChat(
                  `⚖️ لو خيروك:\n1️⃣ ${wyr.optionA}\nأو\n2️⃣ ${wyr.optionB}\nصوّت الآن في ألعاب الغرفة!`
                )
              }
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>نشر بالشات</span>
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={handleNextWyr}
            className="px-3.5 py-2 rounded-xl bg-[#1E96E8] hover:bg-[#1982CC] text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
            <span>{wyr ? 'تحدي جديد' : 'ابدأ لو خيروك'}</span>
          </button>
        </div>
      </div>

      {!wyr ? (
        <div className="py-8 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-center space-y-3">
          <div className="text-3xl">⚖️</div>
          <p className="text-sm font-black text-slate-800 dark:text-slate-100">
            هل أنت مستعد لاختيارات صعبة وممتعة؟
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            اضغط على «ابدأ لو خيروك» ليظهر الاختياران فوراً ويتنافس الجميع على التصويت.
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleNextWyr}
            className="px-5 py-2.5 rounded-xl bg-[#1E96E8] hover:bg-[#1982CC] text-white text-xs font-black shadow-sm cursor-pointer transition active:scale-95"
          >
            ابدأ أول تحدي الآن ⚖️
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <span>تصنيف: {wyr.category} · بدأه {wyr.startedByName}</span>
            <span className="flex items-center gap-1 text-slate-700 dark:text-slate-200 font-black tabular-nums">
              <Users className="w-3.5 h-3.5 text-[#1E96E8]" />
              <span>{wyrStats.total} صوت</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Option A */}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleVoteWyr('A')}
              className={`relative overflow-hidden rounded-2xl border-2 p-4 text-right transition-all active:scale-[0.99] cursor-pointer space-y-2.5 ${
                wyrStats.myVote === 'A'
                  ? 'border-[#1E96E8] bg-sky-50/90 dark:bg-sky-950/60 shadow-md'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-sky-300'
              }`}
            >
              <div
                aria-hidden="true"
                className="absolute inset-y-0 right-0 bg-sky-500/12 transition-all duration-300 pointer-events-none"
                style={{ width: `${wyrStats.total > 0 ? wyrStats.pctA : 0}%` }}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#1565C0] dark:text-sky-300">
                  الخيار الأول (أ)
                </span>
                {wyrStats.myVote === 'A' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1E96E8] text-white text-[10px] font-black">
                    <Check className="w-3 h-3" />
                    <span>اختيارك</span>
                  </span>
                )}
              </div>
              <p className="relative z-10 text-sm font-black text-slate-900 dark:text-white leading-snug">
                {wyr.optionA}
              </p>
              <div className="relative z-10 flex items-center justify-between text-xs font-black text-slate-700 dark:text-slate-200 pt-1 tabular-nums">
                <span>{wyrStats.pctA}%</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {wyrStats.countA} مصوت
                </span>
              </div>
            </button>

            {/* Option B */}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleVoteWyr('B')}
              className={`relative overflow-hidden rounded-2xl border-2 p-4 text-right transition-all active:scale-[0.99] cursor-pointer space-y-2.5 ${
                wyrStats.myVote === 'B'
                  ? 'border-amber-500 bg-amber-50/90 dark:bg-amber-950/50 shadow-md'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-amber-300'
              }`}
            >
              <div
                aria-hidden="true"
                className="absolute inset-y-0 right-0 bg-amber-500/15 transition-all duration-300 pointer-events-none"
                style={{ width: `${wyrStats.total > 0 ? wyrStats.pctB : 0}%` }}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-700 dark:text-amber-300">
                  الخيار الثاني (ب)
                </span>
                {wyrStats.myVote === 'B' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-black">
                    <Check className="w-3 h-3" />
                    <span>اختيارك</span>
                  </span>
                )}
              </div>
              <p className="relative z-10 text-sm font-black text-slate-900 dark:text-white leading-snug">
                {wyr.optionB}
              </p>
              <div className="relative z-10 flex items-center justify-between text-xs font-black text-slate-700 dark:text-slate-200 pt-1 tabular-nums">
                <span>{wyrStats.pctB}%</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {wyrStats.countB} مصوت
                </span>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
