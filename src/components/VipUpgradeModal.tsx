import React, { useState, useRef } from 'react';
import {
  X,
  Crown,
  Sparkles,
  Check,
  QrCode,
  ShieldCheck,
  AlertCircle,
  Clock,
  Hourglass,
  ArrowRight,
  Upload,
  Image as ImageIcon,
  Tag
} from 'lucide-react';
import { User, VipTier } from '../types/chat';
import { VIP_TIERS, isUserAdminOrOwner } from '../data/seedData';
import { sounds } from '../utils/soundEffects';
import { submitPaymentRequest } from '../services/firebase';
import { maskPhone } from '../utils/maskData';
import { formatArabicDate, getVipDurationInfo } from '../utils/dateFormat';
import { AvatarWithFrame } from './AvatarWithFrame';
import { getRankDisplayMeta } from '../utils/userRanks';
import { compressImageFile } from '../utils/imageCompression';
import { OfferType, getOfferPricing, RANK_LIMITS } from '../utils/rankLimits';

interface VipUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onUpgradeTier?: (tier: VipTier) => void;
  onOpenWallet?: () => void;
}

const OFFER_TABS: { id: OfferType; label: string; badge: string }[] = [
  { id: 'standard', label: 'عادي (30 يوم)', badge: 'الشهري' },
  { id: 'early_renewal', label: 'تجديد مبكر (-20%)', badge: 'وفر 20%' },
  { id: 'three_months', label: 'باقة 3 شهور', badge: 'شهر مجاناً' },
  { id: 'upgrade_diff', label: 'ترقية بفرق السعر', badge: 'ترقية ذكية' },
];

