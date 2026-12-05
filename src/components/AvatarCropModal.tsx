import React, { useState, useRef, useEffect } from 'react';
import { X, ZoomIn, MoveHorizontal, MoveVertical, Check, RotateCcw, Crop } from 'lucide-react';
import { cropAvatarToDataUrl } from '../utils/imageCompression';

interface AvatarCropModalProps {
  isOpen: boolean;
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (result: { dataUrl: string; blob: Blob }) => Promise<void> | void;
}

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  isOpen,
  imageSrc,
  onCancel,
  onConfirm,
}) => {
  const [zoom, setZoom] = useState(1.1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  useEffect(() => {
    if (isOpen) {
      setZoom(1.1);
      setOffsetX(0);
      setOffsetY(0);
      setIsApplying(false);
      setErrorMsg('');
    }
  }, [isOpen, imageSrc]);

  if (!isOpen || !imageSrc) return null;

  const clampOffset = (val: number) => Math.max(-50, Math.min(50, Math.round(val)));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offsetX,
      origOffsetY: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffsetX(clampOffset(dragRef.current.origOffsetX + dx * 0.28));
    setOffsetY(clampOffset(dragRef.current.origOffsetY + dy * 0.28));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
  };

  const handleApplyCrop = async () => {
    if (isApplying) return;
    setIsApplying(true);
    setErrorMsg('');
    try {
      const result = await cropAvatarToDataUrl(imageSrc, zoom, offsetX, offsetY, 420);
      await onConfirm(result);
    } catch {
      setErrorMsg('تعذر قص الصورة، يرجى المحاولة بصورة أخرى');
      setIsApplying(false);
    }
  };

  return (
    <div
      dir="rtl"
      onClick={() => !isApplying && onCancel()}
      className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-4 text-right"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                تحديد وقص الصورة الشخصية
              </h3>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                اسحب الصورة أو استخدم شريط التكبير لضبط الإطار الدائري
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isApplying}
            onClick={onCancel}
            aria-label="إغلاق"
            className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Circular Interactive Viewport */}
        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative w-52 h-52 rounded-2xl overflow-hidden bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-inner touch-none cursor-grab active:cursor-grabbing select-none"
          >
            <img
              src={imageSrc}
              alt="معاينة الصورة الشخصية"
              draggable={false}
              className="w-full h-full object-cover pointer-events-none select-none"
              style={{
                transform: `scale(${zoom}) translate(${offsetX * 0.45}%, ${offsetY * 0.45}%)`,
                transformOrigin: 'center center',
              }}
            />
            {/* Darkened corner mask + bright circular crop guide */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white shadow-[0_0_0_999px_rgba(2,6,23,0.58)]"
            />
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-200">
              <span className="flex items-center gap-1">
                <ZoomIn className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>التكبير</span>
              </span>
              <span className="font-mono">{zoom.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <span className="flex items-center gap-1">
                  <MoveHorizontal className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                  <span>أفقي</span>
                </span>
                <span className="font-mono">{offsetX}%</span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={1}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <span className="flex items-center gap-1">
                  <MoveVertical className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                  <span>رأسي</span>
                </span>
                <span className="font-mono">{offsetY}%</span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={1}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {errorMsg && (
          <p className="text-xs font-bold text-rose-600 text-center">{errorMsg}</p>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isApplying}
            onClick={handleApplyCrop}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:brightness-105 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition"
          >
            <Check className="w-4 h-4" />
            <span>{isApplying ? 'جاري القص والحفظ...' : 'اعتماد الصورة'}</span>
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => {
              setZoom(1.1);
              setOffsetX(0);
              setOffsetY(0);
            }}
            title="إعادة ضبط"
            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={onCancel}
            className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
};
