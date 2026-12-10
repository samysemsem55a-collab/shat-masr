import React, { useState } from 'react';
import { X, CheckCircle2, User as UserIcon } from 'lucide-react';
import { User } from '../types/chat';
import { signInWithGoogle, syncUserProfileToFirebase } from '../services/firebase';
import { getDefaultAvatarForGender, isLegacyDicebearAvatar } from '../data/seedData';
import officialBrandIcon from '../assets/images/shat_masr_official_icon.png';

interface WelcomeScreenProps {
  currentUser: User;
  onEnterApp: (user: User) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  currentUser,
  onEnterApp,
}) => {
  const [entering, setEntering] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Guest Form Modal State (Name + Gender + Age required before entering)
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const [guestName, setGuestName] = useState<string>(() => {
    const existing = (currentUser.name || '').trim();
    if (!existing || existing.startsWith('زائر_') || existing === 'ضيف عربي') return '';
    return existing;
  });
  const [guestGender, setGuestGender] = useState<'male' | 'female' | ''>(() =>
    currentUser.gender === 'male' || currentUser.gender === 'female' ? currentUser.gender : ''
  );
  const [guestAge, setGuestAge] = useState<string>(() =>
    typeof currentUser.age === 'number' && currentUser.age >= 13 && currentUser.age <= 99
      ? String(currentUser.age)
      : ''
  );
  const [guestFormError, setGuestFormError] = useState<string | null>(null);

  const trimmedGuestName = guestName.trim();
  const parsedGuestAge = guestAge.trim() === '' ? NaN : parseInt(guestAge.trim(), 10);
  const isGuestNameValid = trimmedGuestName.length >= 2;
  const isGuestGenderValid = guestGender === 'male' || guestGender === 'female';
  const isGuestAgeValid = !isNaN(parsedGuestAge) && parsedGuestAge >= 13 && parsedGuestAge <= 99;
  const isGuestFormValid = isGuestNameValid && isGuestGenderValid && isGuestAgeValid;

  const handleOpenGuestModal = () => {
    if (entering || googleLoading) return;
    setGuestFormError(null);
    setErrorMsg(null);
    setIsGuestModalOpen(true);
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGuestFormValid) {
      setGuestFormError('يرجى كتابة الاسم واختيار النوع وتحديد السن (من 13 إلى 99) أولاً.');
      return;
    }
    if (entering || googleLoading) return;
    setEntering(true);
    setGuestFormError(null);

    try {
      let memberId =
        currentUser.id && currentUser.id !== 'usr_me' && !currentUser.id.startsWith('guest_')
          ? currentUser.id
          : localStorage.getItem('arab_chat_userId') || '';

      if (!memberId || memberId.startsWith('guest_')) {
        memberId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      }

      const suffix = memberId.slice(-4).toLowerCase();
      const genderAvatar = getDefaultAvatarForGender(
        guestGender === 'female' ? 'female' : 'male',
        memberId
      );

      const nextUser: User = {
        ...currentUser,
        id: memberId,
        name: trimmedGuestName,
        username: `egy_${suffix}`,
        gender: guestGender as 'male' | 'female',
        age: parsedGuestAge,
        avatar:
          currentUser.avatar && !isLegacyDicebearAvatar(currentUser.avatar)
            ? currentUser.avatar
            : genderAvatar,
        bio: `عضو في مجتمع شات مصر • ${parsedGuestAge} سنة 🇪🇬`,
        country: currentUser.country || 'مصر',
        countryFlag: currentUser.countryFlag || '🇪🇬',
        role: 'guest',
        authProvider: 'guest',
        isGuest: true,
        isOnline: true,
        status: 'online',
      };

      localStorage.setItem('arab_chat_userId', memberId);
      localStorage.setItem('shat_masr_has_entered', 'true');
      localStorage.setItem('arab_chat_user', JSON.stringify(nextUser));

      syncUserProfileToFirebase(nextUser).catch(() => {});
      setIsGuestModalOpen(false);
      onEnterApp(nextUser);
    } finally {
      setEntering(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (entering || googleLoading) return;
    setGoogleLoading(true);
    setErrorMsg(null);
    try {
      const result = await signInWithGoogle(currentUser);
      if (result.success && result.user) {
        localStorage.setItem('shat_masr_has_entered', 'true');
        localStorage.setItem('arab_chat_user', JSON.stringify(result.user));
        syncUserProfileToFirebase(result.user).catch(() => {});
        onEnterApp(result.user);
      } else {
        setErrorMsg(result.error || 'تعذر تسجيل الدخول بحساب Google.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : null;
      setErrorMsg(message || 'حدث خطأ أثناء تسجيل الدخول.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      lang="ar"
      className="relative min-h-[100dvh] w-full overflow-x-hidden overflow-y-auto flex flex-col justify-between text-[#231B12] select-none bg-[#E7DEC8]"
    >
      {/* Bright Daylight Nile Backdrop Layer */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center scale-[1.03] brightness-110 contrast-95 saturate-110"
        style={{ backgroundImage: "url('/assets/wallpapers/nature_nile_sunset.jpg')" }}
      />

      {/* Harmonious Golden Daylight Sky + Sunlit Nile Haze */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#CFDFED]/92 via-[#EFE8D6]/62 via-45% to-[#D8C5A0]/58"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[55%] bg-[radial-gradient(ellipse_at_top,rgba(255,250,234,0.88)_0%,rgba(247,237,211,0.45)_52%,rgba(247,237,211,0)_85%)]"
      />

      {/* Sunlit Giza Pyramids, Palm Banks, White-Sailed Nile Feluccas & Calm River */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <linearGradient id="dayPyramidsMain" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D8B685" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#B8905E" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="dayPyramidsShade" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#A98253" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#8B663D" stopOpacity="0.92" />
          </linearGradient>
          <linearGradient id="dayNileWater" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E9DEC8" stopOpacity="0.82" />
            <stop offset="48%" stopColor="#C8C4B4" stopOpacity="0.86" />
            <stop offset="100%" stopColor="#8E8774" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id="bankSand" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C7A473" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#8A673D" stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Soft Desert Haze Band */}
        <rect x="0" y="315" width="1200" height="75" fill="#EDE1CA" opacity="0.52" />

        {/* Far-bank Pyramids of Giza */}
        <polygon points="390,348 535,205 680,348" fill="url(#dayPyramidsMain)" />
        <polygon points="535,205 680,348 592,348" fill="url(#dayPyramidsShade)" />
        <polygon points="275,348 395,240 515,348" fill="url(#dayPyramidsMain)" opacity="0.92" />
        <polygon points="395,240 515,348 440,348" fill="url(#dayPyramidsShade)" opacity="0.85" />
        <polygon points="620,348 708,266 796,348" fill="url(#dayPyramidsMain)" opacity="0.88" />

        {/* Distant Nile Riverbanks & Greenery */}
        <path d="M0,345 Q280,334 600,346 T1200,342 L1200,372 L0,372 Z" fill="#6F7A4D" opacity="0.72" />
        <ellipse cx="145" cy="340" rx="85" ry="18" fill="#5D6B3E" opacity="0.72" />
        <ellipse cx="1055" cy="336" rx="95" ry="20" fill="#5D6B3E" opacity="0.72" />

        {/* Nile River Surface & Ripples */}
        <rect x="0" y="365" width="1200" height="355" fill="url(#dayNileWater)" />
        <line x1="120" y1="430" x2="420" y2="430" stroke="#FFF9EC" strokeWidth="2" opacity="0.42" />
        <line x1="680" y1="465" x2="1040" y2="465" stroke="#FFF9EC" strokeWidth="2" opacity="0.38" />
        <line x1="280" y1="518" x2="880" y2="518" stroke="#FFF9EC" strokeWidth="2.5" opacity="0.35" />

        {/* Left Felucca Sailboat */}
        <g transform="translate(155,346)">
          <path d="M0,74 L92,74 L76,88 L14,88 Z" fill="#5C442E" />
          <path d="M44,8 L88,70 L44,70 Z" fill="#FAF6EB" opacity="0.96" />
          <path d="M44,12 L16,66 L44,66 Z" fill="#EDE4D0" opacity="0.9" />
          <line x1="44" y1="6" x2="44" y2="76" stroke="#4D3724" strokeWidth="2.5" />
        </g>

        {/* Right Felucca Sailboat */}
        <g transform="translate(955,340)">
          <path d="M0,76 L96,76 L80,90 L16,90 Z" fill="#5C442E" />
          <path d="M50,4 L10,70 L50,70 Z" fill="#FAF6EB" opacity="0.96" />
          <path d="M50,10 L78,66 L50,66 Z" fill="#EDE4D0" opacity="0.9" />
          <line x1="50" y1="2" x2="50" y2="78" stroke="#4D3724" strokeWidth="2.5" />
        </g>

        {/* Foreground Sandy Nile Banks */}
        <path d="M0,635 Q180,655 340,720 L0,720 Z" fill="url(#bankSand)" opacity="0.9" />
        <path d="M1200,645 Q1020,665 860,720 L1200,720 Z" fill="url(#bankSand)" opacity="0.9" />
      </svg>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-md sm:max-w-lg mx-auto flex-1 flex flex-col items-center justify-between px-4 sm:px-6 pt-6 sm:pt-9 pb-6 sm:pb-8 text-center">
        {/* Upper Section: Centered Official Logo + 3D Metallic Gold Title + Clear Intro Copy */}
        <div className="flex flex-col items-center space-y-2.5 mt-1">
          <div className="w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center drop-shadow-[0_12px_24px_rgba(68,45,10,0.28)]">
            <img
              src={officialBrandIcon}
              alt="شعار شات مصر الرسمي"
              className="w-full h-full object-contain"
            />
          </div>

          <h1
            className="text-[44px] sm:text-5xl font-black leading-tight tracking-tight bg-gradient-to-b from-[#FFE684] via-[#F2B729] to-[#C27B0F] bg-clip-text text-transparent"
            style={{
              WebkitTextStroke: '1px rgba(133, 82, 10, 0.35)',
              filter: 'drop-shadow(0 3px 6px rgba(95, 58, 8, 0.34))',
            }}
          >
            شات مصر
          </h1>

          <p className="text-[13.5px] sm:text-[15.5px] font-black text-[#261D13] leading-relaxed max-w-sm px-1 [text-shadow:0_1px_10px_rgba(255,252,244,0.95)]">
            شات مصر هو مجتمع دردشة مصري يجمع أصدقاء من كل المحافظات في مكان واحد آمن وسريع • تواصل صوتي وكتابي مباشر، غرف دردشة جماعية، فعاليات وألعاب لودو حية طوال اليوم
          </p>
        </div>

        {/* Middle Section: 3 Warm Ivory Cream-Gold Floating Feature Cards */}
        <div className="w-full max-w-[235px] sm:max-w-[260px] mx-auto flex flex-col items-stretch justify-center gap-2.5 my-4">
          {['دردشة فورية', 'غرف صوتية', 'سريع وآمن'].map((feature) => (
            <div
              key={feature}
              className="w-full px-4 py-2.5 rounded-2xl bg-[#F9F4E8]/88 backdrop-blur-sm border border-[#C79A3B]/65 text-[15px] sm:text-base font-black text-[#251C12] tracking-tight text-center shadow-[0_6px_16px_rgba(68,45,10,0.16)]"
            >
              {feature}
            </div>
          ))}
        </div>

        {/* Bottom Section: Metallic Gold Guest Entry + Frosted Cream Google Sign-In */}
        <div className="w-full space-y-2.5 mb-1">
          {errorMsg && (
            <div className="p-2.5 rounded-2xl bg-amber-950/90 border border-amber-400/60 text-amber-100 text-xs font-bold shadow-md">
              🛡️ {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenGuestModal}
            disabled={entering || googleLoading}
            className="w-full py-3.5 sm:py-4 px-6 rounded-2xl bg-gradient-to-b from-[#FFE07A] via-[#F2B729] to-[#CE8814] hover:from-[#FFE898] hover:to-[#DC961D] text-[#241502] font-black text-lg sm:text-xl shadow-[0_8px_22px_rgba(145,92,12,0.35)] border border-[#FFF5C8] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            الدخول كزائر
          </button>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={entering || googleLoading}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#F8F3E7]/90 hover:bg-[#FCF9F1] border border-[#D4C29F] backdrop-blur-sm text-[#241B12] text-sm sm:text-base font-black flex items-center justify-center gap-2.5 shadow-[0_6px_16px_rgba(60,42,18,0.16)] active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>{googleLoading ? 'جاري تسجيل الدخول...' : 'أو تسجيل الدخول بحساب Google'}</span>
          </button>
        </div>
      </div>

      {/* Clear Guest Login Form Modal (Name + Gender + Age Required) */}
      {isGuestModalOpen && (
        <div
          dir="rtl"
          onClick={() => setIsGuestModalOpen(false)}
          className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="auth-modal-float-motion relative w-full max-w-md rounded-3xl bg-gradient-to-b from-white via-[#FFFEFA] to-[#FFF9EE] text-slate-900 border border-amber-200/80 shadow-[0_24px_60px_-14px_rgba(15,23,42,0.55)] overflow-hidden p-5 sm:p-6 text-right space-y-4"
          >
            <div className="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 overflow-hidden">
              <div className="auth-ambient-sweep h-full w-1/2 bg-gradient-to-r from-transparent via-white/85 to-transparent" />
            </div>
            <button
              type="button"
              onClick={() => setIsGuestModalOpen(false)}
              aria-label="إغلاق"
              className="absolute top-4 left-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 pt-1">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 shadow-xs">
                <img src={officialBrandIcon} alt="شات مصر" className="w-9 h-9 object-contain" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900">الدخول كزائر إلى شات مصر</h2>
                <p className="text-xs text-slate-500 font-semibold">أدخل اسمك ونوعك وسنّك للدخول المباشر</p>
              </div>
            </div>

            {guestFormError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                ⚠️ {guestFormError}
              </div>
            )}

            <form onSubmit={handleGuestSubmit} autoComplete="off" className="space-y-3.5">
              <div>
                <label className="text-xs font-black text-slate-800 block mb-1.5">
                  الاسم <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  name="shat_guest_nickname"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-form-type="other"
                  maxLength={24}
                  placeholder="اكتب اسمك كما سيظهر في الشات..."
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-bold placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-slate-800 block mb-1.5">
                    النوع <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGuestGender('male')}
                      className={`py-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                        guestGender === 'male'
                          ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      ذكر 👨
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuestGender('female')}
                      className={`py-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                        guestGender === 'female'
                          ? 'bg-purple-600 border-purple-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      أنثى 👩
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-black text-slate-800 block mb-1.5">
                    السن <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    name="shat_guest_age"
                    autoComplete="off"
                    data-lpignore="true"
                    min={13}
                    max={99}
                    placeholder="مثال: 24"
                    value={guestAge}
                    onChange={(e) => setGuestAge(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-bold placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors"
                  />
                </div>
              </div>

              {!isGuestFormValid && (
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>يُرجى إدخال الاسم واختيار النوع والسن (13–99) لتفعيل زر الدخول</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!isGuestFormValid || entering}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#F9D678] via-[#EAB338] to-[#C98515] hover:from-[#FDE08D] hover:to-[#D8931E] disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-[#2A1700] font-black text-sm shadow-md disabled:shadow-none active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{entering ? 'جاري الدخول...' : 'دخول إلى شات مصر 🚀'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
