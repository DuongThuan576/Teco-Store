import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authApi } from '../services/api';

export const ForgotPasswordPage: React.FC = () => {
  const location = useLocation();
  const initialEmail = (location.state as { email?: string })?.email || '';

  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Vui lòng nhập địa chỉ email đã đăng ký.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.forgotPassword({ email: normalizedEmail });
      setSuccessMessage(
        res.message ||
          'Nếu email đã được đăng ký và tài khoản đang hoạt động, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.',
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể gửi yêu cầu đặt lại mật khẩu. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50/60">
      <div className="max-w-md w-full bg-white rounded-2xl border border-border-subtle shadow-lg p-8 sm:p-10 space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-primary text-white flex items-center justify-center shadow-md mb-3">
            <span className="material-symbols-outlined text-[24px]">
              lock_reset
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-text-primary tracking-tight">
            Quên mật khẩu?
          </h2>
          <p className="mt-1.5 text-xs text-text-secondary leading-relaxed">
            Nhập địa chỉ email liên kết với tài khoản <strong>TecoStore</strong> của bạn. Chúng tôi sẽ gửi đường dẫn đặt lại mật khẩu qua email.
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-badge-discount text-xs flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] shrink-0">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {/* Success Alert */}
        {successMessage ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-blue-50/90 border border-blue-200 text-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-primary font-extrabold text-xs">
                <span className="material-symbols-outlined text-[20px]">
                  mark_email_read
                </span>
                <span>Đã tiếp nhận yêu cầu khôi phục mật khẩu</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {successMessage}
              </p>
              <div className="pt-1 text-[11px] text-slate-500 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[15px] text-amber-600">
                  schedule
                </span>
                <span>
                  Lưu ý: Đường dẫn đặt lại mật khẩu trong email có hiệu lực trong vòng <strong>15 phút</strong>.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Gửi lại cho địa chỉ email khác
            </button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-bold text-text-primary mb-1">
                Địa chỉ Email đã đăng ký <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="material-symbols-outlined text-[18px] text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2">
                  mail
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-border-subtle text-xs text-text-primary bg-surface-page focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-primary hover:bg-surface-tint text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 disabled:opacity-70"
            >
              {loading ? (
                <>
                  <span className="material-symbols-outlined text-[18px] animate-spin">
                    progress_activity
                  </span>
                  <span>Đang gửi email hướng dẫn...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">
                    send
                  </span>
                  <span>Gửi yêu cầu đặt lại mật khẩu</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Footer Link */}
        <div className="pt-4 border-t border-border-subtle/80 flex items-center justify-center text-xs">
          <Link
            to="/login"
            className="text-text-secondary hover:text-primary font-semibold flex items-center gap-1 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Quay lại đăng nhập</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
