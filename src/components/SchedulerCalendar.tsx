import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle2,
  FileText,
  Send,
  Trash2,
  ExternalLink,
  Search,
  Eye,
  AlertCircle,
  ThumbsUp,
  MessageSquare,
  Share2,
  Plus,
} from 'lucide-react';
import { FacebookPost } from '../types';

interface SchedulerCalendarProps {
  posts: FacebookPost[];
  onPublishNow: (id: string) => void;
  onDeletePost: (id: string) => void;
  onSelectPostToEdit: (post: FacebookPost) => void;
  onNewPostClick: () => void;
}

export const SchedulerCalendar: React.FC<SchedulerCalendarProps> = ({
  posts,
  onPublishNow,
  onDeletePost,
  onSelectPostToEdit,
  onNewPostClick,
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredPosts = posts.filter((post) => {
    const matchesStatus = filterStatus === 'all' || post.status === filterStatus;
    const matchesSearch =
      post.topic.toLowerCase().includes(searchQuery.toLowerCase()) ||
      post.content.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const getStatusBadge = (status: FacebookPost['status']) => {
    switch (status) {
      case 'published':
        return (
          <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[9px] font-bold uppercase tracking-widest px-2.5 py-0.5 flex items-center gap-1 rounded-full">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            <span>Published</span>
          </span>
        );
      case 'scheduled':
        return (
          <span className="bg-amber-500/10 text-amber-300 border border-amber-500/25 text-[9px] font-bold uppercase tracking-widest px-2.5 py-0.5 flex items-center gap-1 rounded-full">
            <Clock className="w-3 h-3 text-amber-400" />
            <span>Scheduled</span>
          </span>
        );
      case 'draft':
        return (
          <span className="bg-slate-700/30 text-slate-300 border border-slate-600 text-[9px] font-bold uppercase tracking-widest px-2.5 py-0.5 flex items-center gap-1 rounded-full">
            <FileText className="w-3 h-3 text-slate-400" />
            <span>Draft</span>
          </span>
        );
      case 'failed':
        return (
          <span className="bg-rose-500/10 text-rose-300 border border-rose-500/25 text-[9px] font-bold uppercase tracking-widest px-2.5 py-0.5 flex items-center gap-1 rounded-full">
            <AlertCircle className="w-3 h-3 text-rose-400" />
            <span>Failed</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="card p-6 my-4">
      {/* Top Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-slate-800 gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
            SCH
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Queue & Distribution</span>
            <h2 className="text-xl font-bold text-slate-100 tracking-tight">Quản Lý & Lịch Biểu Đăng Bài</h2>
          </div>
        </div>

        <button
          onClick={onNewPostClick}
          className="btn-primary font-bold px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all shadow-lg cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Post Entry</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 my-6">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 bg-slate-800/60 p-1 border border-slate-700 rounded-lg w-full sm:w-auto overflow-x-auto">
          {[
            { id: 'all', label: 'Tất Cả' },
            { id: 'scheduled', label: 'Đã Lên Lịch' },
            { id: 'published', label: 'Đã Đăng' },
            { id: 'draft', label: 'Bản Nháp' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap rounded-md ${
                filterStatus === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Field */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm bài viết..."
            className="w-full input-dark pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Posts Table / Card List */}
      {filteredPosts.length > 0 ? (
        <div className="space-y-4">
          {filteredPosts.map((post) => (
            <div
              key={post.id}
              className="bg-slate-900 border border-slate-700 rounded-xl p-4 md:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:border-blue-500/40 transition-all shadow group"
            >
              {/* Post Info Left */}
              <div className="flex items-start gap-4 flex-1">
                {post.imageUrl ? (
                  <img
                    src={post.imageUrl}
                    alt={post.topic}
                    className="w-16 h-16 md:w-20 md:h-20 object-cover rounded-lg border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 md:w-20 md:h-20 bg-slate-800 rounded-lg border border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                    <FileText className="w-8 h-8" />
                  </div>
                )}

                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-sm text-slate-100 truncate max-w-md">{post.topic}</h3>
                    {getStatusBadge(post.status)}
                  </div>

                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {post.content}
                  </p>

                  <div className="flex items-center gap-4 text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                    {post.scheduledTime && (
                      <span className="flex items-center gap-1 text-amber-300">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Lịch: {new Date(post.scheduledTime).toLocaleString('vi-VN')}</span>
                      </span>
                    )}

                    {post.publishedTime && (
                      <span className="flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Đã đăng: {new Date(post.publishedTime).toLocaleString('vi-VN')}</span>
                      </span>
                    )}

                    {post.fbPermalinkUrl && (
                      <a
                        href={post.fbPermalinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-400 underline flex items-center gap-1"
                      >
                        <span>Meta Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {/* Metrics if published */}
                  {post.metrics && post.status === 'published' && (
                    <div className="flex items-center gap-4 pt-1 text-[10px] font-bold text-slate-400">
                      <span className="flex items-center gap-1 text-slate-200">
                        <ThumbsUp className="w-3 h-3 text-blue-400" />
                        <span>{post.metrics.likes}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-200">
                        <MessageSquare className="w-3 h-3 text-blue-400" />
                        <span>{post.metrics.comments}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-200">
                        <Share2 className="w-3 h-3 text-blue-400" />
                        <span>{post.metrics.shares}</span>
                      </span>
                      <span className="text-slate-500">• Reach: {post.metrics.reach.toLocaleString()}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons Right */}
              <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                {post.status !== 'published' && (
                  <button
                    onClick={() => onPublishNow(post.id)}
                    className="btn-primary font-bold text-[10px] uppercase tracking-widest px-3 py-2 flex items-center gap-1 transition-colors"
                    title="Đăng ngay bài này lên Facebook"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish</span>
                  </button>
                )}

                <button
                  onClick={() => onSelectPostToEdit(post)}
                  className="border border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-200 text-[10px] font-bold uppercase tracking-widest px-3 py-2 flex items-center gap-1 transition-colors rounded-lg"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  onClick={() => onDeletePost(post.id)}
                  className="border border-slate-600 bg-slate-800/50 hover:bg-rose-500/20 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 text-[10px] font-bold p-2 rounded-lg transition-colors"
                  title="Xóa bài đăng"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="border border-dashed border-slate-700 rounded-xl p-12 text-center bg-slate-900/40">
          <Calendar className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">Không tìm thấy bài viết nào</h3>
          <p className="text-xs text-slate-500 mt-1">
            Hãy thử thay đổi bộ lọc tìm kiếm hoặc tạo bài viết AI mới ngay.
          </p>
        </div>
      )}
    </div>
  );
};
