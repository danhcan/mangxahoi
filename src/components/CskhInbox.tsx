import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  HeartHandshake,
  Inbox as InboxIcon,
  MessageSquareText,
  Search,
  RefreshCw,
  Send,
  Bot,
  Sparkles,
  CheckCircle2,
  Loader2,
  Eye,
  AlertTriangle,
  X,
  Zap,
  Globe,
} from 'lucide-react';
import { FacebookConfig, CskhConversation, CskhMessage, CskhComment, CskhMailbox, AiReplyStyle } from '../types';

interface CskhInboxProps {
  config: FacebookConfig;
  aiModel?: string;
}

/* ---------- helpers ---------- */

const timeAgo = (iso?: string): string => {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.max(1, Math.floor((Date.now() - then) / 60000));
  if (mins < 60) return `${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
};

const platformBadge = (platform: string) => {
  const p = (platform || '').toLowerCase();
  const map: Record<string, { label: string; cls: string }> = {
    facebook: { label: 'Facebook', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
    messenger: { label: 'Messenger', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
    instagram: { label: 'Instagram', cls: 'bg-pink-500/15 text-pink-300 border-pink-500/30' },
    whatsapp: { label: 'WhatsApp', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    tiktok: { label: 'TikTok', cls: 'bg-slate-400/15 text-slate-300 border-slate-400/30' },
    linkedin: { label: 'LinkedIn', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  };
  const m = map[p];
  if (m) return m;
  const guess = platform ? platform[0].toUpperCase() + platform.slice(1) : 'Social';
  return { label: guess, cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' };
};

const Avatar: React.FC<{ name?: string; src?: string; size?: number }> = ({ name, src, size = 40 }) => {
  if (src) {
    return (
      <img
        src={src}
        alt={name || 'avatar'}
        style={{ width: size, height: size }}
        className="rounded-full object-cover border border-slate-700 shrink-0"
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className="rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-white font-bold shrink-0 border border-slate-700 flex items-center justify-center"
    >
      {(name || 'H')[0].toUpperCase()}
    </div>
  );
};

/* ---------- component ---------- */

export const CskhInbox: React.FC<CskhInboxProps> = ({ config, aiModel = '@cf/meta/llama-3.1-8b-instruct-fp8' }) => {
  const liveReady = !!(config.isLiveMode && config.isTokenValid);
  const mode = liveReady ? 'live' : 'sandbox';

  const [mailbox, setMailbox] = useState<CskhMailbox>('conversations');

  // Conversations
  const [conversations, setConversations] = useState<CskhConversation[]>([]);
  const [convLoading, setConvLoading] = useState(false);
  const [convError, setConvError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [messages, setMessages] = useState<CskhMessage[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unreplied'>('all');
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null);

  // Composer + AI
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [aiReplies, setAiReplies] = useState<string[]>([]);
  const [replyTone, setReplyTone] = useState('Thân thiện & Chốt đơn');
  const [replyStyles, setReplyStyles] = useState<AiReplyStyle[]>([]);
  const [activeStyleId, setActiveStyleId] = useState('');
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Comments mailbox
  const [postId, setPostId] = useState('');
  const [comments, setComments] = useState<CskhComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<{ [commentId: string]: string }>({});
  const [sendingComment, setSendingComment] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  const apiPayload = useCallback((extra: Record<string, unknown> = {}) => ({
    mode,
    ...extra,
  }), [mode]);

  const selectConversation = useCallback(async (id: string) => {
    setSelectedId(id);
    setAiReplies([]);
    setMsgLoading(true);
    setConvError(null);
    setMessages((prev) => {
      const conv = conversations.find((c) => c.id === id);
      return conv?.messages || prev || [];
    });
    try {
      const res = await fetch(`/api/cskh/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload()),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) {
        setMessages(data.messages || []);
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? { ...data.conversation, messages: data.messages } : c))
        );
      } else {
        setConvError(data.message || 'Không thể tải tin nhắn.');
      }
    } catch (err) {
      console.error(err);
      setConvError('Lỗi kết nối khi tải tin nhắn.');
    } finally {
      setMsgLoading(false);
    }
  }, [apiPayload, conversations]);

  const loadConversations = useCallback(async (quiet = false) => {
    if (!quiet) setConvLoading(true);
    try {
      const res = await fetch('/api/cskh/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload({ search: search || undefined })),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) {
        setConversations(data.conversations || []);
        setLastRefreshed(new Date().toLocaleTimeString('vi-VN'));
        if (!selectedId && data.conversations?.length) selectConversation(data.conversations[0].id);
        setConvError(null);
      } else {
        setConvError(data.message || 'Không thể tải hộp thư.');
      }
    } catch (err) {
      console.error(err);
      if (!quiet) setConvError('Lỗi kết nối khi tải tin nhắn.');
    } finally {
      setConvLoading(false);
    }
  }, [apiPayload, search, selectedId, selectConversation]);

  useEffect(() => {
    loadConversations();
    const t = setInterval(() => loadConversations(true), 8000);
    return () => clearInterval(t);
  }, [loadConversations]);

  // Load phong cách + auto-reply từ tab "Trả lời AI" (dùng chung cấu hình)
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/ai/reply-config');
        const data = await res.json();
        if (data.success && Array.isArray(data.config?.styles)) {
          const styles = data.config.styles as AiReplyStyle[];
          setReplyStyles(styles);
          const firstActive = styles.find((s) => s.isActive);
          if (firstActive) setActiveStyleId((prev) => prev || firstActive.id);
          setAutoReplyEnabled(!!data.config?.autoReply);
        }
      } catch (err) {
        console.error('Không tải được cấu hình AI trả lời:', err);
      }
    })();
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, mailbox]);

  const handleSend = async () => {
    const text = composer.trim();
    if (!text || sending || !selectedId) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cskh/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload({ conversationId: selectedId, message: text })),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) {
        setMessages((prev) => [...prev, data.message]);
        setComposer('');
        setAiReplies([]);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === selectedId
              ? { ...c, lastMessage: text, lastMessageAt: data.message.timestamp, isMyReply: true, unreadCount: 0 }
              : c
          )
        );
      } else {
        setFeedback({ ok: false, text: data.message || 'Không thể gửi tin nhắn.' });
      }
    } catch (err) {
      console.error(err);
      setFeedback({ ok: false, text: 'Lỗi kết nối khi gửi tin nhắn.' });
    } finally {
      setSending(false);
    }
  };

  const handleGenerateReplies = async () => {
    if (generating || !selectedId) return;
    setGenerating(true);
    setFeedback(null);
    const conv = conversations.find((c) => c.id === selectedId);
    try {
      const activeStyle = replyStyles.find((s) => s.id === activeStyleId);
      const res = await fetch('/api/ai/cskh-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recentMessages: messages.slice(-8),
          replyTone,
          style: activeStyle ? { name: activeStyle.name, emoji: activeStyle.emoji, tone: activeStyle.tone, instructions: activeStyle.instructions || '', isActive: true } : undefined,
          customerName: conv?.participantName || 'khách hàng',
          aiModel,
        }),
      });
      const data = await res.json();
      if (data.success && data.replies?.length) setAiReplies(data.replies);
      else setFeedback({ ok: false, text: data.message || 'Chưa tạo được gợi ý.' });
    } catch (err) {
      console.error(err);
      setFeedback({ ok: false, text: 'Lỗi kết nối AI.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkRead = async () => {
    if (!selectedId) return;
    try {
      await fetch('/api/cskh/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload({ conversationId: selectedId })),
        credentials: 'include',
      });
      setConversations((prev) => prev.map((c) => (c.id === selectedId ? { ...c, unreadCount: 0 } : c)));
      setFeedback({ ok: true, text: 'Đã đánh dấu là đã đọc.' });
      setTimeout(() => setFeedback(null), 2500);
    } catch (err) {
      console.error(err);
    }
  };

  const loadComments = async () => {
    const pid = postId.trim();
    if (!pid) { setComments([]); setCommentsError('Nhập Post ID để tải bình luận.'); return; }
    setCommentsLoading(true);
    setCommentsError(null);
    try {
      const res = await fetch('/api/cskh/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload({ postId: pid })),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) setComments(data.comments || []);
      else setCommentsError(data.message || 'Không thể tải bình luận.');
    } catch (err) {
      console.error(err);
      setCommentsError('Lỗi kết nối khi tải bình luận.');
    } finally {
      setCommentsLoading(false);
    }
  };

  const replyComment = async (commentId: string) => {
    const text = (replyDraft[commentId] || '').trim();
    if (!text) return;
    setSendingComment(commentId);
    try {
      const res = await fetch(`/api/cskh/comments/${encodeURIComponent(commentId)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload({ postId, message: text })),
      });
      const data = await res.json();
      if (data.success) {
        setComments((prev) => prev.map((c) => (c.id === commentId ? { ...c, isReplied: true, aiReply: text } : c)));
        setReplyDraft((prev) => ({ ...prev, [commentId]: '' }));
      } else {
        setCommentsError(data.message || 'Không thể trả lời bình luận.');
      }
    } catch (err) {
      console.error(err);
      setCommentsError('Lỗi kết nối khi trả lời bình luận.');
    } finally {
      setSendingComment(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredConversations = conversations.filter((c) => {
    if (filter === 'unreplied' && c.isMyReply) return false;
    if (q && !c.participantName.toLowerCase().includes(q) && !c.lastMessage.toLowerCase().includes(q)) return false;
    return true;
  });
  const unrepliedCount = conversations.filter((c) => !c.isMyReply).length;
  const unreadTotal = conversations.reduce((s, c) => s + (c.unreadCount || 0), 0);
  const selected = conversations.find((c) => c.id === selectedId);

  return (
    <div className="card p-4 sm:p-6 my-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-4 pb-5 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-white shadow-lg shadow-emerald-500/25">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Facebook Messenger · Customer Care</span>
            <h2 className="text-xl font-bold text-slate-100 tracking-tight">Trung Tâm Chăm Sóc Khách Hàng (CSKH)</h2>
          </div>
        </div>

        <div className="flex items-center gap-2 lg:ml-auto">
          {unreadTotal > 0 && (
            <span className="bg-rose-500/10 text-rose-300 border border-rose-500/25 text-[9px] font-bold uppercase tracking-widest px-2 py-1 rounded-full">
              {unreadTotal} chưa đọc · {unrepliedCount} chưa phản hồi
            </span>
          )}
          <span
            className={`flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full border ${
              mode === 'live'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
            }`}
            title={mode === 'live' ? 'Đang gọi trực tiếp Facebook Messenger API' : 'Đang chạy sandbox mô phỏng (chưa có cấu hình live)'}
          >
            <Zap className="w-3 h-3" />
            {mode === 'live' ? 'Facebook Live' : 'Sandbox'}
          </span>
          <span className="text-[9px] font-mono text-slate-500">{config.pageName}</span>
        </div>
      </div>

      {!config.isLiveMode ? (
        <div className="mt-4 flex items-start gap-2.5 p-3.5 bg-blue-500/5 border border-blue-500/20 rounded-xl text-[11px] text-slate-400">
          <AlertTriangle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <span>
            <b className="text-blue-300">Đang ở chế độ Sandbox mô phỏng.</b> Dữ liệu tin nhắn dưới đây chỉ để thử giao diện.
            Vào tab <b className="text-slate-200">Cấu Hình API</b>, đăng nhập Facebook và bật
            <b className="text-emerald-300"> Live Mode</b> để đọc/trả lời tin nhắn khách thật qua Facebook Messenger.
          </span>
        </div>
      ) : null}

      {/* Mailbox switcher */}
      <div className="flex items-center gap-1 mt-4 p-0.5 border border-slate-700 rounded-xl bg-slate-800/60 w-fit">
        {([
          { id: 'conversations', label: `Đoạn hội thoại (${conversations.length})`, icon: InboxIcon },
          { id: 'comments', label: 'Bình luận bài đăng', icon: MessageSquareText },
        ] as { id: CskhMailbox; label: string; icon: React.ElementType }[]).map((t) => {
          const Icon = t.icon;
          const isActive = mailbox === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setMailbox(t.id)}
              className={`px-3 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5 transition-all cursor-pointer ${
                isActive ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ============ MAILBOX: CONVERSATIONS ============ */}
      {mailbox === 'conversations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-5">
          {/* List */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadConversations(); }}
                  placeholder="Tìm khách hàng hoặc nội dung..."
                  className="w-full input-dark py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <button
                onClick={() => loadConversations()}
                disabled={convLoading}
                className="p-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-slate-100 cursor-pointer disabled:opacity-50 transition-colors"
                title="Làm mới hộp thư"
                aria-label="Làm mới hộp thư"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${convLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest rounded-full border transition-colors cursor-pointer ${
                  filter === 'all'
                    ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                    : 'bg-slate-800/60 text-slate-500 border-slate-700 hover:text-slate-300'
                }`}
              >
                Tất cả {conversations.length}
              </button>
              <button
                onClick={() => setFilter('unreplied')}
                className={`px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest rounded-full border transition-colors cursor-pointer ${
                  filter === 'unreplied'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : 'bg-slate-800/60 text-slate-500 border-slate-700 hover:text-slate-300'
                }`}
              >
                Chưa phản hồi {unrepliedCount}
              </button>
              {lastRefreshed && (
                <span className="ml-auto text-[9px] font-mono text-slate-600">Cập nhật {lastRefreshed}</span>
              )}
            </div>

            {convError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/25 rounded-xl text-[10px] text-rose-300 font-bold uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{convError}</span>
              </div>
            )}

            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              {filteredConversations.length === 0 && !convLoading ? (
                <div className="p-8 text-center text-slate-500 border border-dashed border-slate-700 rounded-xl bg-slate-900/40 text-xs">
                  {search ? 'Không tìm thấy hội thoại phù hợp.' : 'Chưa có hội thoại nào. Nhấn làm mới để kiểm tra.'}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = conv.id === selectedId;
                  const badge = platformBadge(conv.platform);
                  return (
                    <button
                      key={conv.id}
                      onClick={() => selectConversation(conv.id)}
                      className={`w-full text-left p-3 border rounded-xl transition-all cursor-pointer ${
                        isActive
                          ? 'bg-blue-500/10 border-blue-500/40 shadow-lg shadow-blue-500/10'
                          : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <Avatar name={conv.participantName} src={conv.participantAvatar} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`font-bold text-xs truncate ${isActive ? 'text-blue-300' : 'text-slate-200'}`}>
                              {conv.participantName}
                            </span>
                            <span className={`text-[9px] shrink-0 ${conv.unreadCount ? 'text-rose-300 font-bold' : 'text-slate-500'}`}>
                              {timeAgo(conv.lastMessageAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`text-[8px] font-bold uppercase tracking-wide px-1.5 py-px rounded-full border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {conv.isMyReply && (
                              <span className="text-[8px] text-slate-500 flex items-center gap-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Đã trả lời
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 truncate leading-relaxed">
                            {conv.unreadCount > 0 && <span className="font-bold text-slate-200">{conv.lastMessage}</span>}
                            {conv.unreadCount === 0 && conv.lastMessage}
                          </p>
                        </div>
                        {conv.unreadCount > 0 && (
                          <span className={isActive ? 'bg-emerald-500 text-white text-[9px] font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center ml-auto' : 'bg-rose-500 text-white text-[9px] font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center ml-auto'}>
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Thread */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-700 rounded-xl overflow-hidden flex flex-col min-h-[460px]">
            {selected ? (
              <>
                {/* Thread header */}
                <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
                  <Avatar name={selected.participantName} src={selected.participantAvatar} size={38} />
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-sm text-slate-100 block truncate">{selected.participantName}</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`text-[8px] font-bold uppercase tracking-wide px-1.5 py-px rounded-full border ${platformBadge(selected.platform).cls}`}>
                        {platformBadge(selected.platform).label}
                      </span>
                      <span className="text-[9px] text-slate-500">{selected.accountName || 'Fanpage'}</span>
                    </div>
                  </div>
                  <button
                    onClick={handleMarkRead}
                    className="text-[9px] font-bold uppercase tracking-widest px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-500 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Đánh dấu đã đọc"
                  >
                    <Eye className="w-3 h-3" />
                    <span className="hidden sm:inline">Đã đọc</span>
                  </button>
                </div>

                {/* Messages */}
                <div ref={scrollRef} className="flex-1 px-4 py-4 space-y-3 overflow-y-auto max-h-[380px] bg-slate-900/60">
                  {msgLoading ? (
                    <div className="flex items-center justify-center h-32 text-slate-500 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin mr-2" /> Đang tải tin nhắn...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="p-10 text-center text-slate-500 text-xs border border-dashed border-slate-700 rounded-xl">
                      Chưa có tin nhắn nào. Gửi tin nhắn đầu tiên để chăm sóc khách hàng.
                    </div>
                  ) : (
                    messages.slice().sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()).map((msg) => {
                      const out = msg.direction === 'outbound';
                      return (
                        <div key={msg.id} className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[78%] ${out ? 'text-right' : ''}`}>
                            <div
                              className={`inline-block px-3 py-2 rounded-2xl text-[13px] leading-relaxed text-left ${
                                out
                                  ? 'bg-blue-600 text-white rounded-br-md'
                                  : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-bl-md'
                              }`}
                            >
                              {msg.text}
                            </div>
                            <div className={`flex items-center gap-1.5 mt-1 px-1 text-[9px] text-slate-500 ${out ? 'justify-end' : ''}`}>
                              <span>{timeAgo(msg.timestamp) || new Date(msg.timestamp).toLocaleString('vi-VN')}</span>
                              {out && (
                                <span className="flex items-center gap-0.5">
                                  {msg.status === 'read' ? (
                                    <CheckCircle2 className="w-2.5 h-2.5 text-blue-400" />
                                  ) : (
                                    <CheckCircle2 className="w-2.5 h-2.5 text-slate-500" />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* AI assist + composer */}
                <div className="border-t border-slate-800 p-3 space-y-2.5 bg-slate-900">
                  {feedback && (
                    <div className={`p-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 ${
                      feedback.ok
                        ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300'
                        : 'bg-rose-500/10 border border-rose-500/25 text-rose-300'
                    }`}>
                      <span>{feedback.text}</span>
                      <button onClick={() => setFeedback(null)} className="cursor-pointer hover:text-white" aria-label="Đóng">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500">
                      <Bot className="w-3.5 h-3.5 text-emerald-400" />
                      Trợ lý AI:
                    </div>
                    {replyStyles.length > 0 ? (
                      <select
                        value={activeStyleId}
                        onChange={(e) => setActiveStyleId(e.target.value)}
                        className="bg-slate-800 border border-slate-700 rounded-lg text-[10px] text-slate-300 py-1 px-1.5 focus:outline-none focus:border-emerald-500 max-w-[160px]"
                      >
                        {replyStyles.filter((s) => s.isActive).length > 0 ? (
                          replyStyles.filter((s) => s.isActive).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.emoji || ''} {s.name}
                            </option>
                          ))
                        ) : (
                          <option value="">{replyTone}</option>
                        )}
                      </select>
                    ) : (
                      <select
                        value={replyTone}
                        onChange={(e) => setReplyTone(e.target.value)}
                        className="bg-slate-800 border border-slate-700 rounded-lg text-[10px] text-slate-300 py-1 px-1.5 focus:outline-none focus:border-emerald-500"
                      >
                        <option>Thân thiện & Chốt đơn</option>
                        <option>Nhiệt tình & Giải đáp</option>
                        <option>Hài hước & Gợi mở</option>
                        <option>Chuyên nghiệp & Đồng cảm</option>
                      </select>
                    )}
                    {autoReplyEnabled && (
                      <span className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-widest text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded-full">
                        <Zap className="w-2.5 h-2.5" />
                        Tự động
                      </span>
                    )}
                    <div className="ml-auto" />
                    <button
                      onClick={handleGenerateReplies}
                      disabled={generating || messages.length === 0}
                      className="btn-primary font-bold px-3 py-1.5 text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {generating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>AI Gợi ý trả lời</span>
                    </button>
                  </div>

                  {aiReplies.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">
                        Chọn 1 gợi ý (click để điền vào khung) hoặc tả phím x để bỏ qua:
                      </span>
                      {aiReplies.map((r, i) => (
                        <button
                          key={i}
                          onClick={() => { setComposer(r); setAiReplies([]); }}
                          className="w-full text-left p-2.5 border border-emerald-500/25 bg-emerald-500/5 rounded-lg text-xs text-slate-200 hover:bg-emerald-500/10 hover:border-emerald-500/40 transition-colors cursor-pointer"
                        >
                          <span className="text-[9px] font-bold uppercase text-emerald-400 mr-2">#{(i + 1)}</span>
                          {r}
                        </button>
                      ))}
                      <button
                        onClick={() => setAiReplies([])}
                        className="text-[9px] uppercase font-bold tracking-widest text-slate-500 hover:text-slate-300 cursor-pointer"
                      >
                        ✕ Bỏ qua gợi ý
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <textarea
                      value={composer}
                      onChange={(e) => setComposer(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder="Nhập tin nhắn trả lời khách hàng... (Enter để gửi, Shift+Enter xuống dòng)"
                      rows={2}
                      className="flex-1 input-dark p-3 text-sm resize-none min-h-[52px]"
                    />
                    <button
                      onClick={handleSend}
                      disabled={!composer.trim() || sending}
                      className="btn-primary font-bold px-4 py-3 text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all disabled:opacity-40 cursor-pointer"
                    >
                      {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">Gửi</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-12 text-center text-slate-400 text-xs flex-1 flex flex-col items-center justify-center gap-2">
                {convLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                    <span>Đang kết nối Facebook Messenger...</span>
                  </>
                ) : (
                  <>
                    <InboxIcon className="w-8 h-8 text-slate-600" />
                    <span>Chọn một đoạn hội thoại ở danh sách bên trái.</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ MAILBOX: COMMENTS ============ */}
      {mailbox === 'comments' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl p-3">
            <div className="flex-1 flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                value={postId}
                onChange={(e) => setPostId(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadComments(); }}
                placeholder="Nhập Facebook Post ID để tải bình luận (ví dụ: 109283748291038_1234567890)"
                className="flex-1 input-dark py-2 px-3 text-xs"
              />
            </div>
            <button
              onClick={loadComments}
              disabled={commentsLoading}
              className="btn-primary font-bold px-4 py-2 text-[10px] uppercase tracking-widest flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
            >
              {commentsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Tải bình luận</span>
            </button>
          </div>

          {commentsError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/25 rounded-xl text-[10px] text-rose-300 font-bold uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{commentsError}</span>
            </div>
          )}

          {comments.length === 0 && !commentsLoading && !commentsError ? (
            <div className="p-10 text-center text-slate-500 text-xs border border-dashed border-slate-700 rounded-xl bg-slate-900/40">
              Nhập Post ID và nhấn "Tải bình luận" để xem & trả lời ngay trong một chỗ.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {comments.map((cmt) => (
                <div key={cmt.id} className="bg-slate-900 border border-slate-700 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Avatar name={cmt.authorName} src={cmt.authorAvatar} size={32} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-200 truncate">{cmt.authorName}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[9px] text-slate-500">{timeAgo(cmt.timestamp)}</span>
                          {cmt.isReplied && (
                            <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[8px] font-bold uppercase tracking-widest px-1.5 py-px rounded-full flex items-center gap-0.5">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Đã trả lời
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">"{cmt.text}"</p>
                    </div>
                  </div>

                  {cmt.aiReply && (
                    <div className="ml-8 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-200">
                      <span className="block text-[8px] font-bold uppercase tracking-widest text-emerald-400 mb-0.5">Trả lời của bạn</span>
                      {cmt.aiReply}
                    </div>
                  )}

                  <div className="ml-8 flex items-center gap-2">
                    <input
                      value={replyDraft[cmt.id] || ''}
                      onChange={(e) => setReplyDraft((p) => ({ ...p, [cmt.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') replyComment(cmt.id); }}
                      placeholder="Trả lời bình luận này..."
                      className="flex-1 input-dark px-3 py-2 text-xs"
                    />
                    <button
                      onClick={() => replyComment(cmt.id)}
                      disabled={!replyDraft[cmt.id]?.trim() || sendingComment === cmt.id}
                      className="btn-primary font-bold px-3 py-2 text-[10px] uppercase tracking-widest flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
                    >
                      {sendingComment === cmt.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                      <span className="hidden sm:inline">Gửi</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer hint */}
      <div className="mt-5 pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center gap-2 text-[10px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <Zap className="w-3 h-3 text-amber-400" />
          Hộp thư CSKH kết nối qua <b>Facebook Messenger API</b> — chỉ đọc/trả lời được tin nhắn của Page bạn đã đăng nhập.
        </span>
        <span className="sm:ml-auto font-mono">POST.AI · Facebook API</span>
      </div>
    </div>
  );
};
