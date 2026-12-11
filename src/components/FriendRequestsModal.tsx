import React from 'react';
import { 
  X, 
  UserPlus, 
  Check, 
  X as XIcon, 
  MessageCircle,
  Clock
} from 'lucide-react';
import { FriendRequest } from '../types/chat';
import { formatArabicDateTime } from '../utils/dateFormat';

interface FriendRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requests: FriendRequest[];
  onAccept: (req: FriendRequest) => void;
  onDecline: (reqId: string, senderId?: string) => void;
}

export const FriendRequestsModal: React.FC<FriendRequestsModalProps> = ({
  isOpen,
  onClose,
  requests,
  onAccept,
  onDecline
}) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] text-slate-900 dark:text-slate-100"
      >
        
        {/* Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-white/75 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 text-purple-700 dark:text-amber-300 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-100">طلبات الصداقة الواردة</h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 font-semibold">
                لديك {requests.length} طلبات جديدة
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-1.5 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 active:scale-90 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Requests List */}
        <div className="p-3 space-y-2.5 overflow-y-auto flex-1 bg-slate-50/40 dark:bg-slate-950/60">
          {requests.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 space-y-2">
              <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-xl">
                👥
              </div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">لا توجد طلبات صداقة معلقة حالياً</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">انضم للمجالس وتعرف على أصدقاء جدد وأرسل واستقبل طلبات الصداقة!</p>
            </div>
          ) : (
            requests.map((req) => {
              const displayName = (req.fromName || req.senderName || 'عضو شات مصر').trim();
              const displayAvatar = req.fromPhoto || req.senderAvatar || req.fromAvatar || '';
              return (
              <div 
                key={req.id}
                className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-500 shadow-sm flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-full overflow-hidden border border-indigo-200 dark:border-indigo-800 bg-slate-100 dark:bg-slate-800 shrink-0">
                    {displayAvatar ? (
                      <img src={displayAvatar} alt={displayName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="flex items-center justify-center w-full h-full text-xs font-bold text-slate-700 dark:text-slate-200">
                        {displayName.charAt(0)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-[9.5px] font-black text-indigo-700 dark:text-indigo-300">
                      طلب صداقة جديد
                    </span>
                    <h4 className="text-xs font-black text-slate-900 dark:text-white break-words whitespace-normal leading-snug">{displayName}</h4>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                      <span>{formatArabicDateTime(req.timestamp || req.createdAt)}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onAccept(req)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm active:scale-95 transition-all"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>قبول</span>
                  </button>
                  <button
                    onClick={() => onDecline(req.id, req.fromUid || req.senderId || req.fromId)}
                    className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                    title="رفض الطلب"
                  >
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
            })
          )}
        </div>

      </div>
    </div>
  );
};
