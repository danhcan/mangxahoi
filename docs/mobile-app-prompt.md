# PROMPT — Xây dựng App Mobile (Android + iOS) cho POST.AI
# Tích hợp Facebook Graph API chính thức (thay thế Zernio)

> Dán nguyên đoạn dưới đây cho AI tạo app. Prompt giả định **backend đã chuyển sang Facebook
> Graph API** (không còn Zernio). Nếu backend chưa đổi, các endpoint `/api/facebook/*`,
> `/api/cskh/*` (mode live), `/api/webhooks/facebook` sẽ chưa đúng — cần migrate backend trước.

---

## 1. Vai trò

Bạn là kỹ sư mobile senior (React Native). Hãy xây dựng **app mobile Android + iOS** cho nền tảng "POST.AI" — công cụ quản lý Fanpage Facebook cho người Việt: viết bài bằng AI, chỉnh sửa video, đăng bài tự động qua **Facebook Graph API chính thức**, và hộp thư Chăm sóc khách hàng (CSKH) có trả lời tự động AI.

Có sẵn một web app (React + Vite + Express, backend chạy trên Railway). **App mobile là client mới, dùng lại toàn bộ backend có sẵn — KHÔNG gọi thẳng Graph API từ thiết bị và KHÔNG xây backend mới.** Mọi token/quyền Facebook nằm **server-side** (env), app chỉ gọi `/api/*`.

## 2. Backend có sẵn (dùng lại nguyên vẹn)

Base URL: `https://post-ai-production-0259.up.railway.app` (pin thành hằng số `API_BASE_URL`; dev cục bộ `http://localhost:3001`)

Mọi endpoint JSON, response `{ success, ... }`, lỗi có `{ message }` **tiếng Việt**. Lỗi Facebook phải map thành tiếng Việt + giữ `fbError.code` phục vụ debug.

**Biến môi trường backend (app mobile KHÔNG bao giờ gửi token):**
`FACEBOOK_ACCESS_TOKEN` (page token) · `FACEBOOK_PAGE_ID` · `FACEBOOK_APP_ID` · `FACEBOOK_APP_SECRET` · `FACEBOOK_WEBHOOK_VERIFY_TOKEN`

Endpoint:
- `GET /api/posts` → `{ posts }`
- `POST /api/posts` — `{ topic, content, tone, imageUrl, videoUrl, status: draft|scheduled|published, scheduledTime, useAsKnowledge }`
- `PUT /api/posts/:id`, `DELETE /api/posts/:id`
- `POST /api/ai/generate-content` — `{ topic, tone, targetAudience, cta, includeHashtags, includeEmojis, customInstructions }` → `{ content }`
- `POST /api/ai/generate-image` — `{ prompt, topic }` → `{ imageUrl (data URL), provider }`
- `GET /api/facebook/pages` — danh sách Fanpage khả dụng (từ `GET /me/accounts` bằng token server-side) → `{ pages: [{ id, name, picture }] }`, dùng để UI chọn trang
- `POST /api/facebook/post-feed` — `{ postId, isLiveMode, message, imageUrl, videoUrl, scheduledTime, pageId }`
  - `isLiveMode=false` → sandbox giả lập (không gọi Facebook).
  - `isLiveMode=true` → đăng bằng **Graph API**: ảnh đơn `POST /{pageId}/photos` (`url` + `message` + `published`); video `POST /{pageId}/videos` (`file_url`); text `POST /{pageId}/feed`. Có `scheduledTime` → `published=false` + `scheduled_publish_time` (unix, **tối thiểu 10 phút sau** giờ hiện tại). Trả về `{ fbPostId, status, permalinkUrl }`.
- `POST /api/upload/media` — multipart `file` (≤200MB) → `{ url }` công khai (catbox làm media URL cho video ảnh)
- CSKH (mode live gọi Facebook **Conversations API**, token server-side):
  - `POST /api/cskh/conversations` — `{ mode: live|sandbox, search }` → live: `GET /{pageId}/conversations`
  - `POST /api/cskh/conversations/:id/messages` — `{ mode }` → live: `GET /{conversationId}/messages`
  - `POST /api/cskh/send` — `{ mode, conversationId, message }` → live: `POST /{conversationId}/messages` (hạn chế **cửa sổ 24h** — backend cảnh báo khi quá)
  - `POST /api/cskh/read` — `{ mode, conversationId }` → live: `POST /{conversationId}?seen=true`
  - `POST /api/cskh/comments` — `{ mode, postId }` → live: `GET /{postId}/comments` (hoặc `GET /{pageId}/comments`)
  - `POST /api/cskh/comments/:commentId/reply` — `{ mode, postId, message }` → live: `POST /{commentId}/replies`