export const VipUpgradeModal: React.FC<VipUpgradeModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const [selectedTier, setSelectedTier] = useState<VipTier>(VIP_TIERS[0]);
  const [selectedOffer, setSelectedOffer] = useState<OfferType>('standard');
  const [step, setStep] = useState<'select' | 'payment_form' | 'success'>('select');
  const [paymentMethod, setPaymentMethod] = useState<'instapay' | 'vodafone_cash'>('instapay');
  const [senderPhone, setSenderPhone] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [screenshotUrl, setScreenshotUrl] = useState<string>('');
  const [isUploadingScreenshot, setIsUploadingScreenshot] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);
  const [submittedAmount, setSubmittedAmount] = useState<number>(0);
  const [submittedDurationDays, setSubmittedDurationDays] = useState<number>(30);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen || isUserAdminOrOwner(currentUser)) return null;

  const vipInfo = getVipDurationInfo(currentUser);
  const activePricing = getOfferPricing(selectedTier.id, selectedOffer, currentUser);

  const handleStartPayment = (tier: VipTier) => {
    const pricing = getOfferPricing(tier.id, selectedOffer, currentUser);
    if (!pricing.eligible && selectedOffer === 'upgrade_diff') {
      setSelectedOffer('standard');
    }
    setSelectedTier(tier);
    setFormError(null);
    setStep('payment_form');
  };

  const handleScreenshotSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setIsUploadingScreenshot(true);
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1000, maxHeight: 1000, initialQuality: 0.78 });
      setScreenshotUrl(compressed);
    } catch {
      setFormError('تعذر معالجة صورة الإيصال، يرجى اختيار صورة صالحة.');
    } finally {
      setIsUploadingScreenshot(false);
    }
  };

  const handleSubmitVipRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanedAccount = senderPhone.trim();
    const cleanedRef = transactionRef.trim();
    const cleanedName = senderName.trim();

    if (!cleanedAccount) {
      setFormError('يرجى إدخال رقم المحفظة أو الحساب المُحَوّل منه.');
      return;
    }
    if (!cleanedRef) {
      setFormError('يرجى إدخال رقم مرجع التحويل (Transaction Reference).');
      return;
    }
    if (!screenshotUrl) {
      setFormError('يرجى رفع صورة إيصال التحويل (سكرين شوت) للمراجعة.');
      return;
    }

    const pricing = getOfferPricing(selectedTier.id, selectedOffer, currentUser);
    const finalPrice = pricing.eligible ? pricing.priceEgp : selectedTier.priceEgp;
    const finalDays = pricing.eligible ? pricing.durationDays : 30;

    setIsSubmitting(true);
    try {
      const methodLabel = paymentMethod === 'instapay' ? 'InstaPay' : 'محفظة إلكترونية';
      const res = await submitPaymentRequest({
        userId: currentUser.id,
        userName: currentUser.name || 'عضو شات مصر',
        type: 'vip',
        itemName: `${selectedTier.name} (${pricing.label})`,
        vipTierId: selectedTier.id,
        coinsAmount: selectedTier.coinsBonus,
        amountEgp: finalPrice,
        durationDays: finalDays,
        offerType: selectedOffer,
        paymentMethod,
        senderAccountOrPhone: cleanedAccount,
        transactionRef: cleanedRef,
        screenshotUrl,
        ...(cleanedName ? { senderName: cleanedName } : {}),
        note: `طلب ${pricing.label} (${finalDays} يوم) إلى ${selectedTier.name} عبر ${methodLabel} - مرجع: ${cleanedRef}`
      });

      if (res.duplicate) {
        setFormError('تم تسجيل هذا الطلب للتو، يرجى الانتظار قليلاً.');
        return;
      }

      sounds.playCoinsReward();
      setSubmittedOrderId(res.orderId);
      setSubmittedAmount(finalPrice);
      setSubmittedDurationDays(finalDays);
      setStep('success');
    } catch (err) {
      console.error('VIP request submission error:', err);
      setFormError('حدث خطأ أثناء إرسال الطلب. يرجى المحاولة مجدداً أو التحقق من الاتصال.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl bg-white border border-slate-200 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh] text-[#1E293B]"
      >
        {/* Modal Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/80 dark:bg-white/15 border border-purple-200/80 dark:border-white/25 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0 shadow-2xs backdrop-blur-xs">
              <Crown className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#2A1747] dark:text-amber-50 flex items-center gap-1.5">
                <span>ترقية الرتب وعضويات VIP</span>
                <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-300" />
              </h3>
              <p className="text-xs text-purple-800/80 dark:text-amber-200/80 font-medium">5 رتب واضحة • تفعيل بعد مراجعة المالك لإيصال التحويل</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 border border-purple-200/80 dark:border-white/25 flex items-center justify-center transition-colors cursor-pointer backdrop-blur-xs"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1 bg-[#F8FAFC]">
          {/* Current rank & expiry info */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 text-xs shadow-2xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AvatarWithFrame user={currentUser} size="sm" />
                <span className="text-slate-600 font-bold">رتبتك الحالية:</span>
              </div>
              <span className="font-black text-purple-700 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-50 border border-purple-200 shrink-0">
                <Crown className="w-3.5 h-3.5 text-purple-600" />
                <span>{currentUser.vipBadge || getRankDisplayMeta(currentUser.role, currentUser.vipBadge).label || 'زائر'}</span>
              </span>
            </div>
            {vipInfo.isVipTier && !vipInfo.isPermanent && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                <span className={`font-black ${vipInfo.remainingDays <= 3 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {vipInfo.remainingLabel}
                </span>
                {vipInfo.expiresAt && (
                  <span className="text-slate-500 font-bold">تنتهي في: {formatArabicDate(vipInfo.expiresAt)}</span>
                )}
              </div>
            )}
          </div>

          {/* STEP 1: SELECT TIER & OFFER */}
          {step === 'select' && (
            <div className="space-y-4">
              {/* Free Guest Tier Card (Rank #1 of 5) */}
              <div className="p-3 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-800">1️⃣ زائر (الرتبة المجانية)</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-slate-300 font-black text-slate-600">0 ج.م</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">{RANK_LIMITS.guest.perksSummary.join(' • ')}</p>
                </div>
              </div>

              {/* Offers Selector Tabs */}
              <div className="bg-white border border-purple-200 rounded-2xl p-3 space-y-2 shadow-2xs">
                <div className="flex items-center gap-1.5 text-xs font-black text-purple-900">
                  <Tag className="w-4 h-4 text-purple-600" />
                  <span>اختر العرض المناسب (تنتهي الرتبة بعد المدة وتعود إلى زائر مع الاحتفاظ بالكوينز):</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {OFFER_TABS.map((tab) => {
                    const isActive = selectedOffer === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedOffer(tab.id)}
                        className={`p-2 rounded-xl border text-right transition cursor-pointer ${
                          isActive
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-purple-300'
                        }`}
                      >
                        <span className="text-[11px] font-black block leading-tight">{tab.label}</span>
                        <span className={`text-[9.5px] font-bold ${isActive ? 'text-amber-200' : 'text-emerald-700'}`}>
                          {tab.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Paid Ranks Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {VIP_TIERS.map((tier) => {
                  const isSelected = selectedTier.id === tier.id;
                  const isDiamond = tier.id === 'vip_diamond';
                  const tierRankMeta = getRankDisplayMeta(tier.id, tier.badge);
                  const pricing = getOfferPricing(tier.id, selectedOffer, currentUser);
                  const displayPrice = pricing.eligible ? pricing.priceEgp : tier.priceEgp;
                  const displayDays = pricing.eligible ? pricing.durationDays : 30;
                  const previewUser: User = {
                    ...currentUser,
                    role: tier.id as User['role'],
                    vipBadge: tier.badge,
                  };
                  return (
                    <div
                      key={tier.id}
                      onClick={() => setSelectedTier(tier)}
                      className={`relative p-4 rounded-2xl border cursor-pointer transition-all bg-white ${
                        isSelected
                          ? 'border-purple-600 ring-2 ring-purple-500/20 shadow-md'
                          : 'border-slate-200 hover:border-emerald-400 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2.5 gap-2">
                        <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-black border ${tierRankMeta.badgeClass}`}>
                          {tier.badge}
                        </span>
                        <div className="text-left">
                          <span className="text-xs font-black text-emerald-700 tabular-nums">
                            {displayPrice} ج.م
                          </span>
                          {displayPrice !== tier.priceEgp && selectedOffer !== 'three_months' && (
                            <span className="text-[10px] text-slate-400 line-through mr-1">{tier.priceEgp}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 mb-3">
                        <div className="shrink-0 flex flex-col items-center justify-center">
                          <AvatarWithFrame user={previewUser} size="lg" />
                        </div>

                        <div className="min-w-0 flex-1 text-right">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <h4 className={`text-sm font-black ${tierRankMeta.nameFontClass} ${tierRankMeta.nameColorClass}`}>{tier.name}</h4>
                            <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                              {displayDays} يوماً
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{tier.tagline}</p>
                        </div>
                      </div>

                      <ul className="space-y-1.5 mb-4">
                        {tier.perks.map((perk, pIdx) => (
                          <li key={pIdx} className="text-[11px] text-slate-700 flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>

                      {!pricing.eligible && selectedOffer === 'upgrade_diff' ? (
                        <div className="text-[10.5px] font-bold text-slate-500 bg-slate-100 rounded-xl p-2 text-center">
                          {pricing.reason}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartPayment(tier);
                          }}
                          className={`w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all text-white cursor-pointer ${
                            isDiamond
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500'
                              : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5" />
                          <span>اشترك الآن ({displayPrice} ج.م)</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: PAYMENT FORM WITH REQUIRED TRANSACTION REF + RECEIPT SCREENSHOT */}
          {step === 'payment_form' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setStep('select')}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#1E293B] transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>الرجوع لاختيار الرتبة والعرض</span>
              </button>

              {/* Selected Tier Summary */}
              <div className="p-3.5 rounded-2xl bg-white border border-purple-200 flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="shrink-0">
                    <AvatarWithFrame
                      user={{
                        ...currentUser,
                        role: selectedTier.id as User['role'],
                        vipBadge: selectedTier.badge,
                      }}
                      size="md"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10.5px] text-purple-600 font-bold block">{activePricing.label}</span>
                    <span className="text-sm font-black text-[#1E293B] truncate block">{selectedTier.name} (+{selectedTier.coinsBonus.toLocaleString()} كوينز)</span>
                    <span className="text-[10.5px] text-indigo-700 font-bold block mt-0.5">
                      المدة: {activePricing.eligible ? activePricing.durationDays : 30} يوماً
                    </span>
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <span className="text-base font-black text-emerald-700">{activePricing.eligible ? activePricing.priceEgp : selectedTier.priceEgp} ج.م</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2 shadow-2xs">
                <div className="flex items-center gap-1.5 text-xs font-black text-[#1E293B]">
                  <QrCode className="w-4 h-4 text-purple-600" />
                  <span>التحويل اليدوي الآمن</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed bg-[#F8FAFC] p-2.5 rounded-xl border border-slate-200">
                  قم بالتحويل عبر InstaPay أو المحفظة الإلكترونية، ثم أرفق <strong>رقم المرجع وصورة إيصال التحويل</strong> ليراجعها المالك ويفعّل رتبتك فوراً.
                </p>
              </div>

              {/* Payment Confirmation Form */}
              <form onSubmit={handleSubmitVipRequest} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-2xs">
                {formError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs font-black">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('instapay')}
                    className={`py-2 px-2 rounded-xl border transition cursor-pointer ${
                      paymentMethod === 'instapay'
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-purple-50 text-purple-900 border-purple-200'
                    }`}
                  >
                    InstaPay
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('vodafone_cash')}
                    className={`py-2 px-2 rounded-xl border transition cursor-pointer ${
                      paymentMethod === 'vodafone_cash'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-rose-50 text-rose-900 border-rose-200'
                    }`}
                  >
                    محفظة إلكترونية
                  </button>
                </div>

                <div>
                  <label className="text-xs font-black text-[#1E293B] block mb-1.5">
                    رقم الهاتف / الحساب المُحَوّل منه <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: 01012345678 أو معرف InstaPay"
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1E293B] text-xs sm:text-sm font-medium placeholder:text-slate-400 focus:outline-none focus:border-purple-600 focus:bg-white transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-black text-[#1E293B] block mb-1.5">
                    رقم مرجع العملية (Transaction Ref) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="أدخل رقم المرجع الظاهر في إيصال التحويل"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1E293B] text-xs sm:text-sm font-mono font-medium placeholder:text-slate-400 focus:outline-none focus:border-purple-600 focus:bg-white transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-black text-[#1E293B] block mb-1.5">
                    صورة إيصال التحويل (سكرين شوت) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    ref={screenshotInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleScreenshotSelect}
                    className="hidden"
                  />
                  {screenshotUrl ? (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={screenshotUrl}
                          alt="صورة الإيصال"
                          className="w-14 h-14 rounded-lg object-cover border border-emerald-300 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-black text-emerald-800">تم إرفاق صورة الإيصال ✅</p>
                          <p className="text-[10.5px] text-emerald-700">سيراجعها المالك للتفعيل</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => screenshotInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
                      >
                        تغيير
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isUploadingScreenshot}
                      onClick={() => screenshotInputRef.current?.click()}
                      className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-purple-300 bg-purple-50/50 hover:bg-purple-50 text-purple-800 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
                    >
                      {isUploadingScreenshot ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          <span>جاري ضغط الصورة...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>اضغط لرفع صورة إيصال التحويل</span>
                          <ImageIcon className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    اسم المحوّل (اختياري)
                  </label>
                  <input
                    type="text"
                    placeholder="اكتب اسمك إذا رغبت (اختياري)"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1E293B] text-xs sm:text-sm font-medium placeholder:text-slate-400 focus:outline-none focus:border-purple-600 focus:bg-white transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !senderPhone.trim() || !transactionRef.trim() || !screenshotUrl}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-purple-600 hover:from-emerald-500 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>جاري إرسال طلب الترقية...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>إرسال الطلب والإيصال للمراجعة</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* STEP 3: SUCCESS / PENDING STATUS */}
          {step === 'success' && (
            <div className="p-6 text-center space-y-4 bg-white border border-slate-200 rounded-2xl shadow-2xs animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-500 flex items-center justify-center mx-auto text-emerald-600">
                <Hourglass className="w-8 h-8 animate-pulse" />
              </div>

              <div>
                <h4 className="text-base font-black text-[#1E293B]">
                  تم تسجيل طلب {selectedTier.name} بنجاح!
                </h4>
                <p className="text-xs text-emerald-700 font-bold mt-1">
                  حالة الطلب: قيد المراجعة والتدقيق من المالك ⏳
                </p>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed max-w-md mx-auto">
                  رقم الطلب <span className="text-[#1E293B] font-mono font-bold">#{submittedOrderId}</span>. سيتم تفعيل رتبتك لمدة {submittedDurationDays} يوماً وإضافة +{selectedTier.coinsBonus.toLocaleString()} كوينز فور اعتماد الإيصال.
                </p>
              </div>

              <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl max-w-sm mx-auto text-right text-xs space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>المبلغ المطلوب:</span>
                  <span className="text-[#1E293B] font-black">{submittedAmount} ج.م</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>رقم المرجع:</span>
                  <span className="text-[#1E293B] font-mono font-bold">{transactionRef}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>الحساب المحوّل منه:</span>
                  <span className="text-[#1E293B] font-mono font-bold">{maskPhone(senderPhone)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer"
              >
                حسناً، إغلاق
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
