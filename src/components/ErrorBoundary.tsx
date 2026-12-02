import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          lang="ar"
          className="min-h-screen w-full flex items-center justify-center bg-slate-50 p-6 text-slate-900"
        >
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-6 shadow-xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-2xl">
              ⚠️
            </div>
            <h1 className="text-lg font-extrabold text-slate-900">حدث خطأ غير متوقع</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              واجه التطبيق مشكلة مؤقتة أثناء العرض. يمكنك إعادة المحاولة أو تحديث الصفحة لاستعادة جلستك فوراً.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false })}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition-colors cursor-pointer"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                إعادة تحميل الصفحة
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

interface SectionErrorBoundaryProps {
  children: React.ReactNode;
  sectionName?: string;
  compact?: boolean;
  onRetry?: () => void;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
}

export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): SectionErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.warn(`SectionErrorBoundary(${this.props.sectionName || 'section'}) caught:`, error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          lang="ar"
          className={
            this.props.compact
              ? 'w-full rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-center space-y-2'
              : 'w-full h-full min-h-[220px] flex items-center justify-center p-4 bg-slate-50/70 dark:bg-slate-900/60'
          }
        >
          <div className="max-w-sm w-full mx-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-sm text-center space-y-2.5">
            <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              تعذر عرض {this.props.sectionName || 'هذا القسم'} مؤقتاً
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              يمكنك إعادة المحاولة الآن دون التأثير على باقي أقسام التطبيق.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onRetry?.();
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
