export type PostStatus = 'draft' | 'scheduled' | 'published' | 'failed';

export type PostTone = 
  | 'vui_ve' 
  | 'chuyen_nghiep' 
  | 'hai_huoc' 
  | 'giat_gan' 
  | 'sang_trong' 
  | 'dong_cham' 
  | 'ke_chuyen'
  | 'chot_don';

export interface CommentItem {
  id: string;
  userName: string;
  userAvatar: string;
  commentText: string;
  timestamp: string;
  aiReply?: string;
  isReplied?: boolean;
}

export interface PostMetrics {
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  clicks: number;
}

export interface FacebookPost {
  id: string;
  topic: string;
  content: string;
  tone: PostTone | string;
  imageUrl?: string;
  imagePrompt?: string;
  videoUrl?: string; // URL công khai video đã xuất bản (sau khi cắt/nhạc trong trình duyệt)
  status: PostStatus;
  scheduledTime?: string; // ISO string
  publishedTime?: string; // ISO string
  fbPostId?: string;
  fbPermalinkUrl?: string;
  errorMessage?: string;
  metrics?: PostMetrics;
  comments?: CommentItem[];
  useAsKnowledge?: boolean; // đánh dấu bài viết làm dữ liệu AI trả lời (giá / sản phẩm / chính sách)
  createdAt: string;
}

export interface StyleVariant {
  id: string;
  styleName: string;
  tone: string;
  description: string;
  content: string;
  hashtags: string[];
}

/* ===== CSKH (Chăm sóc khách hàng) / Facebook Messenger ===== */

export type CskhMailbox = 'conversations' | 'comments';

export interface CskhMessage {
  id: string;
  conversationId: string;
  accountId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  direction: 'inbound' | 'outbound';
  text: string;
  platform: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed' | 'pending';
  timestamp: string; // ISO
}

export interface CskhConversation {
  id: string;
  accountId: string;
  accountName?: string;
  platform: string; // facebook | messenger | instagram | whatsapp ...
  participantId: string;
  participantName: string;
  participantAvatar?: string;
  lastMessage: string;
  lastMessageAt: string; // ISO
  unreadCount: number;
  isMyReply?: boolean; // latest message was sent by us
  isArchived?: boolean;
  messages?: CskhMessage[];
}

/* ===== AI Trả lời Tự Động (reply config) ===== */

export interface AiReplyStyle {
  id: string;
  name: string; // "Thân thiện & Chốt đơn"
  emoji?: string;
  tone: string; // mô tả giọng văn
  instructions?: string; // hướng dẫn riêng (system-style)
  isActive: boolean;
}

export type AiKnowledgeOrigin = 'web' | 'paste';

export interface AiKnowledgeDoc {
  id: string;
  title: string;
  url?: string;
  text: string;
  origin: AiKnowledgeOrigin;
  isActive: boolean;
  charCount: number;
  createdAt: string;
}

export interface AiReplyConfig {
  styles: AiReplyStyle[];
  knowledgeDocs: AiKnowledgeDoc[];
  autoReply: boolean; // bật AI tự động gửi trả lời khi có tin nhắn mới
  maxReplyWords: number; // giới hạn độ dài câu trả lời
}

export interface CskhComment {
  id: string;
  postId: string;
  accountId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  timestamp: string; // ISO
  mediaUrl?: string;
  isHidden?: boolean;
  aiReply?: string;
  isReplied?: boolean;
}

export interface FacebookConfig {
  pageName: string;
  pageAvatar: string;
  isLiveMode: boolean; // false = Sandbox Simulation, true = Live Facebook API
  isTokenValid: boolean;
  tokenExpiresIn?: string;
  permissions: string[];
  aiModel?: string;
}
