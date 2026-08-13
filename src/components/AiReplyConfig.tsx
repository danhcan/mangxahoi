import React, { useEffect, useState } from 'react';
import {
  Bot,
  Plus,
  Trash2,
  Loader2,
  Save,
  BookOpen,
  Globe,
  Sparkles,
  Zap,
  CheckCircle2,
  AlertCircle,
  Check,
  X,
  Link as LinkIcon,
  Send,
  MessageCircleReply,
} from 'lucide-react';
import { AiReplyConfig as AiReplyConfigData, AiReplyStyle, AiKnowledgeDoc, FacebookConfig } from '../types';

interface AiReplyConfigProps {
  config: FacebookConfig;
  aiModel?: string;
}

interface KnowledgePostItem {
  id: string;
  topic: string;
  content: string;
  tone: string;
  status: string;
  useAsKnowledge: boolean;
}

const DEFAULT_STYLE_EDITS: Omit<AiReplyStyle, 'id'> = {
  name: '',
  emoji: '💬',
  tone: '',
  instructions: '',
  isActive: true,
};

export const AiReplyConfig: React.FC<AiReplyConfigProps> = ({ config, aiModel = '@cf/meta/llama-3.1-8b-instruct-fp8' }) => {
  const [cfg, setCfg] = useState<AiReplyConfigData>({
    styles: [],
    knowledgeDocs: [],
    autoReply: false,
    maxReplyWords: 50,
  });
  const [knowledgePosts, setKnowledgePosts] = useState<KnowledgePostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Style editor
  const [showStyleEditor, setShowStyleEditor] = useState(false);
  const [editingStyle, setEditingStyle] = useState<AiReplyStyle | null>(null);
  const [styleDraft, setStyleDraft] = useState<Omit<AiReplyStyle, 'id'>>(DEFAULT_STYLE_EDITS);

  // Knowledge import
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasting, setPasting] = useState(false);

  // Test panel
  const [testQuestion, setTestQuestion] = useState('Sản phẩm này giá bao nhiêu vậy shop?');
  const [testReplies, setTestReplies] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/ai/reply-config');
        const data = await res.json();
        if (data.success) {
          setCfg((prev) => ({
            ...prev,
            styles: Array.isArray(data.config?.styles) ? data.config.styles : prev.styles,
            knowledgeDocs: Array.isArray(data.config?.knowledgeDocs) ? data.config.knowledgeDocs : [],
            autoReply: !!data.config?.autoReply,
            maxReplyWords: data.config?.maxReplyWords || 50,
          }));
          setKnowledgePosts(Array.isArray(data.knowledgePosts) ? data.knowledgePosts : []);
        }
      } catch (err) {
        setErrorMsg('Không tải được cấu hình AI trả lời.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/reply-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            styles: cfg.styles,
            knowledgeDocs: cfg.knowledgeDocs,
            autoReply: cfg.autoReply,
            maxReplyWords: cfg.maxReplyWords,
          },
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSavedMsg('Đã lưu cấu hình AI trả lời tự động!');
        setTimeout(() => setSavedMsg(null), 3000);
      } else {
        setErrorMsg(data.message || 'Lưu thất bại.');
      }
    } catch (err) {
      setErrorMsg('Lỗi kết nối khi lưu cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Style CRUD ---------- */
  const openNewStyle = () => {
    setStyleDraft(DEFAULT_STYLE_EDITS);
    setEditingStyle(null);
    setShowStyleEditor(true);
  };

  const openEditStyle = (s: AiReplyStyle) => {
    setStyleDraft({ name: s.name, emoji: s.emoji, tone: s.tone, instructions: s.instructions || '', isActive: s.isActive });
    setEditingStyle(s);
    setShowStyleEditor(true);
  };

  const saveStyle = () => {
    if (!styleDraft.name.trim() || !styleDraft.tone.trim()) {
      setErrorMsg('Phong cách cần có tên và mô tả giọng văn.');
      return;
    }
    setErrorMsg(null);
    if (editingStyle) {
      setCfg((prev) => ({
        ...prev,
        styles: prev.styles.map((s) => (s.id === editingStyle.id ? { ...s, ...styleDraft } : s)),
      }));
    } else {
      setCfg((prev) => ({
        ...prev,
        styles: [...prev.styles, { ...styleDraft, id: `style-${Date.now()}` }],
      }));
    }
    setShowStyleEditor(false);
  };

  const toggleStyle = (id: string) => {
    const target = cfg.styles.find((s) => s.id === id);
    if (target?.isActive && cfg.styles.filter((s) => s.isActive).length <= 1) {
      setErrorMsg('Cần ít nhất 1 phong cách hoạt động.');
      setTimeout(() => setErrorMsg(null), 3000);
      return;
    }
    setCfg((prev) => ({
      ...prev,
      styles: prev.styles.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s)),
    }));
  };

  const deleteStyle = (id: string) => {
    setCfg((prev) => ({ ...prev, styles: prev.styles.filter((s) => s.id !== id) }));
  };

  /* ---------- Knowledge: import URL / paste ---------- */
  const handleImportUrl = async () => {
    const url = importUrl.trim();
    if (!url) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (data.success) {
        const doc: AiKnowledgeDoc = {
          id: `doc-${Date.now()}`,
          title: data.title || url,
          url,
          text: data.text || '',
          origin: 'web',
          isActive: true,
          charCount: (data.text || '').length,
          createdAt: new Date().toISOString(),
        };
        setCfg((prev) => ({ ...prev, knowledgeDocs: [doc, ...prev.knowledgeDocs] }));
        setImportUrl('');
        if (!data.text) setErrorMsg(data.message || 'Không trích xuất được nội dung từ trang này.');
      } else {
        setErrorMsg(data.message || 'Không import được URL.');
      }
    } catch (err) {
      setErrorMsg('Lỗi kết nối khi import URL.');
    } finally {
      setImporting(false);
    }
  };

  const handlePaste = () => {
    const text = pasteText.trim();
    if (!text) return;
    setPasting(true);
    const doc: AiKnowledgeDoc = {
      id: `doc-${Date.now()}`,
      title: text.slice(0, 60).replace(/\s+/g, ' ').trim() || 'Nội dung dán thủ công',
      text: text.length > 30000 ? text.slice(0, 30000) : text,
      origin: 'paste',
      isActive: true,
      charCount: text.length,
      createdAt: new Date().toISOString(),
    };
    setCfg((prev) => ({ ...prev, knowledgeDocs: [doc, ...prev.knowledgeDocs] }));
    setPasteText('');
    setPasting(false);
  };

  const toggleDoc = (id: string) => {
    setCfg((prev) => ({
      ...prev,
      knowledgeDocs: prev.knowledgeDocs.map((d) => (d.id === id ? { ...d, isActive: !d.isActive } : d)),
    }));
  };

  const deleteDoc = (id: string) => {
    setCfg((prev) => ({ ...prev, knowledgeDocs: prev.knowledgeDocs.filter((d) => d.id !== id) }));
  };

  /* ---------- Toggle post as knowledge ---------- */
  const togglePostKnowledge = async (post: KnowledgePostItem) => {
    const next = !post.useAsKnowledge;
    const optimistic = (prev: KnowledgePostItem[]) =>
      prev.map((p) => (p.id === post.id ? { ...p, useAsKnowledge: next } : p));
    setKnowledgePosts(optimistic);
    try {
      await fetch(`/api/posts/${encodeURIComponent(post.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useAsKnowledge: next }),
      });
      setSavedMsg(next ? 'Bài viết đã tham gia kho dữ liệu AI trả lời!' : 'Đã bỏ đánh dấu bài viết.');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err) {
      setKnowledgePosts(optimistic);
      setErrorMsg('Lỗi khi cập nhật bài viết.');
    }
  };

  /* ---------- Test ---------- */
  const handleTest = async () => {
    if (!testQuestion.trim() || testing) return;
    setTesting(true);
    setErrorMsg(null);
    const activeStyle = cfg.styles.find((s) => s.isActive) || cfg.styles[0];
    try {
      const res = await fetch('/api/ai/cskh-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recentMessages: [{ direction: 'inbound', text: testQuestion, senderName: 'Khách hàng' }],
          customerName: 'Khách hàng',
          style: activeStyle ? { ...activeStyle, isActive: true } : undefined,
          maxReplyWords: cfg.maxReplyWords,
          aiModel,
        }),
      });
      const data = await res.json();
      if (data.success && data.replies?.length) {
        setTestReplies(data.replies);
      } else {
        setErrorMsg(data.message || 'Chưa tạo được câu trả lời thử.');
      }
    } catch (err) {
      setErrorMsg('Lỗi kết nối AI khi thử.');
    } finally {
      setTesting(false);
    }
  };

  const activeCount = cfg.styles.filter((s) => s.isActive).length;
  const activeDocCount = cfg.knowledgeDocs.filter((d) => d.isActive).length;
  const activePostCount = knowledgePosts.filter((p) => p.useAsKnowledge).length;

  if (loading) {
    return (
      <div className="card p-10 my-4 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
        <span className="text-xs font-bold uppercase tracking-widest">Đang tải cấu hình AI trả lời...</span>
      </div>
    );
  }

  return (
    <div className="card p-6 my-4 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3 pb-6 border-b border-slate-800">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 flex items-center justify-center font-bold text-white shadow-lg shadow-violet-500/25">
          <Bot className="w-5 h-5" />
        </div>
        <div>
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">AI Response Engine</span>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight">Cấu Hình AI Trả Lời Tự Động</h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Chọn phong cách &amp; kho dữ liệu (bài viết có giá / web) — AI sẽ tự tìm và trả lời khách hàng trong tab CSKH
          </p>
        </div>
        <div className="ml-auto hidden sm:flex flex-col items-end gap-1">
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary font-bold px-5 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Lưu Cấu Hình</span>
          </button>
          {savedMsg && (
            <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {savedMsg}
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold flex items-center gap-2 rounded-lg">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ---- Auto-reply master toggle ---- */}
      <div className={`rounded-xl border p-4 transition-all ${cfg.autoReply ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-slate-900 border-slate-700'}`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setCfg((prev) => ({ ...prev, autoReply: !prev.autoReply }))}
            className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${cfg.autoReply ? 'bg-emerald-500' : 'bg-slate-700'}`}
            aria-label="Bật/tắt trả lời tự động"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${cfg.autoReply ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <Zap className={`w-4 h-4 ${cfg.autoReply ? 'text-emerald-400' : 'text-slate-500'}`} />
              <span className={`text-sm font-bold ${cfg.autoReply ? 'text-emerald-300' : 'text-slate-200'}`}>
                Trả lời tự động: {cfg.autoReply ? 'ĐANG BẬT' : 'ĐANG TẮT'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Khi khách gửi tin mới, server tự sinh và tự gửi câu trả lời theo phong cách hoạt động,
              dựa trên các bài viết đánh dấu làm dữ liệu. Không cần mở app.
            </p>
          </div>
        </div>

        {cfg.autoReply && (
          <>
          <div className="mt-4 grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                Giới hạn độ dài câu trả lời
              </label>
              <select
                value={cfg.maxReplyWords}
                onChange={(e) => setCfg((prev) => ({ ...prev, maxReplyWords: Number(e.target.value) }))}
                className="w-full bg-slate-800 border border-slate-600 rounded-lg text-xs text-slate-200 py-2 px-2 focus:outline-none focus:border-blue-500"
              >
                <option value={30}>~30 từ (ngắn gọn)</option>
                <option value={50}>~50 từ (mặc định)</option>
                <option value={80}>~80 từ (chi tiết)</option>
              </select>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 mt-2 flex items-start gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            Auto-reply sẽ dùng quyền Facebook Messenger của Page đã đăng nhập ở tab Cấu Hình API.
            Chỉ gửi được trong 24h sau tin cuối của khách.
          </p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* ---- Phong cách trả lời ---- */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 space-y-3 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300 flex items-center gap-2">
                <MessageCircleReply className="w-4 h-4 text-violet-400" />
                Phong cách trả lời
              </h3>
              <p className="text-[10px] text-slate-500 mt-0.5">{activeCount} phong cách đang hoạt động · bấm để sửa</p>
            </div>
            <button
              onClick={openNewStyle}
              className="flex items-center gap-1.5 text-[10px] font-bold text-blue-400 border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 px-2.5 py-1.5 rounded-lg transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm phong cách
            </button>
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {cfg.styles.length === 0 && (
              <div className="p-6 text-center text-slate-500 border border-dashed border-slate-700 rounded-xl text-xs">
                Chưa có phong cách nào. Nhấn "Thêm phong cách" để tạo.
              </div>
            )}
            {cfg.styles.map((s) => (
              <div
                key={s.id}
                onClick={() => openEditStyle(s)}
                className={`p-3 border rounded-xl transition-all cursor-pointer group ${
                  s.isActive ? 'bg-slate-900 border-slate-600 hover:border-violet-500/60' : 'bg-slate-900/50 border-slate-800 opacity-60 hover:opacity-90'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="text-xl leading-none mt-0.5 select-none">{s.emoji || '💬'}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-100 truncate">{s.name}</span>
                      {s.isActive ? (
                        <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full">
                          Hoạt động
                        </span>
                      ) : (
                        <span className="bg-slate-700/50 text-slate-400 border border-slate-700 text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full">
                          Tắt
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">Giọng văn: {s.tone}</p>
                    {s.instructions && (
                      <p className="text-[10px] text-slate-500 mt-1 line-clamp-2 italic">Hướng dẫn: {s.instructions}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); toggleStyle(s.id); }}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                        s.isActive ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400' : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                      title={s.isActive ? 'Tắt phong cách' : 'Bật phong cách'}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); deleteStyle(s.id); }}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-slate-700 bg-slate-800 text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/40 transition-colors cursor-pointer"
                      title="Xóa phong cách"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Style editor inline */}
          {showStyleEditor && (
            <div className="p-4 border border-violet-500/30 bg-slate-900 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                  {editingStyle ? 'Sửa phong cách' : 'Phong cách mới'}
                </h4>
                <button onClick={() => setShowStyleEditor(false)} className="text-slate-500 hover:text-slate-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-[64px_1fr] gap-2">
                <div>
                  <label className="block text-[9px] font-bold uppercase tracking-widest text-slate-500 mb-1">Emoji</label>
                  <input
                    value={styleDraft.emoji}
                    onChange={(e) => setStyleDraft((p) => ({ ...p, emoji: e.target.value }))}
                    className="w-full input-dark py-2 px-2 text-center text-lg"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-bold uppercase tracking-widest text-slate-500 mb-1">Tên phong cách</label>
                  <input
                    value={styleDraft.name}
                    onChange={(e) => setStyleDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder="VD: Thân thiện & Chốt đơn"
                    className="w-full input-dark py-2 px-3 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[9px] font-bold uppercase tracking-widest text-slate-500 mb-1">Mô tả giọng văn</label>
                <input
                  value={styleDraft.tone}
                  onChange={(e) => setStyleDraft((p) => ({ ...p, tone: e.target.value }))}
                  placeholder="VD: thân thiện, gần gũi, khéo chốt đơn"
                  className="w-full input-dark py-2 px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-[9px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                  Hướng dẫn riêng cho AI (tùy chọn)
                </label>
                <textarea
                  value={styleDraft.instructions}
                  onChange={(e) => setStyleDraft((p) => ({ ...p, instructions: e.target.value }))}
                  placeholder="VD: Xưng hô dạ/ạ, dựa vào giá trong bài viết để chốt đơn..."
                  className="w-full input-dark p-2.5 text-xs min-h-[70px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowStyleEditor(false)}
                  className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  onClick={saveStyle}
                  className="btn-primary px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-lg cursor-pointer"
                >
                  {editingStyle ? 'Cập nhật' : 'Thêm'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ---- Kho kiến thức ---- */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 space-y-3 flex flex-col overflow-hidden">
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-400" />
            Kho dữ liệu AI trả lời
          </h3>
          <p className="text-[10px] text-slate-500 -mt-1">
            {activePostCount} bài viết đánh dấu · {activeDocCount} nguồn web/paste đang dùng
          </p>

          {/* Bài viết từ ContentStudio */}
          <div className="rounded-xl border border-slate-700 bg-slate-900 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Từ bài viết của bạn</span>
            </div>
            {knowledgePosts.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Chưa có bài viết nào. Trong tab <b className="text-slate-300">Tạo Bài AI</b>, tick ô
                "Dùng nội dung này làm dữ liệu AI trả lời" trước khi đăng/lưu bài (giá, sản phẩm, chính sách).
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
                {knowledgePosts.map((p) => {
                  const marked = !!p.useAsKnowledge;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePostKnowledge(p)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        marked ? 'border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10' : 'border-slate-700 bg-slate-800/50 hover:border-slate-500'
                      }`}
                      title={marked ? 'Đang làm dữ liệu AI — bấm để bỏ' : 'Chưa dùng — bấm để đánh dấu làm dữ liệu AI'}
                    >
                      <span className={`w-4 h-4 rounded flex items-center justify-center border-2 flex-shrink-0 transition-colors ${
                        marked ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500 bg-slate-800'
                      }`}>
                        {marked && <Check className="w-3 h-3 text-white" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="text-[11px] font-bold text-slate-200 block truncate">{p.topic || 'Bài viết'}</span>
                        <span className="text-[10px] text-slate-500 block truncate">{p.content || ''}</span>
                      </span>
                      <span className={`text-[8px] font-bold uppercase tracking-widest flex-shrink-0 ${marked ? 'text-emerald-400' : 'text-slate-500'}`}>{p.status}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Import URL */}
          <div className="rounded-xl border border-slate-700 bg-slate-900 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Import từ web (URL)</span>
            </div>
            <div className="flex gap-2">
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://... (trang giá / sản phẩm / chính sách)"
                className="flex-1 input-dark py-2 px-3 text-xs"
              />
              <button
                onClick={handleImportUrl}
                disabled={!importUrl.trim() || importing}
                className="btn-primary flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-3 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LinkIcon className="w-3.5 h-3.5" />}
                Import
              </button>
            </div>
            <div className="flex gap-2">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Hoặc dán trực tiếp nội dung (giá, sản phẩm, FAQ)..."
                className="flex-1 input-dark p-2.5 text-xs min-h-[64px]"
              />
              <button
                onClick={handlePaste}
                disabled={!pasteText.trim() || pasting}
                className="border border-slate-600 hover:bg-slate-800 text-slate-200 flex items-center text-[10px] font-bold uppercase tracking-widest px-3 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Thêm
              </button>
            </div>

            {cfg.knowledgeDocs.length > 0 && (
              <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1 pt-1">
                {cfg.knowledgeDocs.map((d) => (
                  <div key={d.id} className="flex items-start gap-2.5 p-2 rounded-lg border border-slate-700 bg-slate-800/50">
                    <button
                      type="button"
                      onClick={() => toggleDoc(d.id)}
                      className={`w-4 h-4 mt-0.5 rounded flex items-center justify-center border-2 flex-shrink-0 transition-colors cursor-pointer ${
                        d.isActive ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500 bg-slate-800'
                      }`}
                      title={d.isActive ? 'Đang dùng — bấm để tắt' : 'Đang tắt — bấm để dùng'}
                    >
                      {d.isActive && <Check className="w-3 h-3 text-white" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <span className="text-[11px] font-bold text-slate-200 block truncate">
                        {d.origin === 'web' ? <Globe className="w-3 h-3 inline mr-1 text-blue-400" /> : <BookOpen className="w-3 h-3 inline mr-1 text-violet-400" />}
                        {d.title}
                      </span>
                      <span className="text-[10px] text-slate-500 block truncate">{(d.text || '').slice(0, 90)}…</span>
                      <span className="text-[9px] text-slate-600 font-mono">{d.charCount} ký tự · {d.createdAt?.slice(0, 10)}</span>
                    </div>
                    <button
                      onClick={() => deleteDoc(d.id)}
                      className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer flex-shrink-0"
                      title="Xóa nguồn này"
                    >
                      <Trash2 className="w-3.5 h-3.5 mt-0.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ---- Test panel ---- */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 space-y-3 flex flex-col">
          <div className="flex items-center gap-2 flex-wrap">
            <Send className="w-4 h-4 text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">Thử sinh câu trả lời</h3>
            <span className="text-[9px] text-slate-500 ml-auto">Phong cách: <b className="text-violet-300">{cfg.styles.find((s) => s.isActive)?.name || 'Chưa có'}</b></span>
          </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={testQuestion}
            onChange={(e) => setTestQuestion(e.target.value)}
            placeholder="Nhập câu hỏi thử, VD: Set này giá bao nhiêu vậy?"
            className="flex-1 input-dark py-2 px-3 text-xs"
          />
          <button
            onClick={handleTest}
            disabled={!testQuestion.trim() || testing}
            className="btn-primary flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-50 cursor-pointer"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Tạo 3 mẫu
          </button>
        </div>
        {testReplies.length > 0 && (
          <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
            {testReplies.map((r, i) => (
              <div key={i} className="p-2.5 border border-slate-700 bg-slate-800/50 rounded-lg text-xs text-slate-300">
                <span className="text-[9px] font-bold uppercase text-blue-400 mr-2">Mẫu #{i + 1}</span>
                {r}
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Mobile save */}
      <div className="sm:hidden">
        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full btn-primary font-bold py-2.5 text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Lưu Cấu Hình
        </button>
      </div>
    </div>
  );
};
