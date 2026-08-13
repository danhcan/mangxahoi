import React, { useState } from 'react';
import {
  ThumbsUp,
  MessageSquare,
  Share2,
  Globe,
  MoreHorizontal,
  Smartphone,
  Monitor,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';
import { FacebookConfig } from '../types';

interface PostPreviewProps {
  content: string;
  imageUrl?: string;
  videoUrl?: string;
  config: FacebookConfig;
  scheduledTime?: string;
}

export const PostPreview: React.FC<PostPreviewProps> = ({
  content,
  imageUrl,
  videoUrl,
  config,
  scheduledTime,
}) => {
  const [viewMode, setViewMode] = useState<'mobile' | 'desktop'>('mobile');

  // Format content with linebreaks and hashtags
  const formattedContent = content || 'Nội dung bài viết sẽ hiển thị trực quan tại đây...';

  const timeDisplay = scheduledTime
    ? `Lên lịch: ${new Date(scheduledTime).toLocaleString('vi-VN')}`
    : 'Vừa xong';

  return (
    <div className="card p-4 flex flex-col h-full">
      {/* Header Controls */}
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-xl font-black text-blue-500">03</span>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Preview Deck</span>
            <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">Live Feed Simulation</span>
          </div>
        </div>

        {/* Device Switcher */}
        <div className="flex items-center gap-1 border border-slate-700 p-0.5 rounded-lg bg-slate-800/60">
          <button
            onClick={() => setViewMode('mobile')}
            className={`px-2 py-1 text-[9px] font-bold uppercase tracking-widest transition-all flex items-center gap-1 rounded-md ${
              viewMode === 'mobile'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Xem giao diện Di Động"
          >
            <Smartphone className="w-3 h-3" />
            <span className="hidden sm:inline">Mobile</span>
          </button>
          <button
            onClick={() => setViewMode('desktop')}
            className={`px-2 py-1 text-[9px] font-bold uppercase tracking-widest transition-all flex items-center gap-1 rounded-md ${
              viewMode === 'desktop'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Xem giao diện Máy Tính"
          >
            <Monitor className="w-3 h-3" />
            <span className="hidden sm:inline">Desktop</span>
          </button>
        </div>
      </div>

      {/* Facebook Post Frame Container */}
      <div className="flex-1 flex justify-center items-center overflow-y-auto p-4 bg-slate-900/60 border border-slate-800 rounded-xl">
        <div
          className={`bg-slate-900 text-slate-100 border border-slate-700 transition-all overflow-hidden rounded-xl shadow-xl ${
            viewMode === 'mobile' ? 'w-full max-w-[380px]' : 'w-full max-w-[540px]'
          }`}
        >
          {/* Post Header */}
          <div className="p-3 flex items-start justify-between border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <img
                src={config.pageAvatar}
                alt={config.pageName}
                className="w-10 h-10 rounded-full object-cover border border-slate-700"
              />
              <div>
                <div className="flex items-center gap-1">
                  <span className="font-bold text-sm text-slate-100 hover:underline cursor-pointer">
                    {config.pageName}
                  </span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" />
                </div>
                <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                  <span>{timeDisplay}</span>
                  <span>•</span>
                  <Globe className="w-3 h-3 text-slate-500" />
                </div>
              </div>
            </div>

            <button className="text-slate-500 hover:text-slate-200 p-1">
              <MoreHorizontal className="w-5 h-5" />
            </button>
          </div>

          {/* Post Content Area */}
          <div className="px-3.5 py-3">
            <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap p-1 rounded">
              {formattedContent}
            </div>
          </div>

          {/* Post Media Attachment — ưu tiên video nếu có */}
          {videoUrl ? (
            <div className="relative bg-black overflow-hidden max-h-[400px] border-t border-b border-slate-800">
              <video
                src={videoUrl}
                controls
                playsInline
                poster={imageUrl || undefined}
                className="w-full h-auto object-cover max-h-[380px] bg-black"
              />
            </div>
          ) : imageUrl ? (
            <div className="relative bg-black overflow-hidden max-h-[400px] border-t border-b border-slate-800">
              <img
                src={imageUrl}
                alt="Facebook Attachment"
                className="w-full h-auto object-cover max-h-[380px]"
              />
            </div>
          ) : (
            <div className="mx-3 my-2 border border-dashed border-slate-600 rounded-lg p-4 bg-slate-800/40 text-center text-slate-500 flex flex-col items-center justify-center gap-1">
              <ImageIcon className="w-5 h-5 text-slate-500" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Chưa đính kèm hình ảnh</span>
            </div>
          )}

          {/* Engagement Count Summary */}
          <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-medium">
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded-full bg-blue-600 flex items-center justify-center text-white text-[9px]">
                <ThumbsUp className="w-2.5 h-2.5 fill-current" />
              </div>
              <span>128 lượt thích</span>
            </div>
            <div className="flex gap-3">
              <span>24 bình luận</span>
              <span>12 chia sẻ</span>
            </div>
          </div>

          {/* Facebook Action Bar Buttons */}
          <div className="px-1 py-1 flex items-center justify-around border-t border-slate-800 text-slate-300 font-bold text-[11px]">
            <button className="flex-1 py-1.5 hover:bg-slate-800 flex items-center justify-center gap-1.5 transition-colors rounded-lg">
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>Thích</span>
            </button>
            <button className="flex-1 py-1.5 hover:bg-slate-800 flex items-center justify-center gap-1.5 transition-colors rounded-lg">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Bình luận</span>
            </button>
            <button className="flex-1 py-1.5 hover:bg-slate-800 flex items-center justify-center gap-1.5 transition-colors rounded-lg">
              <Share2 className="w-3.5 h-3.5" />
              <span>Chia sẻ</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
