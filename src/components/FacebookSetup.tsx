import React, { useState, useEffect } from 'react';
import {
  Key,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  BookOpen,
  Loader2,
  Zap,
  FlaskConical,
  Facebook,
} from 'lucide-react';
import { FacebookConfig } from '../types';

interface FacebookSetupProps {
  config: FacebookConfig;
  onSaveConfig: (updatedConfig: Partial<FacebookConfig>) => void;
}

export const FacebookSetup: React.FC<FacebookSetupProps> = ({
  config,
  onSaveConfig,
}) => {
  const [pageName, setPageName] = useState(config.pageName);
  const [pageAvatar, setPageAvatar] = useState(config.pageAvatar);
  const [isLiveMode, setIsLiveMode] = useState(config.isLiveMode);
  const [aiModel, setAiModel] = useState<string>(config.aiModel || '@cf/meta/llama-3.1-8b-instruct-fp8');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (config.isTokenValid && config.pageName) {
      setValidationResult({ success: true, message: `Đã đăng nhập Facebook: ${config.pageName}` });
    }
  }, [config.isTokenValid, config.pageName]);

  const handleValidateToken = async () => {
    setIsValidating(true);
    setValidationResult(null);
    try {
      const sessionRes = await fetch('/api/auth/session');
      const sessionData = await sessionRes.json();
      if (sessionData.success && sessionData.isLoggedIn && sessionData.pages?.length) {
        const selectedPage = sessionData.pages.find((p: any) => p.id === sessionData.selectedPageId) || sessionData.pages[0];
        setValidationResult({
          success: true,
          message: `Đã kết nối Facebook: ${selectedPage.name || config.pageName || 'Unknown Page'}`,
        });
        onSaveConfig({
          pageName: selectedPage.name || pageName,
          pageAvatar: selectedPage.picture || pageAvatar,
          isTokenValid: true,
          isLiveMode,
          aiModel,
        });
      } else {
        setValidationResult({ success: false, message: 'Chưa đăng nhập Facebook. Vui lòng đăng nhập trước.' });
      }
    } catch (err: any) {
      setValidationResult({
        success: false,
        message: err.message || 'Lỗi khi kiểm tra kết nối',
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleSave = () => {
    onSaveConfig({
      pageName,
      pageAvatar,
      isLiveMode,
      isTokenValid: true,
      aiModel,
    });
    setValidationResult({ success: true, message: 'Cấu hình Facebook đã được lưu thành công!' });
  };

  const cloudflareModels = [
    '@cf/meta/llama-3.1-8b-instruct-fp8',
    '@cf/meta/llama-3.2-3b-instruct',
    '@cf/meta/llama-3.2-1b-instruct',
    '@cf/mistral/mistral-7b-instruct-v0.2-lora',
    '@cf/qwen/qwen2.5-coder-32b-instruct',
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  ];
  const freeKiloModels = [
    'kilo-auto/free',
    'stepfun/step-3.7-flash:free',
    'inclusionai/ling-3.0-flash:free',
    'poolside/laguna-s-2.1:free',
    'poolside/laguna-xs-2.1:free',
    'cohere/north-mini-code:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'nvidia/nemotron-3-super-120b-a12b:free',
  ];

  const providerCards = [
    {
      id: 'facebook' as const,
      tag: 'Phương thức 1 (Khuyên Dùng)',
      title: 'Facebook Graph API',
      desc: 'Đăng bài trực tiếp lên Facebook Page qua Graph API v19.0. Hỗ trợ ảnh, video, lên lịch.',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6 my-4">
      {/* Top Banner */}
      <div className="card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
            API
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Integration Services</span>
            <h2 className="text-xl font-bold text-slate-100 tracking-tight">Cấu Hình Kết Nối Đăng Bài Facebook</h2>
          </div>
        </div>

        {/* Live vs Sandbox Switch */}
        <div className="bg-slate-900 border border-slate-700 rounded-lg p-2 flex items-center gap-2 self-start md:self-auto">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Execution Mode:</span>
          <button
            onClick={() => setIsLiveMode(!isLiveMode)}
            className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest transition-all rounded-md flex items-center gap-1.5 ${
              isLiveMode
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {isLiveMode ? (
              <Zap className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
            )}
            {isLiveMode ? 'Live API Mode' : 'Sandbox Simulation'}
          </button>
        </div>
      </div>

      {/* Provider Selector Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {providerCards.map((provider) => {
          const isActive = true;
          return (
            <button
              key={provider.id}
              type="button"
              className={`p-4 border rounded-xl text-left transition-all cursor-pointer ${
                isActive
                  ? 'bg-blue-500/10 border-blue-500/40 shadow-lg shadow-blue-500/10'
                  : 'bg-slate-900 border-slate-700 hover:border-slate-500'
              }`}
            >
              <span className={`text-[9px] font-bold uppercase tracking-widest block mb-1 ${isActive ? 'text-blue-400' : 'text-slate-500'}`}>
                {provider.tag}
              </span>
              <h4 className={`font-bold text-sm ${isActive ? 'text-blue-300' : 'text-slate-100'}`}>{provider.title}</h4>
              <p className={`text-[11px] mt-1 ${isActive ? 'text-slate-400' : 'text-slate-500'}`}>{provider.desc}</p>
            </button>
          );
        })}
      </div>

      {/* AI Model Selector */}
      <div className="card p-6">
        <div className="flex items-center gap-3 pb-4 mb-4 border-b border-slate-800">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
            AI
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">LLM Engine</span>
            <h3 className="text-base font-bold text-slate-100">Chọn Model AI Viết Bài (Free Tier)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Model dùng cho: Tạo bài, Comment AI, CSKH, Trả lời tự động. Khuyên dùng Cloudflare Workers AI.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
              Model AI (Free)
            </label>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="w-full input-dark py-2.5 px-3 text-sm font-mono"
            >
              <optgroup label="Cloudflare Workers AI (Khuyên dùng)">
                {cloudflareModels.map((m) => (
                  <option key={m} value={m}>{m.replace('@cf/', 'CF ')}</option>
                ))}
              </optgroup>
              <optgroup label="Kilo Gateway (Free Tier)">
                {freeKiloModels.map((m) => (
                  <option key={m} value={m}>{m.replace('kilo/', '')}</option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="flex flex-col items-start justify-end gap-2">
            <span className="text-[9px] uppercase tracking-widest font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 rounded-full">
              100% Free Tier
            </span>
            <span className="text-[10px] text-slate-500">
              Cloudflare: hạn mức neurons/ngày • Kilo: hạn mức request/ngày
            </span>
          </div>
        </div>

        <div className="mt-4">
          <span className="text-[10px] text-slate-500 font-mono">
            Đang dùng:{' '}
            <span className="text-blue-300 font-bold">
              {aiModel.startsWith('@cf/') ? 'Cloudflare Workers AI' : 'Kilo Gateway'}
            </span>{' '}
            / <span className="text-blue-300 font-bold">{aiModel}</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Settings */}
        <div className="lg:col-span-7 card p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Facebook className="w-4 h-4 text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">
              Cấu Hình Facebook Page
            </h3>
          </div>

          {validationResult && (
            <div className={`p-3 border rounded-lg flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${
              validationResult.success
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
            }`}>
              {validationResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{validationResult.message}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                Tên Fanpage Facebook / Kênh Hiển Thị
              </label>
              <input
                type="text"
                value={pageName}
                onChange={(e) => setPageName(e.target.value)}
                placeholder="Tên Trang Fanpage của bạn..."
                className="w-full input-dark px-3 py-2 text-sm"
              />
            </div>

            <div className="p-3 border border-slate-700 rounded-lg bg-slate-900 space-y-2">
              <p className="text-[11px] font-bold text-slate-200">Đăng nhập bằng Facebook</p>
              <p className="text-[11px] text-slate-500">
                Nhấn nút bên dưới để đăng nhập Facebook, chọn Page quản lý và cấp quyền đăng bài/tin nhắn.
              </p>
              <button
                onClick={async () => {
                  const res = await fetch('/api/auth/facebook-login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({}),
                  });
                  const data = await res.json();
                  if (data.loginUrl) {
                    window.location.href = data.loginUrl;
                  }
                }}
                className="mt-2 w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 rounded-lg text-xs uppercase tracking-widest cursor-pointer"
              >
                Đăng nhập bằng Facebook
              </button>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center gap-3">
              <button
                onClick={handleValidateToken}
                disabled={isValidating}
                className="border border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-200 font-bold px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-1.5 transition-colors rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {isValidating ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Kiểm Tra Kết Nối</span>
                  </>
                )}
              </button>

              <button
                onClick={handleSave}
                className="flex-1 btn-primary font-bold py-2.5 px-4 text-[10px] uppercase tracking-widest transition-all cursor-pointer text-center"
              >
                Lưu Cấu Hình
              </button>
            </div>
          </div>
        </div>

        {/* Right Step-By-Step Setup Guide */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <BookOpen className="w-4 h-4 text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">
              Hướng Dẫn Cài Đặt Facebook
            </h3>
          </div>

          <div className="space-y-3 text-xs text-slate-400 leading-relaxed">
            <div className="flex items-start gap-2.5 bg-slate-800/50 p-3 rounded-lg border border-slate-700">
              <span className="w-5 h-5 rounded-lg bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">1</span>
              <div>
                <p className="font-bold text-slate-200">Tạo Facebook App</p>
                <p className="text-[11px] text-slate-500">Vào <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="underline font-bold text-blue-400">Facebook Developers</a>, tạo App mới và thêm sản phẩm Facebook Login.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-slate-800/50 p-3 rounded-lg border border-slate-700">
              <span className="w-5 h-5 rounded-lg bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">2</span>
              <div>
                <p className="font-bold text-slate-200">Cấp quyền cần thiết</p>
                <p className="text-[11px] text-slate-500">Thêm quyền: pages_manage_posts, pages_read_engagement, pages_messaging, pages_show_list.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-slate-800/50 p-3 rounded-lg border border-slate-700">
              <span className="w-5 h-5 rounded-lg bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">3</span>
              <div>
                <p className="font-bold text-slate-200">Cấu hình OAuth Redirect URI</p>
                <p className="text-[11px] text-slate-500">Thêm Valid OAuth Redirect URI là domain của app, ví dụ: <code>http://localhost:3001</code>.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-slate-800/50 p-3 rounded-lg border border-slate-700">
              <span className="w-5 h-5 rounded-lg bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">4</span>
              <div>
                <p className="font-bold text-slate-200">Đăng nhập & chọn Page</p>
                <p className="text-[11px] text-slate-500">Mở app, đăng nhập bằng Facebook, chọn Page cần quản lý. Lưu cấu hình để bắt đầu đăng bài.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
