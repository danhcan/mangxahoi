import React from 'react';
import {
  Sparkles,
  Calendar,
  MessageSquareText,
  HeartHandshake,
  Settings,
  ShieldCheck,
  Layers,
  X,
  Menu,
  MessageCircleReply,
  Zap,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import { FacebookConfig } from '../types';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  config: FacebookConfig;
  onToggleMode: () => void;
  currentPages?: FacebookPage[];
  selectedPageId?: string;
  onSelectPage?: (pageId: string) => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  config,
  onToggleMode,
  currentPages = [],
  selectedPageId,
  onSelectPage,
  onLogout,
}) => {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('postai-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  React.useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    localStorage.setItem('postai-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const navItems = [
    { id: 'studio', label: 'Tạo Bài AI', icon: Sparkles },
    { id: 'schedule', label: 'Lịch Đăng Bài', icon: Calendar },
    { id: 'comments', label: 'Comment AI', icon: MessageSquareText },
    { id: 'cskh', label: 'CSKH Inbox', icon: HeartHandshake },
    { id: 'ai-reply', label: 'Trả lời AI', icon: MessageCircleReply },
    { id: 'setup', label: 'Cấu Hình API', icon: Settings },
  ];

  const handleNavigate = (id: string) => {
    setActiveTab(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <>
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-slate-800">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
          FB
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-extrabold tracking-tight text-slate-100">
            POST.AI<span className="text-blue-400">_</span>
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-500">
            Social Orchestrator
          </span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-semibold transition-all duration-150 ${
                isActive
                  ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20 shadow-[inset_0_1px_0_rgba(59,130,246,0.15)]'
                  : 'text-slate-400 border border-transparent hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
              <span>{item.label}</span>
              {isActive && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-blue-500" />}
            </button>
          );
        })}
      </nav>

      {/* Footer: Page info + Mode */}
      <div className="px-3 pb-4 space-y-3">
        {/* Page selector */}
        <div className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2.5">
          <span className="text-[9px] font-semibold uppercase tracking-widest text-slate-500 leading-none">
            Meta Page
          </span>
          {currentPages.length > 0 ? (
            <div className="mt-2 space-y-1">
              {currentPages.map((page) => {
                const isActive = page.id === (selectedPageId || config.selectedPageId);
                return (
                  <button
                    key={page.id}
                    onClick={() => onSelectPage?.(page.id)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                      isActive
                        ? 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                        : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    {page.picture && (
                      <img src={page.picture} alt={page.name} className="w-6 h-6 rounded-full border border-slate-700" />
                    )}
                    <span className="text-xs font-semibold truncate">{page.name}</span>
                    {isActive && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-blue-500" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400 mt-1">Chưa có trang nào</p>
          )}
        </div>

        {/* Mode toggle */}
        <button
          onClick={onToggleMode}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all border ${
            config.isLiveMode
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/15'
              : 'bg-amber-500/10 text-amber-400 border-amber-500/25 hover:bg-amber-500/15'
          }`}
          title="Click để chuyển đổi giữa Sandbox Simulation và Live Graph API"
        >
          <span className={`w-2 h-2 rounded-full ${config.isLiveMode ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
          <Zap className="w-3.5 h-3.5" />
          <span className="truncate">{config.isLiveMode ? 'Live Meta API' : 'Sandbox Simulated'}</span>
        </button>

        {/* Logout */}
        {onLogout && (
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all border border-red-500/25 text-red-400 hover:bg-red-500/10"
            title="Đăng xuất"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="truncate">Đăng Xuất</span>
          </button>
        )}

        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all border border-slate-700 text-slate-300 hover:bg-slate-800/60 hover:text-slate-200"
          title="Chuyển đổi giao diện Sáng / Tối"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-blue-400" />
          )}
          <span className="truncate">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          <span className={`ml-auto w-2 h-2 rounded-full ${theme === 'light' ? 'bg-blue-400' : 'bg-slate-500'}`} />
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-slate-950 border-r border-slate-800 z-40">
        {sidebarContent}
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-40 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="flex items-center justify-between h-14 px-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white text-xs">
              FB
            </div>
            <span className="text-sm font-extrabold tracking-tight text-slate-100">
              POST.AI<span className="text-blue-400">_</span>
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
              aria-label="Chuyển đổi giao diện Sáng / Tối"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setMobileOpen(true)}
              className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 flex flex-col bg-slate-950 border-r border-slate-800 shadow-2xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:bg-slate-800"
              aria-label="Đóng menu"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
