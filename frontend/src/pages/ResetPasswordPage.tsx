import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../services/api';

interface ResetPasswordPageProps {
  onResetSuccess?: (message: string) => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({
  onResetSuccess,
}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tokenFromUrl = (searchParams.get('token') || '').trim();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!tokenFromUrl) {
      setError('Đường dẫn đặt lại mật khẩu không hợp lệ hoặc thiếu mã xác thực. Vui lòng mở đúng liên kết được gửi trong email.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }

    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('Mật khẩu không được vượt quá 72 byte UTF-8.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPassword({
        token: tokenFromUrl,
        newPassword,
      });

      const msg =
        res.message || 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.';
      if (onResetSuccess) {
        onResetSuccess(msg);
      }

      navigate('/login', {
        replace: true,
        state: { message: msg },
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Đặt lại mật khẩu không thành công. Đường dẫn có thể đã hết hạn hoặc đã được sử dụng.',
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
              password
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-text-primary tracking-tight">
            Đặt lại mật khẩu mới
          </h2>
          <p className="mt-1.5 text-xs text-text-secondary leading-relaxed">
            Thiết lập mật khẩu mới cho tài khoản <strong>TecoStore</strong> của bạn. Sau khi đổi mật khẩu, tất cả phiên đăng nhập cũ sẽ tự động đăng xuất để bảo mật.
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

        {/* Reset Form */}
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-bold text-text-primary mb-1">
              Mật khẩu mới <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2">
                lock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự"
                className="w-full h-11 pl-10 pr-10 rounded-xl border border-border-subtle text-xs text-text-primary bg-surface-page focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary p-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-text-primary mb-1">
              Xác nhận mật khẩu mới <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2">
                lock_clock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-border-subtle text-xs text-text-primary bg-surface-page focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-primary hover:bg-surface-tint text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 disabled:opacity-70 mt-2"
          >
            {loading ? (
              <>
                <span className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
                <span>Đang cập nhật mật khẩu...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">
                  check_circle
                </span>
                <span>Xác nhận đặt lại mật khẩu</span>
              </>
            )}
          </button>
        </form>

        {/* Footer Links */}
        <div className="pt-4 border-t border-border-subtle/80 flex items-center justify-between text-xs">
          <Link
            to="/login"
            className="text-text-secondary hover:text-primary font-semibold flex items-center gap-1 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Quay lại đăng nhập</span>
          </Link>

          <Link
            to="/forgot-password"
            className="text-primary font-bold hover:underline"
          >
            Gửi lại yêu cầu mới?
          </Link>
        </div>
      </div>
    </div>
  );
};
