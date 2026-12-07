import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Coins, 
  Wallet, 
  Sparkles, 
  CheckCircle2, 
  ShieldCheck, 
  Copy, 
  Gift, 
  Share2, 
  Check, 
  AlertCircle,
  Clock,
  QrCode,
  FileText,
  Hourglass,
  Upload,
  Image as ImageIcon
} from 'lucide-react';
import { User } from '../types/chat';
import { isUserAdminOrOwner } from '../data/seedData';
import { sounds } from '../utils/soundEffects';
import { submitPaymentRequest, PendingPaymentOrder } from '../services/firebase';
import { maskPhone, maskTransactionId } from '../utils/maskData';
import { formatArabicDateTime } from '../utils/dateFormat';
import { compressImageFile } from '../utils/imageCompression';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onUpdateUserBalance: (newCoins: number, newEarningsEgp: number) => void;
  currency: 'EGP' | 'USD' | 'SAR' | 'AED';
}

interface RechargePackage {
  coins: number;
  priceEgp: number;
  price: string;
  usd: string;
  badge: string;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<'recharge' | 'my_orders' | 'free_coins'>('recharge');
  
  // Recharge Form State
  const [selectedPackage, setSelectedPackage] = useState<RechargePackage | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'instapay' | 'vodafone_cash'>('instapay');
  const [senderPhone, setSenderPhone] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [screenshotUrl, setScreenshotUrl] = useState<string>('');
  const [isUploadingScreenshot, setIsUploadingScreenshot] = useState<boolean>(false);
  const [transferNote, setTransferNote] = useState<string>('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const checkoutSectionRef = useRef<HTMLDivElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  
  // Pending orders history
  const [myOrders, setMyOrders] = useState<PendingPaymentOrder[]>(() => {
    try {
      const saved = localStorage.getItem('arab_chat_payment_orders');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [lastSubmittedOrder, setLastSubmittedOrder] = useState<PendingPaymentOrder | null>(null);
  const [copiedReferral, setCopiedReferral] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('arab_chat_payment_orders');
      if (saved) setMyOrders(JSON.parse(saved));
    } catch {}
  }, [activeTab]);

  if (!isOpen || isUserAdminOrOwner(currentUser)) return null;

  const rechargePackages: RechargePackage[] = [
    { coins: 1000, price: '50 ج.م', priceEgp: 50, usd: '$1.05', badge: 'باقة برونز 🥉' },
    { coins: 3000, price: '100 ج.م', priceEgp: 100, usd: '$2.10', badge: 'الأكثر طلباً 🔥' },
    { coins: 10000, price: '350 ج.م', priceEgp: 350, usd: '$7.35', badge: 'الباقة الذهبية 👑' },
    { coins: 25000, price: '800 ج.م', priceEgp: 800, usd: '$16.80', badge: 'باقة الماسي 💎' },
  ];

  const handleCopyReferral = () => {
    const link = `${window.location.origin}/?ref=${currentUser.id}`;
    navigator.clipboard.writeText(link);
    setCopiedReferral(true);
    sounds.playCoinsReward();
    setTimeout(() => setCopiedReferral(false), 2500);
  };

  // Open Recharge Form for Selected Package
  const handleSelectPackage = (pkg: RechargePackage) => {
    sounds.playMessageReceived();
    setSelectedPackage(pkg);
    setFormError(null);
    setLastSubmittedOrder(null);
  };

  const handleGoToPaymentCheckout = (e: React.MouseEvent, pkg: RechargePackage) => {
    e.stopPropagation();
    handleSelectPackage(pkg);
    window.setTimeout(() => {
      checkoutSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      phoneInputRef.current?.focus();
    }, 80);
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

  // Submit Payment Request (Strict Pending status + required transactionRef & screenshot)
  const handleSubmitPaymentRequest = async () => {
    if (!selectedPackage) return;
    setFormError(null);

    const cleanPhone = senderPhone.trim();
    const cleanRef = transactionRef.trim();
    const cleanName = senderName.trim();

    if (!cleanPhone) {
      setFormError('يرجى إدخال رقم المحفظة أو الحساب المحول منه.');
      return;
    }
    if (!cleanRef) {
      setFormError('يرجى إدخال رقم مرجع العملية (Transaction Ref).');
      return;
    }
    if (!screenshotUrl) {
      setFormError('يرجى رفع صورة إيصال التحويل (سكرين شوت) للمراجعة.');
      return;
    }

    setIsSubmittingOrder(true);

    try {
      const methodLabel = paymentMethod === 'instapay' ? 'InstaPay' : 'محفظة إلكترونية';
      const orderData = {
        userId: currentUser.id,
        userName: currentUser.name,
        type: 'coins' as const,
        itemName: `${selectedPackage.coins.toLocaleString()} كوينز`,
        amountEgp: selectedPackage.priceEgp,
        coinsAmount: selectedPackage.coins,
        paymentMethod: paymentMethod,
        senderAccountOrPhone: cleanPhone,
        transactionRef: cleanRef,
        screenshotUrl,
        ...(cleanName ? { senderName: cleanName } : {}),
        note: `شحن كوينز: ${selectedPackage.coins.toLocaleString()} كوينز (${selectedPackage.priceEgp} ج.م) - ${methodLabel} - مرجع: ${cleanRef}${transferNote ? ` - ${transferNote}` : ''}`
      };

      const result = await submitPaymentRequest(orderData);

      if (result.duplicate) {
        setFormError('تم إرسال هذا الطلب للتو، يرجى الانتظار قليلاً.');
        setIsSubmittingOrder(false);
        return;
      }

      const submittedOrder: PendingPaymentOrder = {
        id: result.orderId,
        userId: currentUser.id,
        userName: currentUser.name,
        ...(cleanName ? { senderName: cleanName } : {}),
        amount: selectedPackage.priceEgp,
        amountEgp: selectedPackage.priceEgp,
        coins: selectedPackage.coins,
        type: 'coins',
        itemName: `${selectedPackage.coins.toLocaleString()} كوينز`,
        paymentMethod: paymentMethod,
        senderAccountOrPhone: cleanPhone,
        transactionRef: cleanRef,
        screenshotUrl,
        note: orderData.note,
        status: 'pending',
        timestamp: Date.now()
      };

      sounds.playCoinsReward();
      setLastSubmittedOrder(submittedOrder);
      setMyOrders(prev => [submittedOrder, ...prev]);
      setSelectedPackage(null);
      setSenderPhone('');
      setSenderName('');
      setTransactionRef('');
      setScreenshotUrl('');
      setTransferNote('');
    } catch (e) {
      console.warn("Payment request submission notice:", e);
      setFormError('حدث خطأ أثناء تسجيل الطلب، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-lg bg-white border border-amber-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh] text-slate-900">
        
        {/* Header Bar */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/80 dark:bg-white/10 text-amber-600 dark:text-amber-300 flex items-center justify-center font-black shadow-xs border border-amber-200 dark:border-amber-300/30">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#2A1747] dark:text-amber-100 flex items-center gap-1.5">
                <span>شحن الكوينز والمحفظة الرسمية</span>
                <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-300" />
              </h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 font-semibold">
                التحويل المعتمد عبر InstaPay أو المحفظة الإلكترونية ⚡
              </p>
            </div>
          </div>

          <button onClick={onClose} className="p-1.5 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 transition cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* User Current Coins Banner */}
        <div className="p-3 bg-gradient-to-r from-amber-50/70 via-white to-purple-50/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl">🪙</span>
            <div>
              <span className="text-[11px] text-slate-500 block">رصيدك الحالي المعتمد:</span>
              <span className="text-base sm:text-lg font-black text-amber-600">
                {currentUser.coins.toLocaleString()} كوينز
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full font-bold inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-amber-600" />
              <span>دفع يدوي آمن وموثق</span>
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 p-1.5 bg-slate-100 border-b border-slate-200 text-xs font-bold gap-1">
          <button
            onClick={() => { setActiveTab('recharge'); setLastSubmittedOrder(null); }}
            className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'recharge'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            <span>طلب شحن</span>
          </button>

          <button
            onClick={() => setActiveTab('my_orders')}
            className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'my_orders'
                ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white font-black shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Hourglass className="w-3.5 h-3.5" />
            <span>طلباتي ({myOrders.filter(o => o.status === 'pending').length} معلقة)</span>
          </button>

          <button
            onClick={() => { setActiveTab('free_coins'); setLastSubmittedOrder(null); }}
            className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'free_coins'
                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-black shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>كوينز مجاناً</span>
          </button>
        </div>

        {/* Tab 1: Recharge Form (Strict Pending Approval) */}
        {activeTab === 'recharge' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
            
            {/* Success Notification If Just Submitted */}
            {lastSubmittedOrder && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 animate-in zoom-in-95">
                <div className="flex items-center gap-2 text-amber-800 font-black text-xs">
                  <Clock className="w-5 h-5 text-amber-600 shrink-0 animate-spin" />
                  <span>تم تسجيل طلب الشحن بنجاح وهو الآن (قيد المراجعة والمعاينة) ⏳</span>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  تم إرسال تفاصيل تحويل مبلغ <span className="text-slate-900 font-bold">{lastSubmittedOrder.amount} ج.م</span> لشحن <span className="text-amber-700 font-bold">{lastSubmittedOrder.coins?.toLocaleString()} كوينز</span> إلى إدارة المنصة.
                </p>
                <div className="p-2 rounded-xl bg-white border border-amber-200 text-[10.5px] text-amber-900 space-y-1">
                  <div>📌 <strong>رقم الطلب:</strong> <span className="font-mono">{maskTransactionId(lastSubmittedOrder.id)}</span></div>
                  <div>📱 <strong>الحساب المحول منه:</strong> <span className="font-mono">{maskPhone(lastSubmittedOrder.senderAccountOrPhone)}</span></div>
                  <div>⚡ <strong>الحالة:</strong> معلق قيد المراجعة (لن يتم إضافة الرصيد إلا بعد تأكيد استلام التحويل)</div>
                </div>
              </div>
            )}

            {/* Privacy-Protected Official Payment Channels Card */}
            <div className="p-3.5 rounded-2xl bg-white border border-purple-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-purple-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                  <span>قنوات الدفع الرسمية (محمية للخصوصية):</span>
                </span>
                <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  معتمد 100%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-0.5">
                  <span className="text-[11px] text-purple-800 font-black flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5" /> إنستاباي (InstaPay الرسمي)
                  </span>
                  <p className="text-[10.5px] text-slate-600">
                    يتم تزويدك بمعرف الدفع الرسمي مباشرة عبر الدعم الفني المعتمد عند الطلب.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-0.5">
                  <span className="text-[11px] text-rose-800 font-black flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5" /> محفظة إلكترونية رسمية
                  </span>
                  <p className="text-[10.5px] text-slate-600">
                    بيانات الحساب محمية للخصوصية وتُرسل عبر تذكرة الدعم أو مراجعة الإدارة.
                  </p>
                </div>
              </div>

              <div className="text-[10px] text-slate-600 flex items-center gap-1.5 bg-slate-50 p-2 rounded-lg border border-slate-200">
                <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>اختر باقتك وسجّل طلبك ليتم تزويدك بالمرجع الرسمي وتفعيل الكوينز فور تأكيد الإدارة.</span>
              </div>
            </div>

            {/* Packages Grid */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-900 flex items-center justify-between">
                <span>اختر باقة الكوينز المطلوبة:</span>
                <span className="text-[10px] text-amber-600 font-bold">اضغط لتعبئة نموذج التحويل</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {rechargePackages.map((pkg, idx) => {
                  const isPkgSelected = selectedPackage?.coins === pkg.coins;
                  return (
                    <div
                      key={idx}
                      onClick={() => handleSelectPackage(pkg)}
                      className={`cursor-pointer p-3 rounded-2xl border transition-all relative overflow-hidden group shadow-sm ${
                        isPkgSelected
                          ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-400/50'
                          : 'bg-white border-slate-200 hover:border-amber-400 hover:bg-amber-50/30'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {pkg.badge}
                        </span>
                        <span className="text-[10px] text-slate-500">{pkg.usd}</span>
                      </div>

                      <div className="flex items-baseline justify-between mt-2">
                        <div className="flex items-center gap-1">
                          <span className="text-xl">🪙</span>
                          <span className="text-base font-black text-slate-900">
                            {pkg.coins.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-slate-500">كوينز</span>
                        </div>
                        <span className="text-sm font-black text-amber-700 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                          {pkg.price}
                        </span>
                      </div>

                      {isPkgSelected && (
                        <button
                          type="button"
                          onClick={(e) => handleGoToPaymentCheckout(e, pkg)}
                          className="mt-2.5 w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-black shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>طلب الدفع</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Checkout Form Modal / Drawer if Package is Selected */}
            {selectedPackage && (
              <div
                ref={checkoutSectionRef}
                className="p-3.5 rounded-2xl bg-white border-2 border-amber-400 shadow-md space-y-3 animate-in slide-in-from-bottom-2"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                    <FileText className="w-4 h-4 text-amber-600" />
                    <span>تسجيل طلب شحن: {selectedPackage.coins.toLocaleString()} كوينز ({selectedPackage.price})</span>
                  </div>
                  <button onClick={() => setSelectedPackage(null)} className="text-slate-500 hover:text-slate-900 p-0.5">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Payment Method Selector */}
                <div className="space-y-1.5">
                  <span className="text-[11px] text-slate-700 font-bold block">اختر وسيلة التحويل:</span>
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('instapay')}
                      className={`py-2 px-2 rounded-xl border transition cursor-pointer ${
                        paymentMethod === 'instapay'
                          ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                          : 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100'
                      }`}
                    >
                      InstaPay الرسمي
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('vodafone_cash')}
                      className={`py-2 px-2 rounded-xl border transition cursor-pointer ${
                        paymentMethod === 'vodafone_cash'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      محفظة إلكترونية رسمية
                    </button>
                  </div>
                </div>

                {/* Form Inputs */}
                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] text-slate-700 font-bold block mb-1">
                      رقم الهاتف أو الحساب المحول منه <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      ref={phoneInputRef}
                      type="text"
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      placeholder="مثال: 010xxxxxxxx أو معرف InstaPay"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-700 font-bold block mb-1">
                      رقم مرجع العملية (Transaction Ref) <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="رقم المرجع الظاهر في الإيصال"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-700 font-bold block mb-1">
                      صورة إيصال التحويل (سكرين شوت) <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      ref={screenshotInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleScreenshotSelect}
                      className="hidden"
                    />
                    {screenshotUrl ? (
                      <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img src={screenshotUrl} alt="إيصال التحويل" className="w-11 h-11 rounded-lg object-cover border border-emerald-300 shrink-0" />
                          <span className="text-[11px] font-black text-emerald-800 truncate">تم إرفاق صورة الإيصال ✅</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => screenshotInputRef.current?.click()}
                          className="px-2 py-1 rounded-lg bg-white border border-emerald-300 text-[10.5px] font-bold text-emerald-800 cursor-pointer shrink-0"
                        >
                          تغيير
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isUploadingScreenshot}
                        onClick={() => screenshotInputRef.current?.click()}
                        className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 text-amber-800 text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isUploadingScreenshot ? 'جاري رفع الصورة...' : 'رفع صورة إيصال التحويل'}</span>
                        <ImageIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-700 font-bold block mb-1">
                      اسم المحوّل (اختياري):
                    </label>
                    <input
                      type="text"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="اكتب اسمك إذا رغبت (اختياري)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                    />
                  </div>
                </div>

                {formError && (
                  <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-[11px] flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                  <div className="text-xs">
                    <span className="text-slate-500 block text-[10px]">المبلغ المطلوب تحويله:</span>
                    <span className="font-black text-amber-700 text-sm">{selectedPackage.price}</span>
                  </div>

                  <button
                    onClick={handleSubmitPaymentRequest}
                    disabled={isSubmittingOrder}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white font-black text-xs shadow-md active:scale-95 transition-all flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isSubmittingOrder ? (
                      <span>جاري إرسال الطلب...</span>
                    ) : (
                      <>
                        <Hourglass className="w-3.5 h-3.5" />
                        <span>إرسال طلب الدفع للمراجعة (معلق)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Platform Financial Policy Notice */}
            <div className="p-3 rounded-xl bg-white border border-slate-200 text-[10px] text-slate-600 space-y-1">
              <div className="flex items-center gap-1 text-slate-800 font-bold">
                <AlertCircle className="w-3 h-3 text-amber-500" />
                <span>إشعار الأمان والتحقق المالي:</span>
              </div>
              <p>
                لا يتم شحن أي رصيد بشكل فوري أو تلقائي. تخضع جميع التحويلات لمراجعة وتأكيد يدوي من قبل إدارة شات مصر والعرب لضمان الأمان ومطابقة المبالغ المحولة مع سجلات البنك والمحافظ.
              </p>
            </div>

          </div>
        )}

        {/* Tab 2: User's Pending Orders */}
        {activeTab === 'my_orders' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <Hourglass className="w-4 h-4 text-cyan-600" />
                <span>سجل طلبات الشحن الخاصة بك:</span>
              </h4>
              <span className="text-[10px] text-slate-500">تحديث لحظي</span>
            </div>

            {myOrders.length === 0 ? (
              <div className="text-center py-12 bg-white border border-slate-200 rounded-2xl text-slate-500 space-y-2">
                <FileText className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs font-bold text-slate-700">لا توجد طلبات شحن مسجلة حتى الآن</p>
                <p className="text-[11px] text-slate-500">عند إرسال أي طلب شحن ستتمكن من متابعة حالة اعتماده هنا</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {myOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className={`p-3 rounded-2xl border transition-all shadow-sm ${
                      ord.status === 'pending'
                        ? 'bg-amber-50/70 border-amber-200'
                        : ord.status === 'approved'
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-xs font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200">
                        {ord.amount} ج.م EGP
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        ord.status === 'pending'
                          ? 'bg-amber-100 text-amber-800 border border-amber-300 animate-pulse'
                          : ord.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}>
                        {ord.status === 'pending' ? '⏳ قيد المراجعة المعلقة' : ord.status === 'approved' ? '✅ تم الاعتماد والإيداع' : '❌ تم الرفض'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-900 font-bold">
                      {ord.itemName || `${ord.coins?.toLocaleString()} كوينز`}
                    </div>

                    <div className="text-[10.5px] text-slate-600 mt-1 flex flex-wrap gap-2">
                      <span>
                        الوسيلة:{' '}
                        {ord.paymentMethod === 'instapay'
                          ? 'InstaPay'
                          : ord.paymentMethod === 'fawry'
                          ? 'فوري (Fawry)'
                          : 'محفظة إلكترونية'}
                      </span>
                      {ord.senderAccountOrPhone && (
                        <span>• المحول: <span className="font-mono">{maskPhone(ord.senderAccountOrPhone)}</span></span>
                      )}
                    </div>

                    <div className="text-[9.5px] text-slate-400 font-mono mt-1">
                      {formatArabicDateTime(ord.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Free Coins via Interactions & Referrals */}
        {activeTab === 'free_coins' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
            
            {/* Invite Friends Section */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-purple-50 border border-indigo-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>دعوة الأصدقاء (+200 لك و+100 لصديقك)</span>
                </span>
                <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-bold">
                  مكافأة إحالة حقيقية
                </span>
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                شارك رابط دعوتك الخاص مع أصدقائك. عندما يسجل صديقك بحساب Google عبر رابطك، تحصل على <strong>200 كوينز</strong> ويحصل صديقك على <strong>100 كوينز</strong>!
              </p>

              <div className="flex items-center justify-between bg-white border border-slate-200 p-2 rounded-xl">
                <span className="text-[10px] font-mono text-slate-600 truncate max-w-[200px]">
                  {typeof window !== 'undefined' ? `${window.location.origin}/?ref=${currentUser.id}` : ''}
                </span>

                <button
                  onClick={handleCopyReferral}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 active:scale-95 transition-all shadow-sm"
                >
                  {copiedReferral ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-300" />
                      <span>تم النسخ!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Daily Missions & Engagement Rewards */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>مكافآت التفاعل اليومية المجانية:</span>
              </label>

              <div className="space-y-2">
                <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">💬</span>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">إرسال 5 رسائل في الغرف</span>
                      <span className="text-[10px] text-slate-500">مهمة يومية متجددة</span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-bold text-xs border border-amber-200">
                    +50 كوينز 🪙
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">⏱️</span>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">التواجد 10 دقائق في الشات</span>
                      <span className="text-[10px] text-slate-500">مكافأة الحضور والتفاعل</span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-bold text-xs border border-amber-200">
                    +100 كوينز 🪙
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🎁</span>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">إهداء صديق في أي غرفة</span>
                      <span className="text-[10px] text-slate-500">مكافأة الكرم والود</span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-bold text-xs border border-amber-200">
                    +150 كوينز 🪙
                  </span>
                </div>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  );
};
