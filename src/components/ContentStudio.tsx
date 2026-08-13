import React, { useState, useRef } from 'react';
import {
  Sparkles,
  Send,
  Calendar,
  FileText,
  Image as ImageIcon,
  Layers,
  Wand2,
  Smile,
  Tag,
  Clock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
  Link as LinkIcon,
  Trash2,
  FileImage,
  Video as VideoIcon,
  Music2,
  Scissors,
  Film,
  Briefcase,
  Laugh,
  Zap,
  Heart,
  Flame,
  BookOpen,
  Check,
  Brain,
} from 'lucide-react';
import { PostTone, FacebookConfig, FacebookPost } from '../types';
import { PostPreview } from './PostPreview';
import { RichTextEditor, textToHtml } from './RichTextEditor';
import { renderVideo } from '../utils/videoEditor';

interface ContentStudioProps {
  config: FacebookConfig;
  onPostNow: (postData: Partial<FacebookPost>) => Promise<void>;
  onSchedulePost: (postData: Partial<FacebookPost>, scheduledTime: string) => Promise<void>;
  onSaveDraft: (postData: Partial<FacebookPost>) => void;
  initialTopic?: string;
  initialContent?: string;
}

export const ContentStudio: React.FC<ContentStudioProps> = ({
  config,
  onPostNow,
  onSchedulePost,
  onSaveDraft,
  initialTopic = '',
  initialContent = '',
}) => {
  const [topic, setTopic] = useState(initialTopic || 'Bộ sưu tập thời trang thu đông mới');
  const [tone, setTone] = useState<PostTone>('vui_ve');
  const [targetAudience, setTargetAudience] = useState('Khách hàng trẻ 18-35 tuổi');
  const [cta, setCta] = useState('Comment "INBOX" để nhận báo giá & ưu đãi');
  const [includeEmojis, setIncludeEmojis] = useState(true);
  const [includeHashtags, setIncludeHashtags] = useState(true);
  const [customInstructions, setCustomInstructions] = useState('');
  const [useAsKnowledge, setUseAsKnowledge] = useState(false);

  const [generatedContent, setGeneratedContent] = useState(initialContent || '');
  const [generatedHtml, setGeneratedHtml] = useState<string>(initialContent ? textToHtml(initialContent) : '');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageTab, setImageTab] = useState<'upload' | 'ai' | 'url'>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ===== Video (cắt + nhạc nền qua FFmpeg.wasm trong trình duyệt) =====
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoSourceUrl, setVideoSourceUrl] = useState(''); // object URL để xem trước
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioVolume, setAudioVolume] = useState(1); // 0..2
  const [isRenderingVideo, setIsRenderingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0); // 0..100
  const [videoAttachedUrl, setVideoAttachedUrl] = useState(''); // URL công khai đã tải lên
  const [attachedVideoName, setAttachedVideoName] = useState('');
  const [videoError, setVideoError] = useState('');

  const [isGeneratingText, setIsGeneratingText] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [scheduleTime, setScheduleTime] = useState(
    new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16)
  );

  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setStatusMessage({ type: 'error', text: 'Kích thước ảnh tối đa là 10MB' });
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setImageUrl(event.target.result as string);
          setUploadedFileName(file.name);
          setStatusMessage({ type: 'success', text: `Đã tải ảnh lên: "${file.name}"` });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      if (file.size > 10 * 1024 * 1024) {
        setStatusMessage({ type: 'error', text: 'Kích thước ảnh tối đa là 10MB' });
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setImageUrl(event.target.result as string);
          setUploadedFileName(file.name);
          setStatusMessage({ type: 'success', text: `Đã tải ảnh lên: "${file.name}"` });
        }
      };
      reader.readAsDataURL(file);
    } else {
      setStatusMessage({ type: 'error', text: 'Vui lòng chọn hoặc thả tập tin định dạng hình ảnh' });
    }
  };

  const handleRemoveImage = () => {
    setImageUrl('');
    setUploadedFileName('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // ===== Video handlers =====
  const fmtTime = (secs: number): string => {
    if (!isFinite(secs)) secs = 0;
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleVideoFile = (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setVideoError('Vui lòng chọn file video (MP4, MOV, WEBM, MKV...)');
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      setVideoError('Kích thước video tối đa 200MB');
      return;
    }
    if (videoSourceUrl) URL.revokeObjectURL(videoSourceUrl);
    const objUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoSourceUrl(objUrl);
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(0);
    setVideoAttachedUrl('');
    setAttachedVideoName('');
    setVideoError('');
    setVideoProgress(0);
    setStatusMessage({ type: 'success', text: `Đã tải video: "${file.name}"` });
  };

  const handleVideoInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleVideoFile(e.target.files?.[0]);
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const handleRemoveVideo = () => {
    if (videoSourceUrl) URL.revokeObjectURL(videoSourceUrl);
    setVideoFile(null);
    setVideoSourceUrl('');
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(0);
    setAudioFile(null);
    setVideoAttachedUrl('');
    setAttachedVideoName('');
    setVideoError('');
    if (audioInputRef.current) audioInputRef.current.value = '';
  };

  const handleAudioInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('audio/')) {
        setVideoError('File nhạc nền phải là audio (MP3, WAV, M4A...)');
        return;
      }
      setAudioFile(file);
      setAudioVolume(1);
      setVideoError('');
      setStatusMessage({ type: 'success', text: `Đã chọn nhạc nền: "${file.name}"` });
    }
  };

  const handleTrimChange = (which: 'start' | 'end', value: number) => {
    const clamped = Math.max(0, Math.min(Number(value) || 0, videoDuration));
    if (which === 'start') {
      if (videoDuration && clamped >= trimEnd) setVideoError('Điểm bắt đầu phải nhỏ hơn điểm kết thúc');
      setTrimStart(clamped);
    } else {
      setTrimEnd(clamped);
      if (videoDuration && clamped <= trimStart) setVideoError('Điểm kết thúc phải lớn hơn điểm bắt đầu');
    }
  };

  const uploadVideoBlob = async (blob: Blob, filename: string): Promise<string> => {
    const form = new FormData();
    form.append('file', blob, filename);
    const res = await fetch('/api/upload/media', {
      method: 'POST',
      body: form,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Không thể tải video lên máy chủ');
    return data.url as string;
  };

  const handleRenderVideo = async () => {
    if (!videoFile) return;
    setIsRenderingVideo(true);
    setVideoError('');
    setStatusMessage(null);
    try {
      const wantsTrim = trimStart > 0 || (trimEnd > 0 && videoDuration > 0 && trimEnd < videoDuration);
      const wantsAudio = !!audioFile;
      const result = await renderVideo({
        file: videoFile,
        start: trimStart,
        end: trimEnd > 0 && videoDuration > 0 && trimEnd < videoDuration ? trimEnd : undefined,
        audioFile: wantsAudio ? audioFile : null,
        audioVolume,
        onProgress: (p) => setVideoProgress(Math.round(p * 100)),
      });

      // Tải lên máy chủ để lấy URL công khai
      const url = await uploadVideoBlob(result.blob, result.filename);

      if (videoSourceUrl) URL.revokeObjectURL(videoSourceUrl);
      setVideoSourceUrl(URL.createObjectURL(result.blob));
      setVideoAttachedUrl(url);
      setAttachedVideoName(result.filename);
      setStatusMessage({
        type: 'success',
        text: `Video đã xuất${result.wasProcessed ? ' & cắt' : ''}${wantsAudio ? ' + nhạc nền' : ''} và đính kèm — URL công khai sẵn sàng để đăng.`,
      });
    } catch (err: any) {
      setVideoError(err.message || 'Lỗi khi xuất video');
      setStatusMessage({ type: 'error', text: err.message || 'Lỗi khi xuất video' });
    } finally {
      setIsRenderingVideo(false);
      setVideoProgress(0);
    }
  };

  const toneIconMap: Record<PostTone, React.ElementType> = {
    vui_ve: Smile,
    chuyen_nghiep: Briefcase,
    hai_huoc: Laugh,
    giat_gan: Zap,
    sang_trong: Sparkles,
    dong_cham: Heart,
    ke_chuyen: BookOpen,
    chot_don: Flame,
  };

  const tonesList: { id: PostTone; label: string; desc: string }[] = [
    { id: 'vui_ve', label: 'Vui vẻ, Thân thiện', desc: 'Thích hợp bài đăng hàng ngày' },
    { id: 'chuyen_nghiep', label: 'Chuyên nghiệp', desc: 'Góc nhìn chuyên gia & uy tín' },
    { id: 'hai_huoc', label: 'Hài hước, Viral', desc: 'Dễ nhận lượt Share & Comment' },
    { id: 'giat_gan', label: 'Giật gân, Tranh cãi', desc: 'Hook cực mạnh tăng tương tác' },
    { id: 'sang_trong', label: 'Sang trọng, Premium', desc: 'Sản phẩm cao cấp' },
    { id: 'dong_cham', label: 'Đồng cảm', desc: 'Chạm tới cảm xúc người đọc' },
    { id: 'ke_chuyen', label: 'Kể chuyện', desc: 'Tạo câu chuyện vừa người, nhớ lâu' },
    { id: 'chot_don', label: 'Chốt đơn trực tiếp', desc: 'Thúc đẩy mua hàng ngay' },
  ];

  // AI Generate Text Content
  const handleGenerateText = async () => {
    if (!topic.trim()) return;
    setIsGeneratingText(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/ai/generate-content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          tone,
          targetAudience,
          cta,
          includeEmojis,
          includeHashtags,
          customInstructions,
          aiModel: config.aiModel || '@cf/meta/llama-3.1-8b-instruct-fp8',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setGeneratedContent(data.content);
        setGeneratedHtml(textToHtml(data.content));
        setStatusMessage({ type: 'success', text: 'AI đã tạo xong nội dung bài đăng!' });
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Không thể tạo nội dung' });
    } finally {
      setIsGeneratingText(false);
    }
  };

  // Rich text editor sync: keep both HTML (for the editor) and plain text (for publishing)
  const handleEditorChange = (html: string, text: string) => {
    setGeneratedHtml(html);
    setGeneratedContent(text);
  };

  // AI Generate Image
  const handleGenerateImage = async () => {
    setIsGeneratingImage(true);
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imagePrompt || `High quality Facebook marketing visual for: ${topic}`,
          topic,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setImageUrl(data.imageUrl);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  // Submit Post Now
  const handlePostNow = async () => {
    if (!generatedContent.trim()) return;
    setIsPublishing(true);
    setStatusMessage(null);
    try {
      await onPostNow({
        topic,
        content: generatedContent,
        tone,
        imageUrl,
        imagePrompt,
        videoUrl: videoAttachedUrl || undefined,
        useAsKnowledge,
      });
      setStatusMessage({
        type: 'success',
        text: config.isLiveMode
          ? 'Bài viết đã được đăng trực tiếp lên Facebook Fanpage thành công!'
          : 'Bài viết đã được giả lập đăng thành công (Chế độ Sandbox)!'
      });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Lỗi khi đăng bài' });
    } finally {
      setIsPublishing(false);
    }
  };

  // Schedule Post
  const handleScheduleSubmit = async () => {
    if (!generatedContent.trim() || !scheduleTime) return;
    setIsPublishing(true);
    setStatusMessage(null);
    try {
      await onSchedulePost(
        {
          topic,
          content: generatedContent,
          tone,
          imageUrl,
          imagePrompt,
          videoUrl: videoAttachedUrl || undefined,
          useAsKnowledge,
        },
        new Date(scheduleTime).toISOString()
      );
      setStatusMessage({ type: 'success', text: `Bài viết đã được lên lịch đăng vào ${new Date(scheduleTime).toLocaleString('vi-VN')}` });
      setShowSchedulePicker(false);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Lỗi khi lên lịch đăng bài' });
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 my-4 items-stretch">
      {/* Left Form Panel */}
      <div className="lg:col-span-6 space-y-6">

        {/* Input Card */}
        <div className="card p-6">
          <div className="flex items-end justify-between pb-4 mb-6 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <span className="text-4xl font-black text-blue-500 leading-none">01</span>
              <div>
                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Input Parameters</span>
                <h2 className="text-base font-bold text-slate-100 tracking-tight">Trình Tạo Bài Viết AI Studio</h2>
              </div>
            </div>

          </div>

          {/* Status Alert Banner */}
          {statusMessage && (
            <div className={`mb-5 p-3 flex items-center gap-2 text-xs font-semibold rounded-lg ${
              statusMessage.type === 'success'
                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                : 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
            }`}>
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div className="space-y-5">
            {/* Topic Field */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                Story / Topic Ý tưởng <span className="text-blue-400">*</span>
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ví dụ: Giới thiệu bộ sưu tập Cold Brew mùa hè..."
                className="w-full input-dark py-2.5 px-3 text-sm"
              />
            </div>

            {/* Tone Picker Grid */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2">
                Persona & Giọng Văn
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {tonesList.map((item) => {
                  const ToneIcon = toneIconMap[item.id];
                  const isActive = tone === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTone(item.id)}
                      className={`p-2.5 text-left border rounded-lg text-xs font-medium transition-all ${
                        isActive
                          ? 'bg-blue-500/10 text-blue-300 border-blue-500/40 font-semibold'
                          : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <div className={`flex items-center gap-1.5 mb-0.5 ${isActive ? 'text-blue-400' : 'text-slate-400'}`}>
                        <ToneIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate font-semibold">{item.label}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{item.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Target Audience & CTA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                  Target Audience
                </label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="Khách hàng trẻ 18-35 t, yêu cafe..."
                  className="w-full input-dark py-2 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                  Call-to-Action (CTA)
                </label>
                <input
                  type="text"
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  placeholder="Inbox / Nhận ưu đãi ngay..."
                  className="w-full input-dark py-2 px-3 text-sm"
                />
              </div>
            </div>

            {/* Toggles */}
            <div className="flex items-center space-x-6 pt-1">
              <label className="flex items-center space-x-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEmojis}
                  onChange={(e) => setIncludeEmojis(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-800 border-slate-600 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                />
                <Smile className="w-3.5 h-3.5 text-blue-400" />
                <span>Emojis</span>
              </label>

              <label className="flex items-center space-x-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHashtags}
                  onChange={(e) => setIncludeHashtags(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-800 border-slate-600 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                />
                <Tag className="w-3.5 h-3.5 text-blue-400" />
                <span>Hashtags</span>
              </label>
            </div>

            {/* Custom Instructions */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                Custom Instructions
              </label>
              <input
                type="text"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="Yêu cầu cụ thể khác..."
                className="w-full input-dark py-2 px-3 text-sm"
              />
            </div>

            {/* Action Trigger Button */}
            <button
              onClick={handleGenerateText}
              disabled={isGeneratingText || !topic.trim()}
              className="w-full btn-primary font-bold py-3.5 px-4 text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingText ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>AI Engine Analyzing & Writing...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Initialize AI Copy Generator</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Rich Text Editor Card */}
        <div className="card p-6">
          <div className="flex items-end justify-between pb-4 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <span className="text-4xl font-black text-blue-500 leading-none">02</span>
              <div>
                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Rich Text Editor</span>
                <h2 className="text-base font-bold text-slate-100 tracking-tight">Trình Soạn Thảo Bài Viết</h2>
              </div>
            </div>
            {generatedContent.trim() ? (
              <span className="hidden sm:flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                Đã có nội dung · {generatedContent.trim().length} ký tự
              </span>
            ) : (
              <span className="hidden sm:flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider bg-slate-500/10 text-slate-400 border border-slate-600/40 px-2.5 py-1 rounded-full">
                Chưa có nội dung
              </span>
            )}
          </div>

          <RichTextEditor
            valueHtml={generatedHtml}
            onChange={handleEditorChange}
            placeholder="Nội dung AI tạo ra hoặc tự viết tại đây... Định dạng đậm, nghiêng, tiêu đề, danh sách, link, emoji, hashtag ngay trong trình soạn thảo."
            minHeight={260}
          />

          <p className="mt-2 text-[10px] text-slate-500 leading-relaxed">
            💡 Nội dung đăng lên Facebook sẽ giữ nguyên văn bản và xuống dòng — các định dạng như đậm, nghiêng, tiêu đề giúp bạn
            soạn thảo và kiểm tra cấu trúc bài dễ dàng hơn.
          </p>
        </div>

        {/* Image Attachment & Media Studio Sub-Panel */}
        <div className="card p-6">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">Hình Ảnh Bài Viết (Media Studio)</h3>
            </div>
            {imageUrl && (
              <span className="text-[9px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span>Đã Đính Kèm Ảnh</span>
              </span>
            )}
          </div>

          {/* Hidden File Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            className="hidden"
          />

          {/* Sub-Tabs Selector */}
          <div className="flex bg-slate-800/60 border border-slate-700 p-0.5 rounded-lg mb-4">
            <button
              type="button"
              onClick={() => setImageTab('upload')}
              className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 rounded-md ${
                imageTab === 'upload' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Tải Ảnh Từ Máy</span>
            </button>
            <button
              type="button"
              onClick={() => setImageTab('ai')}
              className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 rounded-md ${
                imageTab === 'ai' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Tạo Ảnh</span>
            </button>
            <button
              type="button"
              onClick={() => setImageTab('url')}
              className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 rounded-md ${
                imageTab === 'url' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LinkIcon className="w-3.5 h-3.5" />
              <span>Thư Viện & Link</span>
            </button>
          </div>

          {/* Current Attached Image Preview Banner if active */}
          {imageUrl && (
            <div className="mb-4 bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 overflow-hidden">
                <img
                  src={imageUrl}
                  alt="Current attachment"
                  className="w-14 h-14 object-cover rounded-lg border border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-[9px] font-bold uppercase text-slate-500 block tracking-widest">Ảnh Đính Kèm Hiện Tại</span>
                  <p className="text-xs font-bold text-slate-100 truncate">
                    {uploadedFileName || (imageUrl.startsWith('data:') ? 'Ảnh đính kèm từ thiết bị' : imageUrl)}
                  </p>
                  <span className="text-[10px] text-emerald-400 font-semibold block">Sẵn sàng xuất bản cùng bài viết</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRemoveImage}
                className="bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 p-2 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors shrink-0 border border-slate-700"
                title="Gỡ bỏ ảnh đính kèm"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">Gỡ Ảnh</span>
              </button>
            </div>
          )}

          {/* Tab 1: Upload File / Drag & Drop */}
          {imageTab === 'upload' && (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-slate-700 hover:border-blue-500/60 bg-slate-800/40 hover:bg-slate-800/70'
              }`}
            >
              <div className="flex flex-col items-center justify-center space-y-2">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-200">
                    Nhấp để chọn ảnh hoặc kéo thả tệp ảnh vào đây
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1 uppercase font-mono">
                    Hỗ trợ: JPG, PNG, WEBP, GIF (Tối đa 10MB)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  className="mt-2 btn-primary font-bold text-[10px] uppercase tracking-widest px-4 py-2 flex items-center gap-1.5"
                >
                  <FileImage className="w-3.5 h-3.5" />
                  <span>Chọn Tệp Ảnh Từ Máy</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: AI Prompt Generation */}
          {imageTab === 'ai' && (
            <div className="space-y-3 bg-slate-800/40 border border-slate-700 rounded-xl p-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                  Mô Tả Ý Tưởng Bức Ảnh Bằng AI (Prompt)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={imagePrompt}
                    onChange={(e) => setImagePrompt(e.target.value)}
                    placeholder="Mô tả chi tiết bằng tiếng Việt hoặc Anh (VD: Cốc cà phê Cold Brew phong cách Minimalism...)"
                    className="flex-1 input-dark py-2 px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateImage}
                    disabled={isGeneratingImage}
                    className="btn-primary font-bold px-4 py-2 text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {isGeneratingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Tạo Ảnh AI</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Presets & Direct URL */}
          {imageTab === 'url' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                  Dán đường dẫn URL ảnh trực tiếp
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={imageUrl.startsWith('data:') ? '' : imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      setUploadedFileName('');
                    }}
                    placeholder="https://images.unsplash.com/..."
                    className="flex-1 input-dark py-2 px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Hoặc chọn nhanh ảnh mẫu Editorial cao cấp
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: 'Cà phê & Báo chí', url: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=800&auto=format&fit=crop&q=80' },
                    { label: 'Công nghệ AI', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80' },
                    { label: 'Kiến trúc', url: 'https://images.unsplash.com/photo-1542744094-3a317272018a?w=800&auto=format&fit=crop&q=80' },
                    { label: 'Thời trang', url: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&auto=format&fit=crop&q=80' },
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setImageUrl(preset.url);
                        setUploadedFileName('');
                      }}
                      className={`relative overflow-hidden rounded-lg border transition-all ${
                        imageUrl === preset.url ? 'border-2 border-blue-500 ring-2 ring-blue-500/30' : 'border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={preset.url} alt={preset.label} className="w-full h-14 object-cover" />
                      <span className="absolute bottom-0 inset-x-0 bg-black/80 text-[8px] font-bold text-white uppercase text-center py-0.5 truncate px-0.5">
                        {preset.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Video Attachment — Cắt + Nhạc Nền (FFmpeg.wasm trong trình duyệt) */}
        <div className="card p-6">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <VideoIcon className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">Video Bài Đăng (Cắt + Nhạc Nền)</h3>
            </div>
            {videoAttachedUrl && (
              <span className="text-[9px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 px-2 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span>Đã Đính Kèm Video</span>
              </span>
            )}
          </div>

          {videoError && (
            <div className="mb-4 p-3 flex items-center gap-2 text-xs font-semibold rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/25">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{videoError}</span>
            </div>
          )}

          <input
            type="file"
            ref={videoInputRef}
            onChange={handleVideoInput}
            accept="video/*"
            className="hidden"
          />
          <input
            type="file"
            ref={audioInputRef}
            onChange={handleAudioInput}
            accept="audio/*"
            className="hidden"
          />

          {!videoFile ? (
            <div
              onClick={() => videoInputRef.current?.click()}
              className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all border-slate-700 hover:border-blue-500/60 bg-slate-800/40 hover:bg-slate-800/70"
            >
              <div className="flex flex-col items-center justify-center space-y-2">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
                  <VideoIcon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-200">Nhấp để chọn video từ máy tính</p>
                  <p className="text-[10px] text-slate-500 mt-1 uppercase font-mono">Hỗ trợ: MP4, MOV, WEBM, MKV (Tối đa 200MB)</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); videoInputRef.current?.click(); }}
                  className="mt-2 btn-primary font-bold text-[10px] uppercase tracking-widest px-4 py-2 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Chọn Video Từ Máy</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Preview */}
              <video
                src={videoSourceUrl}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (isFinite(d) && d > 0) {
                    setVideoDuration(d);
                    setTrimEnd(d);
                  }
                }}
                className="w-full rounded-xl bg-black border border-slate-700 max-h-[280px]"
              />

              {/* Trim */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-blue-400" />
                    Cắt Video
                  </span>
                  <span className="text-[10px] font-bold text-blue-300 font-mono">{fmtTime(trimStart)} → {fmtTime(trimEnd)} / {fmtTime(videoDuration)}</span>
                </div>
                <div className="space-y-2.5">
                  <div>
                    <label className="flex justify-between text-[10px] text-slate-500 font-semibold mb-1">
                      <span>Điểm bắt đầu</span>
                      <span className="font-mono text-blue-300">{fmtTime(trimStart)}</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={videoDuration || 1}
                      step={0.1}
                      value={trimStart}
                      disabled={!videoDuration}
                      onChange={(e) => handleTrimChange('start', Number(e.target.value))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-[10px] text-slate-500 font-semibold mb-1">
                      <span>Điểm kết thúc</span>
                      <span className="font-mono text-blue-300">{fmtTime(trimEnd)}</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={videoDuration || 1}
                      step={0.1}
                      value={trimEnd}
                      disabled={!videoDuration}
                      onChange={(e) => handleTrimChange('end', Number(e.target.value))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  💡 Để "bắt đầu = 0:00" và "kết thúc = hết" nghĩa là giữ nguyên video (không cắt).
                </p>
              </div>

              {/* Background music */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5 text-emerald-400" />
                    Nhạc Nền
                  </span>
                  {audioFile && (
                    <button
                      type="button"
                      onClick={() => { setAudioFile(null); if (audioInputRef.current) audioInputRef.current.value = ''; }}
                      className="text-[9px] font-bold uppercase tracking-wider text-rose-300 hover:text-rose-200 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Gỡ nhạc
                    </button>
                  )}
                </div>
                {audioFile ? (
                  <div className="flex items-center justify-between gap-3 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <Music2 className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-100 truncate">{audioFile.name}</p>
                        <p className="text-[10px] text-emerald-400 font-semibold">Đã chọn nhạc nền</p>
                      </div>
                    </div>
                    <input
                      type="range" min={0} max={2} step={0.1} value={audioVolume}
                      onChange={(e) => setAudioVolume(Number(e.target.value))}
                      className="w-24 accent-blue-500"
                      title="Độ to nhạc nền"
                    />
                    <span className="text-[10px] font-mono text-slate-300">{Math.round(audioVolume * 100)}%</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="w-full border border-dashed border-slate-600 rounded-lg py-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-200 hover:border-blue-500/60 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Chọn file nhạc nền (MP3, WAV, M4A…)</span>
                  </button>
                )}
              </div>

              {/* Render + status */}
              <button
                type="button"
                onClick={handleRenderVideo}
                disabled={isRenderingVideo}
                className="w-full btn-primary font-bold py-3 px-4 text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isRenderingVideo ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang xử lý trong trình duyệt{videoProgress > 0 ? ` · ${videoProgress}%` : ''}…</span>
                  </>
                ) : (
                  <>
                    <Film className="w-4 h-4" />
                    <span>{videoAttachedUrl ? 'Xuất Lại & Đính Kèm Video' : 'Xuất Video & Đính Kèm'}</span>
                  </>
                )}
              </button>

              {isRenderingVideo && videoProgress > 0 && videoProgress < 100 && (
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-500 transition-all" style={{ width: `${Math.max(3, videoProgress)}%` }} />
                </div>
              )}

              {videoAttachedUrl && (
                <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 text-left">
                    <span className="text-[9px] font-bold uppercase text-emerald-400 block tracking-widest">Video Công Khai Đã Sẵn Sàng</span>
                    <p className="text-xs font-bold text-emerald-200 truncate">{attachedVideoName}</p>
                    <p className="text-[10px] text-emerald-400/70 truncate font-mono">{videoAttachedUrl}</p>
                  </div>
                  <button
                    type="button" onClick={handleRemoveVideo}
                    className="bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 p-2 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors shrink-0 border border-slate-700"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span className="hidden sm:inline">Gỡ Video</span>
                  </button>
                </div>
              )}

              <p className="text-[10px] text-slate-500 leading-relaxed">
                ⚡ Cắt video & phối nhạc chạy hoàn toàn trong trình duyệt (FFmpeg.wasm) — không cần cài đặt gì trên máy chủ. Sau khi xuất, video được tải lên máy chủ (catbox.moe — host miễn phí) để lấy URL công khai gửi cho Facebook.
              </p>
            </div>
          )}
        </div>

      </div>

      {/* Right Column: Live Preview + Publishing Controls */}
      <div className="lg:col-span-6 flex flex-col gap-6">
        <div className="flex-1 flex flex-col">
          <PostPreview
            content={generatedContent}
            imageUrl={imageUrl}
            videoUrl={videoAttachedUrl || undefined}
            config={config}
            scheduledTime={showSchedulePicker ? scheduleTime : undefined}
          />
        </div>

        {/* Primary Publishing Controls */}
        <div className="card p-5">
          {/* Dùng làm dữ liệu AI trả lời (giá / sản phẩm / chính sách) */}
          <button
            type="button"
            onClick={() => setUseAsKnowledge((v) => !v)}
            className={`w-full flex items-center gap-3 p-3 mb-4 rounded-xl border transition-all ${
              useAsKnowledge
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-slate-900 border-slate-700 hover:border-slate-500'
            }`}
            title="Đánh dấu để AI trả lời khách hàng dựa trên nội dung bài viết này (giá, sản phẩm, chính sách)"
          >
            <span className={`w-5 h-5 flex items-center justify-center rounded-md border-2 transition-all flex-shrink-0 ${
              useAsKnowledge ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500 bg-slate-800'
            }`}>
              {useAsKnowledge && <Check className="w-3.5 h-3.5 text-white" />}
            </span>
            <div className="text-left">
              <span className={`text-xs font-bold block ${useAsKnowledge ? 'text-emerald-300' : 'text-slate-200'}`}>
                Dùng nội dung này làm dữ liệu AI trả lời
              </span>
              <span className="text-[10px] text-slate-400 block">
                Bài viết có giá / sản phẩm / chính sách sẽ được AI tự tìm kiếm để trả lời khách trong tab CSKH
              </span>
            </div>
            <Brain className={`w-4 h-4 ml-auto flex-shrink-0 ${useAsKnowledge ? 'text-emerald-400' : 'text-slate-500'}`} />
          </button>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">

            <button
              onClick={() => onSaveDraft({ topic, content: generatedContent, tone, imageUrl, imagePrompt, videoUrl: videoAttachedUrl || undefined, useAsKnowledge })}
              disabled={!generatedContent.trim()}
              className="w-full sm:w-auto border border-slate-600 hover:bg-slate-800 text-slate-200 font-bold px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center justify-center gap-1.5 transition-colors rounded-lg disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              <span>Save Draft</span>
            </button>

            <div className="w-full sm:w-auto flex items-center gap-2">
              {/* Schedule button */}
              <button
                onClick={() => setShowSchedulePicker(!showSchedulePicker)}
                disabled={!generatedContent.trim()}
                className="flex-1 sm:flex-initial border border-slate-600 bg-slate-800/60 hover:bg-slate-700 text-slate-200 font-bold px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center justify-center gap-1.5 transition-all rounded-lg disabled:opacity-50"
              >
                <Clock className="w-4 h-4 text-blue-400" />
                <span>Schedule</span>
              </button>

              {/* Publish now button */}
              <button
                onClick={handlePostNow}
                disabled={isPublishing || !generatedContent.trim()}
                className="flex-1 sm:flex-initial btn-primary font-bold px-6 py-2.5 text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isPublishing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Publish Now</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Schedule Picker Drawer */}
          {showSchedulePicker && (
            <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-800/40 p-3 rounded-lg border border-slate-700">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">Thời gian đăng:</span>
              </div>
              <input
                type="datetime-local"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500 font-mono"
              />
              <button
                onClick={handleScheduleSubmit}
                disabled={isPublishing}
                className="btn-primary text-[10px] font-bold uppercase tracking-widest px-3.5 py-1.5 rounded-lg"
              >
                Xác Nhận
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