- `POST /api/ai/cskh-reply` — `{ recentMessages, replyTone, customerName, style, maxReplyWords, question }` → `{ replies[3], knowledgeUsed }`
- `GET | POST /api/ai/reply-config` — `{ styles, knowledgeDocs, autoReply, maxReplyWords, defaultLiveMode }`
- `POST /api/ai/import-url` — `{ url }`
- `GET /api/webhooks/facebook` — xác minh webhook: trả về `hub.challenge` khi `hub.mode=subscribe` + `hub.verify_token` khớp
- `POST /api/webhooks/facebook` — sự kiện Page (`feed`, `comments`, `messaging_conversations`) → cập nhật CSKH + auto-reply
- `GET /api/health`

## 3. Chuẩn bị Facebook (điều kiện tiên quyết — KHÔNG code được, phải có sẵn)

Người chủ Fanpage phải chuẩn bị trước:
1. **Tạo App** tại developers.facebook.com (loại Business/Dashboard), gắn Fanpage vào app.
2. **Quyền (permissions):** `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `pages_messaging`, `pages_manage_metadata` (để đăng ký webhook). Ở chế độ **admin/developer của app** thì dùng ngay được (Standard Access). Muốn người khác dùng app → cần **App Review + Advanced Access**.
3. **Token:** Graph API Explorer (chọn app + page + đủ scope) → user token ngắn hạn → đổi thành token **dài hạn 60 ngày** (`oauth/access_token?grant_type=fb_exchange_token`) → lấy **page token** qua `GET /me/accounts`. Đặt `FACEBOOK_ACCESS_TOKEN` + `FACEBOOK_PAGE_ID` + `FACEBOOK_WEBHOOK_VERIFY_TOKEN` vào env backend.
4. **Webhook:** trong App Dashboard → Webhooks → object **Page** → callback `https://.../api/webhooks/facebook` + verify token; chọn fields `feed`, `comments`, `messaging_conversations`. Railway đã có HTTPS nên hợp lệ.
5. **Bảo mật:** nếu token có `pages_messaging`, gọi Graph API kèm **appsecret_proof** (`HMAC-SHA256(token, app_secret)`) — enable trên server.
6. **Giới hạn thật của FB:** tin nhắn chỉ gửi trong cửa sổ 24h sau tin khách; nội dung Messenger bị kiểm duyệt (spam/bot) — app cần ghi chú ngắn cho user, không hứa gửi được mọi lúc.

## 4. Tech stack bắt buộc

- **React Native + Expo** (SDK mới nhất) — duy nhất, **không Flutter**. Router: `expo-router`.
- Ngôn ngữ giao diện: **tiếng Việt**, phong cách app Việt, nút to bấm 1 tay.
- State: React Context + hooks. HTTP: wrapper `fetch` tập trung 1 file `api.ts`.
- Lưu local: `@react-native-async-storage/async-storage` (draft cục bộ, config UI). **KHÔNG có secret nào trong app** — mọi token Facebook ở backend.
- Ảnh/video: `expo-image-picker`; datetime: `@react-native-community/datetimepicker`.
- Chạy được ngay bằng **Expo Go** trên Android + iOS. V1 **KHÔNG cần đăng nhập** (app cá nhân dùng backend chung).

## 5. Màn hình (4 tab dưới cùng, giống web)

1. **Tạo Bài Viết (ContentStudio):**
   - Form: chủ đề, giọng văn (`vui_ve|chuyen_nghiep|hai_huoc|giat_gan|sang_trong|dong_cam|chot_don`), đối tượng, CTA, bật/tắt hashtag & emoji, yêu cầu bổ sung.
   - **"Sinh bài AI"** → `generate-content` (nội dung **chỉnh sửa được**). **"Sinh ảnh AI"** → `generate-image` → xem trước.
   - Chọn ảnh/video thư viện (video: trim + nhạc, mục 7).
   - **"Đăng ngay"** / **"Đặt lịch"** (pick datetime) → `post-feed` với `scheduledTime`.
   - Công tắc **live/sandbox**; khi live: chọn Fanpage từ `GET /api/facebook/pages` (kèm ảnh đại diện trang). Vui lòng hiện nút "Kiểm tra kết nối" gọi `pages` để báo lỗi token/trang sớm.
   - Sau đăng: toast thành công + `permalinkUrl` (link bài).
