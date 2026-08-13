import React, { useEffect, useState } from 'react';
import { Facebook, Loader, AlertCircle, LogOut } from 'lucide-react';
import { FacebookUser, FacebookPage } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: FacebookUser, accessToken: string, pages: FacebookPage[]) => void;
  currentUser?: FacebookUser;
  currentPages?: FacebookPage[];
  onLogout?: () => void;
  isLoading?: boolean;
  error?: string;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  currentUser,
  currentPages = [],
  onLogout,
  isLoading = false,
  error,
}) => {
  const [localError, setLocalError] = useState<string>('');
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        const data = await res.json();
        if (!cancelled && data.success && data.isLoggedIn && data.user) {
          const user: FacebookUser = {
            id: data.user.id,
            name: data.user.name,
            email: data.user.email,
            picture: { data: { url: data.user.avatar || '' } },
          };
          onLoginSuccess(user, '', data.pages || []);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setIsChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onLoginSuccess]);

  const handleFacebookLogin = () => {
    setLocalError('');
    window.location.href = '/api/auth/facebook';
  };

  const displayError = error || localError;

  if (currentUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl shadow-black/50">
            <div className="text-center mb-6">
              <div className="inline-flex mb-4">
                <img
                  src={currentUser.picture?.data?.url || 'https://via.placeholder.com/80'}
                  alt={currentUser.name}
                  className="w-16 h-16 rounded-full border-2 border-blue-500"
                />
              </div>
              <h2 className="text-xl font-bold text-slate-100">{currentUser.name}</h2>
              {currentUser.email && (
                <p className="text-sm text-slate-400 mt-1">{currentUser.email}</p>
              )}
            </div>

            <div className="bg-slate-800/50 rounded-lg p-4 mb-6">
              <p className="text-xs font-semibold text-slate-400 mb-3">QUẢN LÝ TRANG</p>
              {currentPages.length > 0 ? (
                <div className="space-y-2">
                  {currentPages.map((page) => (
                    <div
                      key={page.id}
                      className="flex items-center gap-3 p-2 bg-slate-900 rounded border border-slate-700 hover:border-blue-500/50 cursor-pointer transition"
                    >
                      {page.picture && (
                        <img
                          src={page.picture}
                          alt={page.name}
                          className="w-8 h-8 rounded-full"
                        />
                      )}
                      <span className="text-sm text-slate-200">{page.name}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">Không tìm thấy trang nào</p>
              )}
            </div>

            <button
              onClick={onLogout}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-semibold rounded-lg transition"
            >
              <LogOut className="w-5 h-5" />
              Đăng Xuất
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isChecking) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo & Title */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-2xl shadow-blue-500/30">
              <Facebook className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-100 mb-2">
            POST.AI<span className="text-blue-400">_</span>
          </h1>
          <p className="text-slate-400 text-sm">Facebook AI AutoPoster & Content Manager</p>
        </div>

        {/* Login Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl shadow-black/50">
          <div className="text-center mb-8">
            <h2 className="text-xl font-bold text-slate-100 mb-2">Chào mừng bạn!</h2>
            <p className="text-slate-400 text-sm">
              Đăng nhập bằng tài khoản Facebook để quản lý các trang fanpage
            </p>
          </div>

          {/* Error Message */}
          {displayError && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-lg flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <p className="text-sm text-red-200">{displayError}</p>
            </div>
          )}

          {/* Login Button */}
          <button
            onClick={handleFacebookLogin}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-3 px-6 py-3 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 disabled:from-slate-600 disabled:to-slate-700 disabled:cursor-not-allowed text-white font-bold rounded-xl transition-all duration-200 shadow-lg shadow-blue-500/30 hover:shadow-blue-500/50 disabled:shadow-slate-500/20"
          >
            {isLoading ? (
              <>
                <Loader className="w-5 h-5 animate-spin" />
                <span>Đang xử lý...</span>
              </>
            ) : (
              <>
                <Facebook className="w-5 h-5" />
                <span>Đăng Nhập Với Facebook</span>
              </>
            )}
          </button>

          {/* Info Box */}
          <div className="mt-6 p-4 bg-blue-500/5 border border-blue-500/20 rounded-lg">
            <p className="text-xs text-slate-400 leading-relaxed">
              <span className="font-semibold text-slate-300">ℹ️ Lưu ý:</span> Ứng dụng sẽ
              yêu cầu quyền quản lý bài đăng trên các trang của bạn. Bạn có thể quản lý quyền
              này bất cứ lúc nào trong cài đặt Facebook.
            </p>
          </div>

          {/* Features */}
          <div className="mt-8 space-y-3 pt-6 border-t border-slate-800">
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-2 shrink-0" />
              <span className="text-xs text-slate-400">Quản lý nhiều trang fanpage cùng lúc</span>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-2 shrink-0" />
              <span className="text-xs text-slate-400">
                Tạo nội dung AI tự động với Google Gemini
              </span>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-2 shrink-0" />
              <span className="text-xs text-slate-400">Lên lịch đăng bài trực tiếp trên Meta</span>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-2 shrink-0" />
              <span className="text-xs text-slate-400">
                Tự động trả lời bình luận bằng AI
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-8 text-xs text-slate-500">
          <p>© 2026 POST.AI • Multi-User Social Media Management</p>
        </div>
      </div>
    </div>
  );
};
