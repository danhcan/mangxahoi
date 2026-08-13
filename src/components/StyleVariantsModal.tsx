import React, { useState } from 'react';
import {
  Layers,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  Smile,
  Briefcase,
  BookOpen,
  HelpCircle,
  ShoppingCart,
  Loader2,
} from 'lucide-react';
import { StyleVariant } from '../types';

interface StyleVariantsModalProps {
  topic: string;
  originalDraft?: string;
  onSelectVariant: (content: string, tone: string) => void;
  onGenerateVariants: (topic: string, draft: string) => Promise<StyleVariant[]>;
}

export const StyleVariantsModal: React.FC<StyleVariantsModalProps> = ({
  topic: initialTopic,
  originalDraft: initialDraft = '',
  onSelectVariant,
  onGenerateVariants,
}) => {
  const [topic, setTopic] = useState(initialTopic || 'Khóa học AI Automation 2026');
  const [draft, setDraft] = useState(initialDraft);
  const [loading, setLoading] = useState(false);
  const [variants, setVariants] = useState<StyleVariant[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const getStyleIcon = (styleName: string) => {
    if (styleName.includes('Hài hước')) return <Smile className="w-4 h-4 text-blue-400" />;
    if (styleName.includes('Chuyên gia')) return <Briefcase className="w-4 h-4 text-slate-200" />;
    if (styleName.includes('Kể chuyện')) return <BookOpen className="w-4 h-4 text-emerald-400" />;
    if (styleName.includes('Tò mò') || styleName.includes('Tranh cãi')) return <HelpCircle className="w-4 h-4 text-indigo-400" />;
    return <ShoppingCart className="w-4 h-4 text-rose-400" />;
  };

  const handleGenerate = async () => {
    if (!topic.trim()) return;
    setLoading(true);
    try {
      const res = await onGenerateVariants(topic, draft);
      setVariants(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="card p-6 max-w-6xl mx-auto my-4">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 mb-6 border-b border-slate-800">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
          5V
        </div>
        <div>
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Style Experimentation</span>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight flex items-center gap-2">
            AI Biến Đổi 5 Phong Cách Bài Viết (A/B Testing)
          </h2>
          <p className="text-xs text-slate-400">
            Biến 1 ý tưởng thô thành 5 góc nhìn hoàn toàn khác biệt để tìm phong cách chạm đúng tệp khách hàng nhất.
          </p>
        </div>
      </div>

      {/* Input Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
            Chủ đề / Sản phẩm cần viết
          </label>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Ví dụ: Khóa học AI Marketing, Áo sơ mi nam, Mỹ phẩm..."
            className="w-full input-dark px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
            Nội dung thô ban đầu (Tùy chọn)
          </label>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Dán bài viết cũ hoặc các ý chính muốn thể hiện..."
            className="w-full input-dark px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end mb-8">
        <button
          onClick={handleGenerate}
          disabled={loading || !topic.trim()}
          className="btn-primary font-bold px-6 py-3 text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang AI khởi tạo 5 góc nhìn...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Tạo Ngay 5 Biến Thể Phong Cách</span>
            </>
          )}
        </button>
      </div>

      {/* Results Display Grid */}
      {variants.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {variants.map((v, idx) => (
            <div
              key={idx}
              className="bg-slate-900 border border-slate-700 rounded-xl p-5 flex flex-col justify-between hover:border-blue-500/40 transition-all shadow-lg group"
            >
              <div>
                {/* Variant Header */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    {getStyleIcon(v.styleName)}
                    <div>
                      <h3 className="font-bold text-sm text-slate-100">{v.styleName}</h3>
                      <span className="text-[10px] text-slate-500 font-medium">{v.description}</span>
                    </div>
                  </div>
                  <span className="text-[9px] bg-blue-500/15 text-blue-300 border border-blue-500/30 font-bold px-2 py-0.5 uppercase tracking-widest rounded-full">
                    Góc #{idx + 1}
                  </span>
                </div>

                {/* Content text */}
                <div className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap max-h-[220px] overflow-y-auto pr-1 mb-4 font-normal">
                  {v.content}
                </div>

                {/* Hashtags */}
                <div className="flex flex-wrap gap-1 mb-4">
                  {v.hashtags.map((tag, i) => (
                    <span key={i} className="text-[9px] font-bold text-blue-300 bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 uppercase rounded-full">
                      #{tag.replace(/^#/, '')}
                    </span>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-3 border-t border-slate-800">
                <button
                  onClick={() => handleCopy(`v-${idx}`, v.content)}
                  className="flex-1 border border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-200 text-[10px] font-bold uppercase tracking-widest py-2 px-3 flex items-center justify-center gap-1.5 transition-colors rounded-lg"
                >
                  {copiedId === `v-${idx}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => onSelectVariant(v.content, v.tone)}
                  className="flex-1 btn-primary text-[10px] font-bold uppercase tracking-widest py-2 px-3 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Select</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !loading && (
          <div className="border border-dashed border-slate-700 rounded-xl p-10 text-center bg-slate-900/40">
            <Layers className="w-8 h-8 text-slate-600 mx-auto mb-3" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">Chưa có bản biến thể nào được tạo</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Nhập chủ đề ở trên và bấm "Tạo Ngay 5 Biến Thể" để AI sáng tạo 5 góc viết bài Marketing khác nhau.
            </p>
          </div>
        )
      )}
    </div>
  );
};