2. **Bài Viết:** list `GET /api/posts`; badge trạng thái; thumb; metrics; lọc theo trạng thái; pull-to-refresh; sửa; xóa (xác nhận).
3. **CSKH:**
   - Danh sách hội thoại (mặc định sandbox; nút chuyển **live** — không nhập token, backend giữ).
   - Mở hội thoại: list tin nhắn, khung soạn, nút **"✨ Gợi ý trả lời AI"** → `cskh-reply` → **3 lựa chọn** → chọn 1 gửi qua `cskh/send`. Nếu quá 24h (live), backend trả cảnh báo → hiện cho user.
   - Tab **Bình luận:** nhập Post ID → `cskh/comments` → mỗi bình luận có "Trả lời" + "Gợi ý AI".
4. **Trả lời AI:** công tắc `autoReply`, `maxReplyWords`; styles (bật/tắt, tạo, sửa, xóa); knowledgeDocs (thêm link web, dán text, xóa, charCount); `defaultLiveMode`; lưu qua `POST /api/ai/reply-config`.

## 6. Thiết kế & chất lượng

Giao diện tiếng Việt, theme 1 file, dark/light theo hệ thống. Đầy đủ loading, error alert tiếng Việt, retry, pull-to-refresh, empty state. `app.json`: tên "POST.AI", icon + splash placeholder. Không crash trên Android RAM 4GB.

## 7. Video chỉnh sửa (điểm khó nhất trên mobile)

Web dùng FFmpeg.wasm **trong trình duyệt**. Trên native **chọn 1 trong 2 và nêu rõ**:
- **Phương án A — Server render (khuyến nghị):** app chọn video rồi gửi backend **endpoint mới `/api/video/trim`** (cùng server Node, dùng ffmpeg — cần binary ffmpeg trong build Railway). Body `{ startMs, endMs, musicFileUrl }` → URL video đã trim + nhạc → upload `/api/upload/media` → đăng. Ổn định kể cả máy yếu. **Báo rõ kế hoạch: thêm endpoint + bật ffmpeg trên Railway.**
- **Phương án B — `ffmpeg-kit-react-native`:** chạy local; **CẢNH BÁO license AGPL** khi phân phối đông người + nặng, máy rẻ dễ bị kill.

UI trim: timeline kéo 2 tay cầm, preview, chọn nhạc, nút "Xuất".

## 8. Luật media (quan trọng)

Ảnh AI-sinh là **data URL** — chỉ xem trước. Khi đăng live, media phải là **URL công khai**: ảnh/video do AI sinh hoặc trong thư viện → đẩy qua `/api/upload/media` trước, rồi truyền URL vào `post-feed`. **Không bao giờ** gửi data URL vào `post-feed`.

## 9. Cấu trúc thư mục đề xuất

```
app/
  _layout.tsx            // Root layout + Providers
  (tabs)/ index.tsx (Tạo Bài Viết) | posts.tsx | cskh.tsx | ai-reply.tsx
components/              // Button, Input, Spinner, PostCard, ConversationItem, TrimSlider…
lib/
  api.ts                 // wrapper fetch (API_BASE_URL, xử lý lỗi + map fbError)
  types.ts | store.tsx   // Context
```

## 10. Tiêu chí hoàn thành (definition of done)

- [ ] Chạy được Android + iOS qua **Expo Go**, không lỗi build.
- [ ] 4 tab đúng mục 5.
- [ ] "Kiểm tra kết nối" → liệt kê Fanpage từ `pages`; token sai → lỗi tiếng Việt rõ.
- [ ] Sinh nội dung AI → sinh ảnh → đăng **sandbox** OK; → **live** thành công khi token/quyền đúng, `permalinkUrl` hiển thị.
- [ ] Đặt lịch: bài `scheduled` (≈ 10 phút sau) và có trong `GET /api/posts`; đến giờ FB đăng thật.
- [ ] CSKH sandbox đủ tính năng; **live** (nếu có quyền `pages_messaging`): đọc tin, gửi tin, seen, gợi ý AI trả 3 lựa chọn.
- [ ] Bình luận live: `cskh/comments` + reply qua `replies`; webhook `comments` cập nhật vào app sau < 30 giây.
- [ ] Trả lời AI: bật `autoReply` → `GET /api/ai/reply-config` phản ánh đúng.
- [ ] Video (nếu PA A): `/api/video/trim` test bằng video mẫu; đăng kèm video sandbox OK.
- [ ] Kết thúc bằng bảng: **Màn hình ↔ Endpoint ↔ Trạng thái test**. Ghi rõ những tính năng bị chặn bởi quyền FB (nếu có).

## 11. Ràng buộc

- Không dựng backend mới; endpoint mới phải báo lý do.
- **Không lưu/lộ token Facebook trong app**; không nhận token từ client (đã chặn ở section 2).
- Lỗi FB hiển thị `error.message` (đã dịch tiếng Việt) + `code` ở chế độ debug.
- Không hardcode URL/secret. Trước khi code, hỏi tối đa 3 câu.
