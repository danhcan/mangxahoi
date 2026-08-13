import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  CheckCircle2,
  Bot,
  Loader2,
} from 'lucide-react';
import { CommentItem, FacebookPost } from '../types';

interface AutoCommentStudioProps {
  posts: FacebookPost[];
  onReplyComment: (postId: string, commentId: string, replyText: string) => void;
  aiModel?: string;
}

export const AutoCommentStudio: React.FC<AutoCommentStudioProps> = ({
  posts,
  onReplyComment,
  aiModel = '@cf/meta/llama-3.1-8b-instruct-fp8',
}) => {
  // Collect all comments across published posts
  const publishedPosts = posts.filter((p) => p.status === 'published' && p.comments && p.comments.length > 0);

  const [selectedPostId, setSelectedPostId] = useState<string>(publishedPosts[0]?.id || posts[0]?.id || '');
  const [selectedComment, setSelectedComment] = useState<CommentItem | null>(
    publishedPosts[0]?.comments?.[0] || null
  );

  const [replyTone, setReplyTone] = useState('Thân thiện & Chốt đơn');
  const [generatedReplies, setGeneratedReplies] = useState<string[]>([]);
  const [activeReplyInput, setActiveReplyInput] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const currentPost = posts.find((p) => p.id === selectedPostId);

  const handleGenerateReplies = async (comment: CommentItem) => {
    if (!currentPost) return;
    setIsGenerating(true);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/ai/auto-reply-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postContent: currentPost.content,
          commentText: comment.commentText,
          replyTone,
          aiModel,
        }),
      });
      const data = await res.json();
      if (data.success && data.replies) {
        setGeneratedReplies(data.replies);
        setActiveReplyInput(data.replies[0] || '');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendReply = (commentId: string) => {
    if (!activeReplyInput.trim() || !selectedPostId) return;
    onReplyComment(selectedPostId, commentId, activeReplyInput);
    setSuccessMsg('Đã gửi phản hồi comment thành công!');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  return (
    <div className="card p-6 my-4">
      {/* Header */}
      <div className="flex items-center gap-3 pb-6 border-b border-slate-800">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
          CM
        </div>
        <div>
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Response Engine</span>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight">AI Trả Lời Comment Khách Hàng Tự Động</h2>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
        {/* Left Column: Select Published Post & Comment List */}
        <div className="lg:col-span-5 space-y-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
              Select Published Post
            </label>
            <select
              value={selectedPostId}
              onChange={(e) => {
                setSelectedPostId(e.target.value);
                const p = posts.find((item) => item.id === e.target.value);
                if (p && p.comments && p.comments.length > 0) {
                  setSelectedComment(p.comments[0]);
                }
              }}
              className="w-full input-dark py-2.5 px-3 text-sm"
            >
              {publishedPosts.map((post) => (
                <option key={post.id} value={post.id}>
                  {post.topic} ({post.comments?.length || 0} bình luận)
                </option>
              ))}
            </select>
          </div>

          {/* Comments list for this post */}
          <div className="space-y-3">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Customer Feed Comments
            </label>

            {currentPost && currentPost.comments && currentPost.comments.length > 0 ? (
              currentPost.comments.map((comment) => {
                const isActive = selectedComment?.id === comment.id;
                return (
                  <div
                    key={comment.id}
                    onClick={() => {
                      setSelectedComment(comment);
                      if (comment.aiReply) setActiveReplyInput(comment.aiReply);
                    }}
                    className={`p-3.5 border rounded-xl transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-500/10 border-blue-500/40 shadow-lg shadow-blue-500/10'
                        : 'bg-slate-900 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={comment.userAvatar}
                          alt={comment.userName}
                          className="w-8 h-8 rounded-full object-cover border border-slate-600"
                        />
                        <div>
                          <span className={`font-bold text-xs block ${isActive ? 'text-blue-300' : 'text-slate-200'}`}>
                            {comment.userName}
                          </span>
                          <span className={`text-[10px] ${isActive ? 'text-slate-400' : 'text-slate-500'}`}>
                            {comment.timestamp}
                          </span>
                        </div>
                      </div>

                      {comment.isReplied ? (
                        <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 flex items-center gap-1 rounded-full">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>Replied</span>
                        </span>
                      ) : (
                        <span className="bg-amber-500/10 text-amber-300 border border-amber-500/25 text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full">
                          Pending
                        </span>
                      )}
                    </div>

                    <p className={`text-xs mt-2 font-medium leading-relaxed p-2 rounded-lg border ${
                      isActive
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-slate-800/40 border-slate-700 text-slate-300'
                    }`}>
                      "{comment.commentText}"
                    </p>
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center text-slate-500 border border-dashed border-slate-700 rounded-xl bg-slate-900/40">
                Chưa có bình luận nào trên bài viết này.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: AI Response Generator */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-700 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">AI Response Synthesis</h3>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase text-slate-500">Giọng văn:</span>
              <select
                value={replyTone}
                onChange={(e) => setReplyTone(e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-lg text-xs text-slate-200 py-1 px-2 focus:outline-none focus:border-blue-500"
              >
                <option value="Thân thiện & Chốt đơn">Thân thiện & Chốt đơn</option>
                <option value="Nhiệt tình & Giải đáp">Nhiệt tình & Giải đáp</option>
                <option value="Hài hước & Gợi mở">Hài hước & Gợi mở</option>
              </select>
            </div>
          </div>

          {successMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-bold uppercase tracking-wider flex items-center gap-2 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {selectedComment ? (
            <div className="space-y-4">
              {/* Comment Context Banner */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3.5">
                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block mb-1">
                  Target Customer Comment
                </span>
                <p className="text-xs font-semibold text-slate-200">"{selectedComment.commentText}"</p>
              </div>

              {/* Generate AI Button */}
              <button
                onClick={() => handleGenerateReplies(selectedComment)}
                disabled={isGenerating}
                className="w-full btn-primary font-bold py-2.5 px-4 text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>AI Analyzing Context & Options...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate 3 Response Options</span>
                  </>
                )}
              </button>

              {/* 3 AI Suggested Options */}
              {generatedReplies.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Select Preferred Response
                  </label>
                  {generatedReplies.map((reply, idx) => {
                    const isActive = activeReplyInput === reply;
                    return (
                      <div
                        key={idx}
                        onClick={() => setActiveReplyInput(reply)}
                        className={`p-3 border rounded-lg text-xs leading-relaxed transition-all cursor-pointer ${
                          isActive
                            ? 'bg-blue-500/10 border-blue-500/40 text-slate-100 font-medium'
                            : 'bg-slate-800/40 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-[9px] font-bold uppercase ${isActive ? 'text-blue-400' : 'text-slate-500'}`}>
                            Option #{idx + 1}
                          </span>
                          {isActive && (
                            <span className="text-[9px] bg-blue-600 text-white font-bold px-1.5 py-0.5 uppercase tracking-widest rounded-full">
                              Selected
                            </span>
                          )}
                        </div>
                        {reply}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Active Reply Editor & Submit */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                  Final Response Output
                </label>
                <textarea
                  value={activeReplyInput}
                  onChange={(e) => setActiveReplyInput(e.target.value)}
                  placeholder="Chọn 1 mẫu ở trên hoặc tự viết câu trả lời..."
                  className="w-full input-dark p-3 text-sm min-h-[90px]"
                />

                <div className="flex justify-end mt-3">
                  <button
                    onClick={() => handleSendReply(selectedComment.id)}
                    disabled={!activeReplyInput.trim()}
                    className="btn-primary font-bold px-5 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Gửi Phản Hồi</span>
                  </button>
                </div>
              </div>

            </div>
          ) : (
            <div className="p-12 text-center text-slate-400 text-xs">
              Chọn 1 bình luận ở danh sách bên trái để bắt đầu dùng AI trả lời tự động.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
