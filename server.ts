import express from "express";
import path from "path";
import crypto from "crypto";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { Type } from "@google/genai";
import dotenv from "dotenv";
import multer from "multer";
import { setupAuthRoutes } from "./src/auth-middleware";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(express.json({ limit: "30mb" }));


// ===== Multi-LLM Dispatcher =====
// Text generation via OpenAI-compatible /chat/completions.
// Mặc định: Cloudflare Workers AI. Muốn dùng Kilo Gateway cũ thì để LLM_BASE_URL trống (fallback).
const LLM_BASE_URL = process.env.LLM_BASE_URL || "https://api.kilo.ai/api/gateway";
const LLM_SYSTEM_PREAMBLE =
  "Bạn là trợ lý AI chuyên nghiệp của một fanpage bán hàng Việt Nam. Luôn trả lời bằng tiếng Việt, lịch sự, tự nhiên. Chỉ dùng thông tin nằm trong dữ liệu được cung cấp; tuyệt đối KHÔNG tự bịa giá, số liệu, sản phẩm.";
const LLM_DEFAULT_MODEL = process.env.LLM_MODEL || "@cf/meta/llama-3.1-8b-instruct-fp8";

interface AIConfig {
  model: string;
}

// Read AI model from request body with safe defaults (Cloudflare Workers AI hoặc Kilo)
const getAIConfig = (body: any): AIConfig => {
  const model = (body?.aiModel as string) || LLM_DEFAULT_MODEL;
  return { model };
};

// Robust JSON extraction from AI text (handles markdown code fences)
const parseAIJson = (text: string) => {
  const cleaned = text.trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) return JSON.parse(fenced[1].trim());
    const start = cleaned.search(/[[{]/);
    const end = Math.max(cleaned.lastIndexOf("]"), cleaned.lastIndexOf("}"));
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Không thể phân tích JSON từ phản hồi AI");
  }
};

// Lấy danh sách các phương án trả lời từ phản hồi LLM.
// Chịu được: mảng JSON [".."], object {"reply1":..,"reply2":..}, hoặc text thuần nhiều dòng.
const extractReplyOptions = (raw: string): string[] => {
  if (!raw || !raw.trim()) return [];
  let parsed: any = null;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    try {
      parsed = parseAIJson(raw); // xử lý fence ```json ... ```
    } catch {
      parsed = raw; // không phải JSON — dùng text thuần
    }
  }
  if (Array.isArray(parsed)) {
    return parsed
      .map((x: any) => {
        if (typeof x === "string") return x.trim();
        if (x && typeof x === "object") {
          // LLM đôi khi trả ["{'reply1':...}",..] — lấy giá trị text đầu tiên của object
          const vals = Object.values(x)
            .map((v) => (typeof v === "string" ? v : normStr(v)))
            .filter((s) => s.length > 3);
          return vals[0] || "";
        }
        return normStr(x);
      })
      .filter((x) => x.length > 0);
  }
  if (parsed && typeof parsed === "object") {
    const vals = Object.values(parsed)
      .map((x: any) => (typeof x === "string" ? x.trim() : normStr(x)))
      .filter((x) => x.length > 3);
    if (vals.length) return vals;
  }
  // Text thuần: tách theo số thứ tự "1." / dòng mới
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim().replace(/^\d+[.)]\s*/, ""))
    .filter((l) => l.length > 8);
  return lines.length > 1 ? lines : [normStr(raw)].filter(Boolean);
};

// Unified text-generation call (OpenAI-compatible: CF Workers AI hoặc Kilo).
const callLLM = async (
  aiConfig: AIConfig,
  prompt: string,
  options: { json?: boolean; schema?: any } = {}
): Promise<string> => {
  const { model: requestedModel } = aiConfig;
  const apiKey = process.env.LLM_API_KEY || process.env.KILO_API_KEY;
  if (!apiKey) {
    throw new Error("LLM_API_KEY is missing in process.env (set LLM_API_KEY hoặc KILO_API_KEY)");
  }
  // Đang dùng Cloudflare Workers AI mà model vẫn là tên Kilo cũ (vd "kilo-auto/free")
  // thì tự chuyển về model mặc định, tránh lỗi "No such model".
  const onCloudflare = LLM_BASE_URL.includes("cloudflare");
  const model =
    onCloudflare && !String(requestedModel).startsWith("@cf/")
      ? LLM_DEFAULT_MODEL
      : requestedModel;
  const body: any = {
    model,
    messages: [
      { role: "system", content: LLM_SYSTEM_PREAMBLE },
      { role: "user", content: prompt },
    ],
  };
  // NOTE: không dùng response_format: json_object vì một số backend trả
  // invalid_request_error. Dựa vào prompt + parseAIJson thay vào đó.
  const res = await fetch(`${LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(
      (data?.error?.message || data?.message) || `LLM API error (${res.status})`
    );
  }
  return data?.choices?.[0]?.message?.content || "";
};

// ===== Lưu trữ bền (JSON files) — dữ liệu sống qua restart/redeploy =====
// Ghi vào thư mục DATA_DIR (mặc định ./server-data ngay cạnh project).
// Trên Railway: gắn Volume vào /data rồi đặt env DATA_DIR=/data để dữ liệu
// không mất khi deploy lại (volume là ổ cố định, filesystem mặc định thì bị xoá).
const SERVER_DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "server-data");

// Ghi nguyên tử (tmp + rename): không bao giờ có file JSON hỏng giữa chừng.
const saveStoreFile = (name: string, data: any) => {
  try {
    fs.mkdirSync(SERVER_DATA_DIR, { recursive: true });
    const target = path.join(SERVER_DATA_DIR, `${name}.json`);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, target);
  } catch (err: any) {
    console.error(`[Persist] Không lưu được ${name}.json:`, err?.message);
  }
};

const loadStoreFile = <T>(name: string): T | null => {
  try {
    const p = path.join(SERVER_DATA_DIR, `${name}.json`);
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch (err: any) {
    console.error(`[Persist] Không đọc được ${name}.json:`, err?.message);
  }
  return null;
};

// Bài đặt lịch đã tới giờ → tự xuất bản (dùng cho cả cron 10s lẫn catch-up lúc khởi động).
const publishScheduledIfDue = (post: any, now: Date): boolean => {
  if (post.status !== "scheduled" || !post.scheduledTime || post.zernioPostId) return false;
  const schedDate = new Date(post.scheduledTime);
  if (schedDate > now) return false;
  console.log(`[Scheduler] Automatically publishing post: ${post.id}`);
  post.status = "published";
  post.publishedTime = now.toISOString();
  post.fbPostId = `109283748291038_${Math.floor(1000000000000 + Math.random() * 9000000000000)}`;
  post.fbPermalinkUrl = `https://facebook.com/109283748291038/posts/${post.fbPostId}`;
  post.metrics = {
    likes: Math.floor(Math.random() * 50) + 10,
    comments: Math.floor(Math.random() * 10),
    shares: Math.floor(Math.random() * 5),
    reach: Math.floor(Math.random() * 800) + 200,
    clicks: Math.floor(Math.random() * 80) + 15,
  };
  return true;
};

// In-Memory Database for Posts — nạp từ file nếu đã có, còn không thì bắt đầu rỗng.
let postsStore: any[] = loadStoreFile<any[]>("posts") ?? [];

// Catch-up lúc khởi động: bài hẹn giờ mà đã quá hạn trong lúc app offline vẫn được
// xuất bản ngay khi server lên lại.
{
  const bootNow = new Date();
  let bootPublished = false;
  for (const p of postsStore) {
    if (publishScheduledIfDue(p, bootNow)) bootPublished = true;
  }
  if (bootPublished) {
    saveStoreFile("posts", postsStore);
    console.log("[Persist] Đã xuất bản bù bài đăng hẹn giờ quá hạn sau khi khởi động lại");
  }
}

// Cron Job Simulation to publish scheduled posts (mỗi 10 giây)
setInterval(() => {
  const now = new Date();
  let changed = false;
  postsStore.forEach((post) => {
    if (publishScheduledIfDue(post, now)) changed = true;
  });
  if (changed) saveStoreFile("posts", postsStore);
}, 10000);

// API ROUTES

// 1. Get all posts
app.get("/api/posts", (req, res) => {
  res.json({ success: true, posts: postsStore });
});

// 2. Create post
app.post("/api/posts", (req, res) => {
  const newPost = {
    id: `post-${Date.now()}`,
    topic: req.body.topic || "Bài viết mới",
    content: req.body.content || "",
    tone: req.body.tone || "vui_ve",
    imageUrl: req.body.imageUrl || "",
    imagePrompt: req.body.imagePrompt || "",
    videoUrl: req.body.videoUrl || "",
    status: req.body.status || "draft",
    scheduledTime: req.body.scheduledTime || null,
    useAsKnowledge: !!req.body.useAsKnowledge,
    createdAt: new Date().toISOString(),
    metrics: { likes: 0, comments: 0, shares: 0, reach: 0, clicks: 0 },
    comments: [],
  };
  postsStore.unshift(newPost);
  saveStoreFile("posts", postsStore);
  res.json({ success: true, post: newPost });
});

// 3. Update post
app.put("/api/posts/:id", (req, res) => {
  const { id } = req.params;
  const index = postsStore.findIndex((p) => p.id === id);
  if (index === -1) {
    return res.status(404).json({ success: false, message: "Post not found" });
  }
  postsStore[index] = { ...postsStore[index], ...req.body };
  saveStoreFile("posts", postsStore);
  res.json({ success: true, post: postsStore[index] });
});

// 4. Delete post
app.delete("/api/posts/:id", (req, res) => {
  const { id } = req.params;
  postsStore = postsStore.filter((p) => p.id !== id);
  saveStoreFile("posts", postsStore);
  res.json({ success: true, message: "Deleted successfully" });
});

// 5. AI Generate Post Content
app.post("/api/ai/generate-content", async (req, res) => {
  try {
    const {
      topic,
      tone = "vui_ve",
      targetAudience = "Khách hàng Việt Nam",
      cta = "Inbox để được tư vấn",
      includeHashtags = true,
      includeEmojis = true,
      customInstructions = "",
    } = req.body;

    const aiConfig = getAIConfig(req.body);

    const prompt = `Viết 1 bài đăng Facebook chuyên nghiệp, thu hút người đọc cao (high engagement) bằng tiếng Việt cho Fanpage.
Thông tin yêu cầu:
- Chủ đề: ${topic}
- Phong cách / Giọng văn: ${tone} (vui vẻ, chuyên nghiệp, hài hước, giật gân, sang trọng, đồng cảm, chốt đơn)
- Đối tượng mục tiêu: ${targetAudience}
- Lời kêu gọi hành động (CTA): ${cta}
- Kèm Emojis sinh động: ${includeEmojis ? "Có" : "Không"}
- Kèm Hashtags hot: ${includeHashtags ? "Có" : "Không"}
${customInstructions ? `- Yêu cầu bổ sung: ${customInstructions}` : ""}

Cấu trúc bài viết cần có:
1. Câu Hook mở đầu cực kỳ gây chú ý (Gây tò mò hoặc đánh đúng nỗi đau)
2. Thân bài rõ ràng, xuống dòng thoáng mắt, dùng bullet points ngắn gọn
3. Lời kêu gọi hành động (CTA) quyết đoán
4. Bộ 4-6 Hashtags liên quan ở cuối bài.

Hãy trả về bài viết hoàn chỉnh sẵn sàng để đăng Facebook.`;

    const generatedText = await callLLM(aiConfig, prompt);

    res.json({
      success: true,
      content: generatedText,
    });
  } catch (error: any) {
    console.error("Error in /api/ai/generate-content:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to generate AI content",
    });
  }
});

// 6. AI Generate Visual Image for Post (Pollinations.ai — free, no key, no watermark)
app.post("/api/ai/generate-image", async (req, res) => {
  try {
    const { prompt: userPrompt, topic } = req.body;

    const imagePrompt = userPrompt || `Professional eye-catching marketing illustration for Facebook post about: ${topic}. Vibrant, high quality, modern design, 1:1 aspect ratio.`;

    // Pollinations: GET https://image.pollinations.ai/prompt/{prompt}?width=&height=&seed=&nologo=true
    // Returns image bytes directly. nologo removes the "pollinations" badge.
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt)}?width=1024&height=1024&nologo=true&seed=${Math.floor(Math.random() * 100000)}`;
    const imgRes = await fetch(url, { signal: AbortSignal.timeout(60000) });

    if (!imgRes.ok) {
      throw new Error(`Pollinations error (${imgRes.status})`);
    }

    const contentType = imgRes.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const imageUrl = `data:${contentType};base64,${buf.toString("base64")}`;

    res.json({ success: true, imageUrl, imagePrompt, provider: "pollinations" });
  } catch (error: any) {
    console.error("Error generating image via Pollinations:", error);
    // Fallback: high quality visual preset on quota or error
    res.json({
      success: true,
      imageUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80",
      imagePrompt: req.body.prompt || "Marketing AI Visual Banner",
      provider: "fallback-stock",
    });
  }
});

// 8. AI Auto-Reply Comment Generator
app.post("/api/ai/auto-reply-comment", async (req, res) => {
  try {
    const { postContent, commentText, replyTone = "thân thiện & chốt đơn" } = req.body;
    const aiConfig = getAIConfig(req.body);

    // Dữ liệu từ các bài viết đánh dấu "Dùng làm dữ liệu AI" (giá / sản phẩm / chính sách)
    const knowledge = getCskhKnowledge(commentText);

    const prompt = `Bạn là trợ lý Chăm sóc khách hàng Fanpage Facebook xuất sắc.
Nội dung bài viết: "${postContent}"
Bình luận của khách hàng: "${commentText}"
Yêu cầu giọng văn phản hồi: ${replyTone}
${knowledge ? `DỮ LIỆU TRA CỨU CỦA FANPAGE (bài viết đã đánh dấu / nguồn web, RANH GIỚI "&&&"):
&&&
${knowledge}
&&&
Chỉ dùng dữ liệu trên để trả lời về giá cả, sản phẩm, chính sách. KHÔNG tự bịa giá hoặc số liệu ngoài dữ liệu trên.` : ""}

Hãy đưa ra 3 mẫu câu trả lời bình luận ngắn gọn, lịch sự, thêm emoji thích hợp và kêu gọi inbox nếu cần. Trả về MỘT MẢNG JSON hợp lệ gồm 3 chuỗi: ["reply1","reply2","reply3"]. Chỉ trả về JSON thuần, không markdown.`;

    const raw = await callLLM(aiConfig, prompt, {
      json: true,
      schema: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    });

    const replies = parseAIJson(raw);
    res.json({ success: true, replies });
  } catch (error: any) {
    console.error("Error auto-replying comment:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// 10. Facebook Post Handler via Graph API
app.post("/api/facebook/post-feed", async (req, res) => {
  try {
    const { postId, isLiveMode, message, imageUrl, videoUrl, connectionMethod, scheduledTime } = req.body;

    if (!isLiveMode) {
      // Sandbox Simulation Mode
      const simulatedFbId = `fb_${Math.floor(1000000000000 + Math.random() * 9000000000000)}`;
      const permalink = `https://facebook.com/${simulatedFbId}`;

      const postIdx = postsStore.findIndex((p) => p.id === postId);
      if (postIdx !== -1) {
        postsStore[postIdx].status = "published";
        postsStore[postIdx].fbPostId = simulatedFbId;
        postsStore[postIdx].fbPermalinkUrl = permalink;
        postsStore[postIdx].publishedTime = new Date().toISOString();
        postsStore[postIdx].metrics = {
          likes: Math.floor(Math.random() * 40) + 5,
          comments: Math.floor(Math.random() * 12) + 1,
          shares: Math.floor(Math.random() * 6),
          reach: Math.floor(Math.random() * 900) + 300,
          clicks: Math.floor(Math.random() * 90) + 10,
        };
      }
      saveStoreFile("posts", postsStore);

      return res.json({
        success: true,
        mode: "SANDBOX_SIMULATION",
        fbPostId: simulatedFbId,
        permalinkUrl: permalink,
        rawResponse: {
          id: simulatedFbId,
          post_id: simulatedFbId,
          status: "SUCCESS",
          simulatedTimestamp: new Date().toISOString(),
          note: "Bài viết đã được giả lập gửi thành công qua Facebook Graph API",
        },
      });
    }

    // Live Facebook Graph API Mode
    const session = (req as any).session;
    if (!session?.selectedPageId || !session?.userAccessToken) {
      return res.status(401).json({ success: false, message: "Chưa đăng nhập Facebook hoặc chưa chọn Page" });
    }

    const pageId = session.selectedPageId;
    const pageAccessToken = session.userAccessToken;

    // Upload media if provided
    let uploadedMediaId: string | undefined;
    if (imageUrl && imageUrl.startsWith("data:")) {
      uploadedMediaId = await uploadFacebookPhoto(pageAccessToken, imageUrl);
    } else if (videoUrl && videoUrl.startsWith("data:")) {
      uploadedMediaId = await uploadFacebookVideo(pageAccessToken, videoUrl);
    }

    const body: any = { message };
    if (uploadedMediaId) {
      body.attached_media = [{ media_fbid: uploadedMediaId }];
    } else if (imageUrl) {
      body.url = imageUrl;
    } else if (videoUrl) {
      body.source = videoUrl;
    }
    if (scheduledTime) {
      body.published = false;
      body.scheduled_publish_time = Math.floor(new Date(scheduledTime).getTime() / 1000);
    }

    const postRes = await fetch(`https://graph.facebook.com/v19.0/${pageId}/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, access_token: pageAccessToken }),
    });

    const postData = await postRes.json();
    if (postData.error) {
      return res.status(400).json({ success: false, message: postData.error.message || "Không thể đăng lên Facebook" });
    }

    const postIdx = postsStore.findIndex((p) => p.id === postId);
    if (postIdx !== -1) {
      postsStore[postIdx].status = scheduledTime ? "scheduled" : "published";
      postsStore[postIdx].fbPostId = postData.id;
      postsStore[postIdx].fbPermalinkUrl = `https://facebook.com/${postData.id}`;
      postsStore[postIdx].publishedTime = scheduledTime ? undefined : new Date().toISOString();
    }
    saveStoreFile("posts", postsStore);

    return res.json({
      success: true,
      mode: "FACEBOOK_GRAPH_API",
      fbPostId: postData.id,
      permalinkUrl: `https://facebook.com/${postData.id}`,
      rawResponse: postData,
    });
  } catch (error: any) {
    console.error("Error posting to Facebook:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", app: "FB AI AutoPoster" });
});

const FACEBOOK_WEBHOOK_VERIFY_TOKEN = process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN || "post_ai_verify";

// Facebook Messenger webhook verification
app.get("/api/webhooks/facebook", (req, res) => {
  const mode = (req.query["hub.mode"] as string) || "";
  const token = (req.query["hub.verify_token"] as string) || "";
  const challenge = (req.query["hub.challenge"] as string) || "";

  if (mode === "subscribe" && token === FACEBOOK_WEBHOOK_VERIFY_TOKEN && challenge) {
    console.log("[Facebook Webhook] Verified");
    return res.status(200).send(challenge);
  }

  return res.status(403).json({ success: false, message: "Invalid verify token" });
});

// Facebook Messenger webhook events
app.post("/api/webhooks/facebook", async (req, res) => {
  try {
    const body = req.body;
    if (body.object === "page") {
      for (const entry of body.entry || []) {
        const pageId = entry.id;
        const accessToken = req.body.pageAccessToken || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "";

        for (const event of entry.messaging || []) {
          if (event.message && !event.message.is_echo) {
            const senderId = event.sender.id;
            const recipientId = event.recipient.id;
            const text = event.message.text || "";

            console.log(`[Facebook Webhook] Message from ${senderId} to ${recipientId}: ${text}`);

            // Lấy tên thật của người gửi từ Facebook Graph API
            let senderName = `Khách hàng ${senderId.slice(-4)}`;
            try {
              const userRes = await fetch(`https://graph.facebook.com/v19.0/${senderId}?fields=name&access_token=${encodeURIComponent(accessToken)}`);
              const userData = await userRes.json();
              if (userData.name) {
                senderName = userData.name;
              } else if (userData.error) {
                console.warn(`[Facebook Webhook] Cannot fetch sender name for ${senderId}:`, userData.error.message);
                senderName = `Khách hàng ${senderId.slice(-4)}`;
              }
            } catch (err) {
              console.error("[Facebook Webhook] Error fetching sender name:", err.message);
              senderName = `Khách hàng ${senderId.slice(-4)}`;
            }

            // Store in CSKH inbox
            const convId = `messenger_${senderId}_${recipientId}`;
            const existing = cskhStore.find((c) => c.id === convId);

            const newMessage = {
              id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              conversationId: convId,
              accountId: pageId,
              senderId: senderId,
              senderName: senderName,
              direction: "inbound",
              platform: "messenger",
              text: text,
              timestamp: new Date().toISOString(),
            };

            if (existing) {
              existing.messages = existing.messages || [];
              existing.messages.push(newMessage);
              existing.lastMessage = text;
              existing.lastMessageAt = newMessage.timestamp;
              existing.unreadCount = (existing.unreadCount || 0) + 1;
              existing.participantName = senderName;
              existing.participantId = senderId;
            } else {
              cskhStore.unshift({
                id: convId,
                accountId: pageId,
                platform: "messenger",
                participantId: senderId,
                participantName: senderName,
                lastMessage: text,
                lastMessageAt: newMessage.timestamp,
                unreadCount: 1,
                messages: [newMessage],
              });
            }

            saveStoreFile("cskh", cskhStore);

            // Trigger auto-reply if enabled
            if (replyConfigStore.autoReply) {
              maybeAutoReply({
                message: event.message,
                conversationId: convId,
                accountId: pageId,
                senderId: senderId,
                senderName: `Khách hàng ${senderId}`,
                pageId: recipientId,
                accessToken: accessToken,
              }).catch((err) => console.error("[Auto-Reply] Error:", err.message));
            }
          }
        }
      }
    }

    res.status(200).json({ success: true, message: "Webhook received" });
  } catch (error: any) {
    console.error("[Facebook Webhook] Error:", error.message);
    res.status(500).json({ success: false, message: error.message });
  }
});

// 12. Zernio Inbound Webhook Handler
app.post("/api/webhooks/zernio", (req, res) => {
  try {
    const signature = req.headers["x-zernio-signature"] as string;
    const webhookSecret = process.env.ZERNIO_WEBHOOK_SECRET;

    if (webhookSecret && signature) {
      const rawBody = JSON.stringify(req.body);
      const expectedSignature = crypto
        .createHmac("sha256", webhookSecret)
        .update(rawBody)
        .digest("hex");

      if (signature !== expectedSignature) {
        console.error("[Zernio Webhook] Invalid signature");
        return res.status(401).json({ success: false, message: "Invalid signature" });
      }
    }

    const { event, post, id, timestamp } = req.body;
    console.log(`[Zernio Webhook] Received event: ${event}`);

    // ===== CSKH events first: live inbox push (no post lookup needed) =====
    if (event === "message.received" || event === "comment.received") {
      if (event === "comment.received") {
        console.log(`[CSKH Webhook] Comment received: ${req.body?.comment?.id || ""}`);
      }
      if (event === "message.received") {
        console.log(`[Zernio Webhook] raw message payload: ${JSON.stringify(req.body).slice(0, 600)}`);
      }
      const accountId = req.body?.accountId || req.body?.account_id || replyConfigStore.zernioAccountId || "";
      const convId = findConvId(req.body);
      if (event === "message.received" && convId) {
        console.log(`[CSKH Webhook] Message received in conversation: ${convId}`);
        const msgRaw = req.body?.message || req.body?.data || {};
        const platform = normStr(pick(msgRaw, ["platform", "source", "channel"])).toLowerCase() || "facebook";
        const conv = cskhStore.find((c) => c.id === convId);
        const normMsg = () => normalizeCskhMsg(msgRaw, convId);
        if (conv) {
          const msg = normMsg();
          conv.messages.push(msg);
          conv.lastMessage = msg.text;
          conv.lastMessageAt = msg.timestamp;
          conv.unreadCount = (conv.unreadCount || 0) + 1;
          conv.isMyReply = false;
        } else {
          cskhStore.unshift({
            id: convId,
            accountId,
            accountName: "Fanpage",
            platform,
            participantId: pick(msgRaw, ["senderId", "sender.id"]) || "",
            participantName: normStr(pick(msgRaw, ["senderName", "sender.name"]) ?? "Khách hàng"),
            participantAvatar: pick(msgRaw, ["senderAvatar", "sender.avatar"]),
            lastMessage: "",
            lastMessageAt: new Date().toISOString(),
            unreadCount: 1,
            isMyReply: false,
            messages: [],
          });
          const fresh = cskhStore[0];
          const msg = normMsg();
          fresh.messages = [msg];
          fresh.lastMessage = msg.text;
          fresh.lastMessageAt = msg.timestamp;
        }
      }
      // Nếu bật "Trả lời tự động" trong tab Trả lời AI → server tự sinh + gửi câu trả lời
      void maybeAutoReply(req.body);

      saveStoreFile("cskh", cskhStore);
      return res.status(200).json({ success: true, message: "CSKH webhook processed" });
    }

    // ===== Post events =====
    const postIdx = postsStore.findIndex((p) => p.zernioPostId === post?.id);
    if (postIdx === -1) {
      return res.status(200).json({ success: true, message: "Webhook acknowledged" });
    }

    switch (event) {
      case "post.published": {
        const fbPlatform = post?.platforms?.find(
          (p: any) => p.platform === "facebook"
        );
        postsStore[postIdx].status = "published";
        postsStore[postIdx].publishedTime = timestamp || new Date().toISOString();
        if (fbPlatform?.platformPostId) {
          postsStore[postIdx].fbPostId = fbPlatform.platformPostId;
        }
        if (fbPlatform?.publishedUrl) {
          postsStore[postIdx].fbPermalinkUrl = fbPlatform.publishedUrl;
        }
        break;
      }
      case "post.failed": {
        postsStore[postIdx].status = "failed";
        postsStore[postIdx].errorMessage = post?.status || "Post failed on Zernio";
        break;
      }
      case "post.scheduled": {
        postsStore[postIdx].status = "scheduled";
        break;
      }
      case "post.cancelled": {
        postsStore[postIdx].status = "draft";
        postsStore[postIdx].errorMessage = "Cancelled via Zernio";
        break;
      }
      default:
        console.log(`[Zernio Webhook] Unhandled post event: ${event}`);
    }

    saveStoreFile("posts", postsStore);
    res.status(200).json({ success: true, message: "Webhook processed" });
  } catch (error: any) {
    console.error("[Zernio Webhook] Error processing webhook:", error);
    res.status(200).json({ success: true, message: "Webhook acknowledged with error" });
  }
});

// =====================================================================
// CSKH — Chăm Sóc Khách Hàng via Facebook Messenger/Comments
// =====================================================================
const FACEBOOK_GRAPH_BASE = "https://graph.facebook.com/v19.0";

const fbCskhFetch = async (
  accessToken: string,
  pageId: string,
  subPath: string,
  opts: { method?: string; query?: Record<string, string>; body?: any } = {}
) => {
  const url = new URL(`${FACEBOOK_GRAPH_BASE}${subPath}`);
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
    }
  }
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("pageId", pageId);

  const res = await fetch(url.toString(), {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `Facebook API error (${res.status})`;
    throw new Error(msg);
  }
  return data;
};

interface CskhMsg {
  id: string;
  conversationId: string;
  accountId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  direction: "inbound" | "outbound";
  text: string;
  platform: string;
  status?: string;
  timestamp: string; // ISO
}

interface CskhConv {
  id: string;
  accountId: string;
  accountName?: string;
  platform: string;
  participantId: string;
  participantName: string;
  participantAvatar?: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  isMyReply?: boolean;
  isArchived?: boolean;
  messages: CskhMsg[];
}

interface CskhCommentRec {
  id: string;
  postId: string;
  accountId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  timestamp: string;
  isHidden?: boolean;
  aiReply?: string;
  isReplied?: boolean;
}

// readonly traversal helper: dig a value from nested object via dotted keys
const pickPath = (obj: any, key: string) => {
  if (obj === null || obj === undefined) return undefined;
  const parts = key.split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur && typeof cur === "object" && p in cur) cur = cur[p];
    else return undefined;
  }
  return cur === null || cur === undefined ? undefined : cur;
};
const pick = (obj: any, keys: string[]) => {
  for (const k of keys) {
    const v = pickPath(obj, k);
    if (v !== undefined) return v;
  }
  return undefined;
};
const normStr = (v: any) => (typeof v === "string" ? v : v && typeof v === "object" ? JSON.stringify(v) : v != null ? String(v) : "");

// Tìm ID hội thoại từ payload webhook của Zernio — thử nhiều tên field/nesting
// vì payload thực tế có thể khác tài liệu mẫu.
const findConvId = (payload: any): string =>
  normStr(pick(payload, [
    "conversationId", "conversation_id", "conversationID", "conversation_id.id",
    "conversation.id", "conversation._id", "threadId", "thread_id",
    "data.conversationId", "data.conversation_id", "data.conversation.id",
    "message.conversationId", "message.conversation_id",
  ]) ?? "");

/* ---------- CSKH inbox storage ---------- */

// CSKH inbox — nạp từ file nếu đã có dữ liệu thật; không seed dữ liệu mẫu nữa.
let cskhStore: CskhConv[] =
  loadStoreFile<CskhConv[]>("cskh") ?? [];

// Comments storage — không seed dữ liệu mẫu nữa.
let cskhComments: CskhCommentRec[] = [];

const zernioCskhFetch = async (
  apiKey: string,
  subPath: string,
  opts: { method?: string; query?: Record<string, string>; body?: any } = {}
) => {
  const url = new URL(`${ZERNIO_API_BASE}${subPath}`);
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    method: opts.method || "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "x-request-id": crypto.randomUUID(),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = pick(data, ["message", "error.message", "error", "detail"]);
    throw new Error(msg ? `Zernio API (${res.status}): ${normStr(msg)}` : `Zernio API error (${res.status})`);
  }
  return data;
};

/* Normalize a raw Zernio conversation item into our CskhConv shape */
// Trích xuất recipient ID từ conversation ID (format: messenger_{senderId}_{recipientId})
const extractRecipientId = (conversationId: string): string => {
  const parts = conversationId.split('_');
  if (parts.length >= 3 && parts[0] === 'messenger') {
    return parts.slice(2).join('_');
  }
  return '';
};

const normalizeCskhConv = (item: any): CskhConv => {
  const accountId = pick(item, ["accountId", "account_id"]) || "";
  const id = pick(item, ["id", "_id", "conversationId", "conversation_id"]) || "";
  const platform = normStr(pick(item, ["platform", "source", "channel", "socialPlatform"])).toLowerCase() || "facebook";
  const profile = item.profile || item.participant || item.contact || {};
  const participant = item.participant || {};
  const lastMsgObj = item.lastMessage || item.last_message || {};
  const lastMsgText = pick(lastMsgObj, ["text", "content", "message"]) ?? item.lastMessageText ?? "…";
  return {
    id,
    accountId,
    accountName: pick(item, ["accountName", "account.name", "pageName"]),
    platform,
    participantId: pick(item, ["participantId", "participant.id", "recipientId", "participant.id", "userId"]) || "",
    participantName: pick(item, ["participantName", "participant.name", "profile.name", "recipientName", "participant.displayName"]) || "Khách hàng",
    participantAvatar: pick(item, ["participantAvatar", "participant.avatar", "profile.avatar", "profile.picture", "recipientAvatar"]),
    lastMessage: normStr(lastMsgText),
    lastMessageAt: pick(lastMsgObj, ["timestamp", "createdAt", "at"]) ?? pick(item, ["lastMessageAt", "updatedAt", "last_message_at"]) ?? new Date().toISOString(),
    unreadCount: pick(item, ["unreadCount", "unread", "unread_messages_count"]) || 0,
    isMyReply: !!pick(item, ["isMyReply", "lastMessage.direction"]) ? pick(item, ["lastMessage.direction", "last_message.direction"]) === "outbound" : undefined,
    isArchived: !!pick(item, ["isArchived", "archived", "is_archived"]),
    messages: [],
  };
};

const normalizeCskhMsg = (item: any, convId: string): CskhMsg => {
  const accountId = pick(item, ["accountId", "account_id"]) || "";
  const conv = accountId ? cskhStore.find((c) => c.id === convId) : undefined;
  const participantId = conv?.participantId || "";
  const senderId = pick(item, ["senderId", "sender.id", "userId", "from.id", "authorId"]) || "";
  const out = pick(item, ["direction"]) === "outbound"
    || pick(item, ["type"]) === "outbound"
    || (senderId && senderId === (conv?.accountId || ""))
    || (senderId && accountId && senderId === accountId)
    || (senderId === "page-owner");
  const inbound = !out && (senderId && senderId === participantId);
  const senderName = pick(item, ["senderName", "sender.name", "from.name", "authorName"]) || (out || inbound ? conv?.participantName : "") || (out ? "Fanpage" : "Khách hàng");
  return {
    id: pick(item, ["id", "_id", "messageId", "message_id"]) || `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId: convId,
    accountId,
    senderId,
    senderName: normStr(senderName),
    senderAvatar: pick(item, ["senderAvatar", "sender.avatar", "from.avatar"]),
    direction: out ? "outbound" : "inbound",
    text: normStr(pick(item, ["text", "content", "message", "body"]) ?? item),
    platform: normStr(pick(item, ["platform", "source", "channel"])).toLowerCase() || conv?.platform || "facebook",
    status: pick(item, ["status", "deliveryStatus", "state"]),
    timestamp: pick(item, ["timestamp", "createdAt", "sentAt", "at"]) ?? new Date().toISOString(),
  };
};

// Strip messages for the lightweight list response
const cskhSummary = (c: CskhConv) => ({ ...c, messages: undefined });

/* 1. List conversations via Facebook Messenger */
app.post("/api/cskh/conversations", async (req, res) => {
  try {
    const { mode, apiKey, accountId, search } = req.body;
    const session = (req as any).session;
    const live = mode === "live" && apiKey && session?.userAccessToken && session?.selectedPageId;

    if (live) {
      const pageId = session.selectedPageId;
      const accessToken = session.userAccessToken;
      const raw = await fbCskhFetch(accessToken, pageId, "/me/conversations", {
        query: { fields: "participants,subject,snippet,updated_time,unread", ...(search ? { q: normStr(search) } : {}) },
      });
      const arr = raw?.data || [];
      const conversations = arr.map((item: any) => {
        const c = normalizeCskhConv(item);
        const local = cskhStore.find((x) => x.id === c.id);
        if (!local) cskhStore.unshift({ ...c, messages: [] });
        else { local.unreadCount = c.unreadCount; local.lastMessage = c.lastMessage; local.lastMessageAt = c.lastMessageAt; }
        return c;
      });
      saveStoreFile("cskh", cskhStore);
      return res.json({ success: true, mode: "facebook", conversations, raw });
    }

    // Sandbox / fallback
    let list = cskhStore.filter((c) => !c.isArchived);
    if (search) {
      const q = normStr(search).toLowerCase();
      list = list.filter((c) => (c.participantName || '').toLowerCase().includes(q) || (c.lastMessage || '').toLowerCase().includes(q));
    }
    return res.json({ success: true, mode: 'sandbox', conversations: list.map(cskhSummary) });
  } catch (error: any) {
    console.error("Error listing CSKH conversations:", error);
    res.status(500).json({ success: false, message: error.message || "Không thể tải hộp thư CSKH" });
  }
});

/* 2. Messages of one conversation via Facebook Messenger */
app.post("/api/cskh/conversations/:id/messages", async (req, res) => {
  try {
    const { mode, apiKey, accountId } = req.body;
    const convId = req.params.id;
    const session = (req as any).session;
    const live = mode === "live" && apiKey && session?.userAccessToken && session?.selectedPageId;

    if (live) {
      const pageId = session.selectedPageId;
      const accessToken = session.userAccessToken;
      const raw = await fbCskhFetch(accessToken, pageId, `/me/conversations/${encodeURIComponent(convId)}/messages`, {
        query: { fields: "message,from,to,created_time" },
      });
      const arr = raw?.data || [];
      const messages = arr.map((it: any) => normalizeCskhMsg(it, convId));
      const local = cskhStore.find((x) => x.id === convId);
      if (local) { local.messages = messages; local.unreadCount = 0; }
      else {
        cskhStore.unshift({ id: convId, accountId: session.selectedPageId, accountName: "Fanpage", platform: "facebook", participantId: "", participantName: "Khách hàng", lastMessage: "", lastMessageAt: new Date().toISOString(), unreadCount: 0, messages });
      }
      const conv = cskhStore.find((x) => x.id === convId)!;
      saveStoreFile("cskh", cskhStore);
      return res.json({ success: true, mode: "facebook", conversation: conv, messages, raw });
    }

    const conv = cskhStore.find((c) => c.id === convId);
    if (!conv) return res.status(404).json({ success: false, message: "Không tìm thấy đoạn hội thoại." });
    conv.unreadCount = 0;
    saveStoreFile("cskh", cskhStore);
    return res.json({ success: true, mode: "sandbox", conversation: conv, messages: conv.messages });
  } catch (error: any) {
    console.error("Error loading CSKH messages:", error);
    res.status(500).json({ success: false, message: error.message || "Không thể tải tin nhắn" });
  }
});

/* 3. Send a CSKH message (live via Facebook Messenger, else sandbox append) */
app.post("/api/cskh/send", async (req, res) => {
  try {
    const { conversationId, message } = req.body;
    const text = normStr(message).trim();
    if (!text) return res.status(400).json({ success: false, message: "Tin nhắn trống." });
    if (!conversationId) return res.status(400).json({ success: false, message: "Thiếu conversationId." });

    const session = (req as any).session;
    const accessToken = session?.userAccessToken;
    const pageId = session?.selectedPageId;

    // Nếu đã đăng nhập Facebook và có page/token, ưu tiên gửi live
    const live = !!accessToken && !!pageId;
    const result = await sendCskhMessage({
      mode: live ? "live" : "sandbox",
      conversationId,
      text,
      accessToken,
      pageId,
      recipientId: extractRecipientId(conversationId),
    });
    if (!result.success) return res.status(result.status || 500).json({ success: false, message: result.message || result.error });
    return res.json({ success: true, mode: result.mode, message: result.message });
  } catch (error: any) {
    console.error("Error sending CSKH message:", error);
    res.status(500).json({ success: false, message: error.message || "Không thể gửi tin nhắn" });
  }
});

/* ===== CSKH Test helper ===== */
// Chỉ dùng để test frontend, xóa sau khi đã xác nhận hoạt động.
app.post('/api/cskh/seed-test', async (req, res) => {
    try {
      const convId = 'messenger_test_' + Date.now();
      cskhStore.unshift({
        id: convId,
        accountId: 'test-page',
        accountName: 'Test Page',
        platform: 'messenger',
        participantId: 'test-user',
        participantName: 'Khách hàng Test',
        lastMessage: 'Test message',
        lastMessageAt: new Date().toISOString(),
        unreadCount: 1,
        isMyReply: false,
        messages: [
          {
            id: 'm1',
            conversationId: convId,
            accountId: 'test-page',
            senderId: 'test-user',
            senderName: 'Khách hàng Test',
            direction: 'inbound',
            text: 'Xin chào shop, em muốn hỏi về sản phẩm ạ',
            platform: 'messenger',
            status: 'received',
            timestamp: new Date(Date.now() - 60000).toISOString(),
          },
        ],
      });
      saveStoreFile('cskh', cskhStore);
      return res.json({ success: true, conversationId: convId });
    } catch (e: any) {
      return res.status(500).json({ success: false, message: e.message || 'Seed failed' });
    }
  });

const REPLY_CONFIG_PATH = path.join(SERVER_DATA_DIR, "reply-config.json");

interface AIReplyStyle {
  id: string;
  name: string;
  emoji?: string;
  tone: string;
  instructions?: string;
  isActive: boolean;
}

interface AIKnowledgeDoc {
  id: string;
  title: string;
  url?: string;
  text: string;
  origin: "web" | "paste";
  isActive: boolean;
  charCount: number;
  createdAt: string;
}

interface AIReplyConfig {
  styles: AIReplyStyle[];
  knowledgeDocs: AIKnowledgeDoc[];
  autoReply: boolean;
  maxReplyWords: number;
  zernioApiKey?: string;
  zernioAccountId?: string;
}

const defaultReplyStyles: AIReplyStyle[] = [
  { id: "style-than-thien-chot-don", name: "Thân thiện & Chốt đơn", emoji: "😊", tone: "thân thiện, gần gũi, khéo chốt đơn", instructions: "Xưng hô dạ/ạ, cảm ơn khách, nếu khách hỏi giá thì dựa vào dữ liệu bài viết để nêu giá và chốt đơn lịch sự.", isActive: true },
  { id: "style-nhiet-tinh-giai-dap", name: "Nhiệt tình & Giải đáp", emoji: "🔥", tone: "nhiệt tình, tỉ mỉ giải đáp thắc mắc", instructions: "Giải thích rõ ràng từng bước, ưu tiên thông tin có trong dữ liệu bài viết, mời khách inbox để hỗ trợ thêm.", isActive: true },
  { id: "style-hai-huoc-goi-mo", name: "Hài hước & Gợi mở", emoji: "😂", tone: "vui vẻ, hài hước nhẹ nhàng, dễ gần", instructions: "Thêm 1–2 câu đùa gọn, không dài dòng, giữ thiện cảm và gợi ý sản phẩm.", isActive: false },
  { id: "style-chuyen-nghiep-lich-su", name: "Chuyên nghiệp & Lịch sự", emoji: "💼", tone: "chuyên nghiệp, lịch sự, đúng trọng tâm", instructions: "Trả lời ngắn gọn đúng trọng tâm, không suồng sã, nêu rõ thông tin giá/cam kết từ dữ liệu.", isActive: false },
];

const defaultReplyConfig = (): AIReplyConfig => ({
  styles: defaultReplyStyles,
  knowledgeDocs: [],
  autoReply: false,
  maxReplyWords: 50,
});

const loadReplyConfig = (): AIReplyConfig => {
  try {
    if (fs.existsSync(REPLY_CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(REPLY_CONFIG_PATH, "utf-8"));
      return { ...defaultReplyConfig(), ...raw };
    }
  } catch (err) {
    console.error("[ReplyConfig] Không đọc được file cấu hình:", err);
  }
  return defaultReplyConfig();
};

let replyConfigStore: AIReplyConfig = loadReplyConfig();

const saveReplyConfig = (cfg: AIReplyConfig) => {
  replyConfigStore = cfg;
  try {
    fs.mkdirSync(path.dirname(REPLY_CONFIG_PATH), { recursive: true });
    fs.writeFileSync(REPLY_CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (err) {
    console.error("[ReplyConfig] Không lưu được cấu hình:", err);
  }
};

// Bài viết đánh dấu "Dùng làm dữ liệu AI" — ưu tiên theo độ liên quan từ khóa với câu khách vừa gửi
const rankPostsByQuery = (posts: any[], query: string): any[] => {
  if (!query) return posts.slice(0, 8);
  const terms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  if (!terms.length) return posts.slice(0, 8);
  const scored = posts.map((p) => {
    const topic = `${p.topic || ""}`.toLowerCase();
    const body = `${p.topic || ""} ${p.content || ""}`.toLowerCase();
    const topicHits = terms.reduce((s, t) => s + (topic.includes(t) ? 1 : 0), 0);
    const hits = terms.reduce((s, t) => s + (body.includes(t) ? 1 : 0), 0);
    return { p, topicHits, hits, rank: hits * 2 + (p.status === "published" ? 1 : 0) };
  });
  // Chỉ giữ bài liên quan: khớp từ ở TIÊU ĐỀ, hoặc từ >= 2 từ trong nội dung.
  // (Lọc ≥1 từ dễ false-positive: "hàng" trong "gửi hàng" khớp "CÒN HÀNG"...)
  return scored
    .filter((x) => x.topicHits > 0 || x.hits >= 2)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 8)
    .map((x) => x.p);
};

const getCskhKnowledge = (query = ""): string => {
  const parts: string[] = [];
  (replyConfigStore.knowledgeDocs || []).filter((d) => d.isActive !== false).forEach((d) => {
    const label = d.url ? `[${d.title}] (${d.url})` : `[${d.title}]`;
    parts.push(`${label}\n${d.text}`);
  });
  rankPostsByQuery(postsStore.filter((p) => p.useAsKnowledge), query).forEach((p) => {
    parts.push(`[Bài viết "${p.topic || "không tiêu đề"}"]\n${p.content || ""}`);
  });
  let text = parts.join("\n---\n");
  if (text.length > 60000) text = text.slice(0, 60000);
  return text;
};

const buildCskhReplyPrompt = (opts: {
  historyText: string;
  customerName: string;
  style?: AIReplyStyle | null;
  replyTone?: string;
  maxWords?: number;
  knowledge?: string;
}): string => {
  const { historyText, customerName, style, replyTone, maxWords, knowledge } = opts;
  const styleLine = style
    ? `Phong cách: ${style.name} ${style.emoji || ""}\nMô tả giọng văn: ${style.tone}${style.instructions ? `\nHướng dẫn riêng: ${style.instructions}` : ""}`
    : `Yêu cầu giọng văn phản hồi: ${replyTone || "thân thiện & chốt đơn"}`;
  const wordCap = maxWords || 50;

  return `Bạn là chuyên viên Chăm sóc khách hàng (CSKH) chuyên nghiệp của một Fanpage trên Zernio Inbox.
Khách hàng hiện tại: ${customerName}
${styleLine}

Lịch sử hội thoại gần nhất (RANH GIỚI "==="):
===
${historyText || "Chưa có tin nhắn nào trong hội thoại."}
===
${knowledge ? `DỮ LIỆU TRA CỨU CỦA FANPAGE (bài viết đã đánh dấu / nguồn web, RANH GIỚI "&&&"):
&&&
${knowledge}
&&&
Chỉ dựa vào dữ liệu trên để trả lời về giá, sản phẩm, chính sách, khuyến mãi.` : `Ghi chú: lượt này KHÔNG có dữ liệu tra cứu nào được cung cấp. Không được bịa bất kỳ giá / số liệu / sản phẩm / chương trình nào.`}

Quy tắc quan trọng: Nếu không có dữ liệu khớp cho thắc mắc của khách (nhất là giá, khuyến mãi, tình trạng hàng), đừng bịa — trả lời lịch sự như "Dạ để em nhờ shop báo lại chính xác nhất cho mình ạ 🙏" và mời khách hỏi tiếp. TUYỆT ĐỐI KHÔNG tự bịa giá, số liệu, sản phẩm, chương trình. Tuyệt đối CẤM các câu từ chối kiểu "Tôi xin lỗi, tôi không thể giúp bạn" — nếu tin khách rác/không rõ ý (gõ bậy, ký tự lộn xộn), hãy hỏi lại lịch sự để làm rõ, như: "Dạ bạn ơi, bạn muốn hỏi shop điều gì ạ? 😊". Trả về câu trả lời là text thuần, KHÔNG được trả về JSON/markdown.

Hãy soạn 3 mẫu câu trả lời ngắn gọn (≤ ${wordCap} từ mỗi câu), lịch sự, khéo chốt đơn / giữ chân khách, có thể thêm emoji thích hợp, không lặp lại ý. Trả về 3 câu riêng biệt: dùng JSON string array ["...","...","..."] hoặc object {"reply1":"..","reply2":"..","reply3":".."} hoặc 3 dòng đánh số 1. 2. 3. Nếu dùng JSON thì chỉ JSON thuần, không markdown, không chữ thừa. TUYỆT ĐỐI không được đưa các ký tự "===", "&&&", "&&" vào câu trả lời.`;
};

// Dùng chung cho endpoint /api/cskh/send và auto-reply server-side
const sendCskhMessage = async (opts: {
  mode?: string;
  apiKey?: string;
  accountId?: string;
  conversationId: string;
  text: string;
  accessToken?: string;
  pageId?: string;
  recipientId?: string;
}): Promise<{ success: boolean; mode?: string; message?: CskhMsg; status?: number; error?: string }> => {
  const { mode, apiKey, accountId, conversationId, text, accessToken, pageId, recipientId } = opts;

  // Live Facebook Messenger API
  if (mode === "live" && accessToken && pageId) {
    try {
      const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          recipient: { id: recipientId || "" },
          message: { text },
        }),
        signal: AbortSignal.timeout(30000),
      } as any);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        const errMsg = data?.error?.message || `Facebook API error (${res.status})`;
        return { success: false, mode: "facebook", error: errMsg };
      }

      const sent: CskhMsg = {
        id: data.message_id || `m-${Date.now()}`,
        conversationId,
        accountId: accountId || pageId || "",
        senderId: pageId || "page-owner",
        senderName: "Fanpage",
        direction: "outbound",
        text,
        platform: "facebook",
        status: "sent",
        timestamp: new Date().toISOString(),
      };
      const local = cskhStore.find((c) => c.id === conversationId);
      if (local) {
        local.messages.push(sent);
        local.lastMessage = text;
        local.lastMessageAt = sent.timestamp;
        local.unreadCount = 0;
        local.isMyReply = true;
        saveStoreFile("cskh", cskhStore);
      }
      return { success: true, mode: "facebook", message: sent };
    } catch (err: any) {
      return { success: false, mode: "facebook", error: err.message };
    }
  }

  // Fallback sandbox
  const conv = cskhStore.find((c) => c.id === conversationId);
  if (!conv) return { success: false, status: 404, error: "Không tìm thấy đoạn hội thoại." };
  const sent: CskhMsg = {
    id: `m-${Date.now()}`,
    conversationId,
    accountId: conv.accountId || "acct-demo-shop",
    senderId: "page-owner",
    senderName: conv.accountName || "Fanpage",
    direction: "outbound",
    text,
    platform: conv.platform || "facebook",
    status: "delivered",
    timestamp: new Date().toISOString(),
  };
  conv.messages.push(sent);
  conv.lastMessage = text;
  conv.lastMessageAt = sent.timestamp;
  conv.unreadCount = 0;
  conv.isMyReply = true;
  saveStoreFile("cskh", cskhStore);
  return { success: true, mode: "sandbox", message: sent };
};

// Fire-and-forget: khi webhook nhận tin khách mới và bật "Trả lời tự động",
// tự sinh + tự gửi câu trả lời theo phong cách active & dữ liệu bài viết.
const maybeAutoReply = async (payload: any) => {
  try {
    const cfg = replyConfigStore;
    if (!cfg.autoReply) return;
    const convId = findConvId(payload);
    if (!convId) return;
    const msgRaw = payload?.message || payload?.data || {};
    const senderName = normStr(pick(msgRaw, ["senderName", "sender.name"]) ?? "Khách hàng");
    const accountId = payload?.accountId || payload?.account_id || "";

    const local = cskhStore.find((c) => c.id === convId);
    const history = (local?.messages || []).slice(-8);
    const historyText = history
      .map((m: any) => `${m.direction === "outbound" ? "Fanpage" : senderName} : ${normStr(m.text)}`)
      .join("\n");
    const query = normStr(history[history.length - 1]?.text || normStr(pick(msgRaw, ["text", "content", "message"])));
    const style = (cfg.styles || []).find((s) => s.isActive) || cfg.styles?.[0] || null;
    const knowledge = getCskhKnowledge(query);

    const prompt = buildCskhReplyPrompt({
      historyText,
      customerName: senderName,
      style,
      maxWords: cfg.maxReplyWords,
      knowledge,
    });
    const raw = await callLLM({ model: process.env.KILO_AI_MODEL || LLM_DEFAULT_MODEL }, prompt, { json: true });
    const replies = extractReplyOptions(raw);
    const replyText = normStr(replies[0]).trim();
    if (!replyText) return;

    const apiKey = cfg.zernioApiKey || process.env.ZERNIO_API_KEY || "";
    const session = (payload as any)?.session || (payload as any)?.req?.session;
    const accessToken = session?.userAccessToken || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "";
    const pageId = session?.selectedPageId || process.env.FACEBOOK_PAGE_ID || "";

    // Extract recipient ID from payload or conversation store
    const conv = cskhStore.find((c) => c.id === convId);
    const recipientId = pick(msgRaw, ["senderId", "sender.id", "from.id", "authorId"]) || conv?.participantId || "";
    const sendAccountId = (accountId || cfg.zernioAccountId || "").trim();

    const live = !!(accessToken && recipientId);
    const result = await sendCskhMessage({
      mode: live ? "live" : "sandbox",
      apiKey,
      accountId: sendAccountId,
      conversationId: convId,
      text: replyText,
      accessToken,
      pageId,
      recipientId,
    });
    console.log(`[AutoReply] Đã tự gửi "${replyText.slice(0, 60)}…" (style: ${style?.name || "mặc định"}) cho hội thoại ${convId} → ${result.mode} (sentId=${result.message?.id || "n/a"})`);
  } catch (err) {
    console.error("[AutoReply] Lỗi không tự động trả lời được:", err);
  }
};

// Trích xuất văn bản đọc được từ HTML (không cần thư viện ngoài)
const extractWebText = (html: string): { title: string; text: string } => {
  const titleMatch =
    html.match(/<title[^>]*>([^<]*)<\/title>/i) ||
    html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/property=["']og:title["'][^>]*content=(["'])([\s\S]*?)\1/i);
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const text = cleaned
    .replace(/<br[^>]*>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|header|footer)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { title: titleMatch?.[1]?.trim() || "Nội dung web", text: text.slice(0, 30000) };
};

/* 4. Mark conversation as read */
app.post("/api/cskh/read", async (req, res) => {
  try {
    const { mode, apiKey, accountId, conversationId } = req.body;
    if (mode === "live" && apiKey) {
      const raw = await zernioCskhFetch(apiKey, `/inbox/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: "POST",
        query: accountId ? { accountId } : {},
      });
      return res.json({ success: true, mode: "zernio", raw });
    }
    const conv = cskhStore.find((c) => c.id === conversationId);
    if (conv) {
      conv.unreadCount = 0;
      saveStoreFile("cskh", cskhStore);
    }
    return res.json({ success: true, mode: "sandbox" });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || "Không thể đánh dấu đã đọc" });
  }
});

/* 5. Comments on a post (live via Zernio inbox/comments, else sandbox) */
app.post("/api/cskh/comments", async (req, res) => {
  try {
    const { mode, apiKey, accountId, postId } = req.body;
    const pid = normStr(postId).trim();
    if (!pid) return res.json({ success: true, mode: mode === "live" ? "zernio" : "sandbox", comments: [], message: "Nhập Post ID để tải bình luận." });

    if (mode === "live" && apiKey) {
      const raw = await zernioCskhFetch(apiKey, `/inbox/comments/${encodeURIComponent(pid)}`, { query: { accountId } });
      const arr = Array.isArray(raw) ? raw : raw?.comments || raw?.data || [];
      const comments = (arr as any[]).map((it: any) => ({
        id: pick(it, ["id", "_id", "commentId", "comment_id"]) || `c-${Date.now()}`,
        postId: pid,
        accountId: accountId || "",
        authorName: normStr(pick(it, ["authorName", "userName", "from.name", "author.name"]) ?? "Khách hàng"),
        authorAvatar: pick(it, ["authorAvatar", "userAvatar", "from.avatar", "author.avatar"]),
        text: normStr(pick(it, ["text", "content", "message"]) ?? it),
        timestamp: pick(it, ["timestamp", "createdAt", "created_at"]) ?? new Date().toISOString(),
        mediaUrl: pick(it, ["mediaUrl", "attachment.url"]),
        isHidden: !!pick(it, ["isHidden", "hidden"]),
        isReplied: !!pick(it, ["isReplied", "replied", "hasReply"]),
        aiReply: pick(it, ["aiReply"]),
      }));
      return res.json({ success: true, mode: "zernio", comments, raw });
    }

    // Sandbox: seed comments per postId once
    if (cskhComments.length === 0 || cskhComments[0].postId !== pid) {
      cskhComments = commentSeeds
        .filter((_, i) => i % 2 === 0 || Math.floor(Math.random() * 3) > 0)
        .map((text, i) => ({
          id: `c-${pid}-${i}`,
          postId: pid,
          accountId: "acct-demo-shop",
          authorName: ["Thảo Nguyên", "Minh Quân", "Hồng Nhung", "Đức Anh", "Thu Hà", "Bảo Ngọc"][i % 6],
          authorAvatar: `https://i.pravatar.cc/96?img=${10 + i * 7}`,
          text,
          timestamp: new Date().toISOString(),
          isHidden: false,
          isReplied: i % 3 === 0,
          aiReply: "",
        }));
    }
    return res.json({ success: true, mode: "sandbox", comments: cskhComments });
  } catch (error: any) {
    console.error("Error loading CSKH comments:", error);
    res.status(500).json({ success: false, message: error.message || "Không thể tải bình luận" });
  }
});

/* 6. Reply to a comment */
app.post("/api/cskh/comments/:commentId/reply", async (req, res) => {
  try {
    const { mode, apiKey, accountId, postId, message } = req.body;
    const commentId = req.params.commentId;
    const text = normStr(message).trim();
    if (!text) return res.status(400).json({ success: false, message: "Nội dung trả lời trống." });

    if (mode === "live" && apiKey) {
      const raw = await zernioCskhFetch(apiKey, `/inbox/comments/${encodeURIComponent(postId)}/${encodeURIComponent(commentId)}/reply`, {
        method: "POST",
        body: { accountId, message: text },
      });
      return res.json({ success: true, mode: "zernio", raw });
    }

    const cmt = cskhComments.find((c) => c.id === commentId);
    if (cmt) {
      cmt.isReplied = true;
      cmt.aiReply = text;
    }
    return res.json({ success: true, mode: "sandbox" });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || "Không thể trả lời bình luận" });
  }
});

/* 7. AI generate 3 CSKH reply options (context-aware, from conversation history) */
app.post("/api/ai/cskh-reply", async (req, res) => {
  try {
    const {
      recentMessages = [],
      replyTone = "thân thiện & chốt đơn",
      customerName = "khách hàng",
      style, // { name, tone, instructions, emoji, isActive } tùy chọn từ tab Trả lời AI
      maxReplyWords,
    } = req.body;
    const aiConfig = getAIConfig(req.body);

    const pendingQuestion = normStr(req.body.question || "");
    let historyText = (recentMessages as any[])
      .slice(-8)
      .map((m: any) => `${m.direction === "outbound" ? "Fanpage" : customerName} : ${normStr(m.text)}`)
      .join("\n");
    // Khi gửi câu hỏi trực tiếp (panel "Thử sinh") mà không kèm lịch sử CM → đưa câu hỏi vào prompt
    if (!historyText && pendingQuestion) {
      historyText = `${customerName} : ${pendingQuestion}`;
    }

    // Tự tìm dữ liệu trong các bài viết đánh dấu "Dùng làm dữ liệu AI" (+ nguồn web/paste)
    const lastInbound = (recentMessages as any[]).slice().reverse().find((m: any) => m.direction === "inbound");
    const knowledge = getCskhKnowledge(normStr(lastInbound?.text) || pendingQuestion);
    const styleObj: AIReplyStyle | null = style && style.name
      ? { id: normStr(style.id) || "custom", name: normStr(style.name), emoji: style.emoji, tone: normStr(style.tone || replyTone), instructions: normStr(style.instructions || ""), isActive: style.isActive !== false }
      : null;

    const prompt = buildCskhReplyPrompt({
      historyText,
      customerName,
      style: styleObj,
      replyTone,
      maxWords: maxReplyWords,
      knowledge,
    });

    const raw = await callLLM(aiConfig, prompt, { json: true });
    const replies = extractReplyOptions(raw);
    res.json({ success: true, replies: replies.slice(0, 3), knowledgeUsed: !!knowledge });
  } catch (error: any) {
    console.error("Error generating CSKH reply:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/* AI Reply Config: GET (cấu hình + bài viết đánh dấu làm dữ liệu) / POST (lưu) */
app.get("/api/ai/reply-config", (req, res) => {
  const knowledgePosts = postsStore.map((p) => ({
    id: p.id,
    topic: p.topic,
    content: (p.content || "").slice(0, 200),
    tone: p.tone,
    status: p.status,
    useAsKnowledge: !!p.useAsKnowledge,
  }));
  res.json({ success: true, config: replyConfigStore, knowledgePosts });
});

app.post("/api/ai/reply-config", (req, res) => {
  try {
    const body = req.body?.config || req.body || {};
    const merged: AIReplyConfig = {
      styles: Array.isArray(body.styles) ? body.styles : replyConfigStore.styles,
      knowledgeDocs: Array.isArray(body.knowledgeDocs) ? body.knowledgeDocs : replyConfigStore.knowledgeDocs,
      autoReply: !!body.autoReply,
      maxReplyWords: Number(body.maxReplyWords) || replyConfigStore.maxReplyWords || 50,
      zernioApiKey: body.zernioApiKey !== undefined ? body.zernioApiKey : replyConfigStore.zernioApiKey,
      zernioAccountId: body.zernioAccountId !== undefined ? body.zernioAccountId : replyConfigStore.zernioAccountId,
    };
    saveReplyConfig(merged);
    res.json({ success: true, config: merged });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* Import nội dung từ URL web vào kho kiến thức AI trả lời */
app.post("/api/ai/import-url", async (req, res) => {
  try {
    const url = normStr(req.body?.url).trim();
    if (!/^https?:\/\//i.test(url)) {
      return res.status(400).json({ success: false, message: "URL không hợp lệ. Phải bắt đầu bằng http:// hoặc https://" });
    }
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(20000),
      headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" },
    });
    if (!resp.ok) return res.status(502).json({ success: false, message: `Không tải được URL (HTTP ${resp.status})` });
    const contentType = resp.headers.get("content-type") || "";
    const rawText = await resp.text();
    if (contentType.includes("html") || /<html|<!doctype/i.test(rawText)) {
      const { title, text } = extractWebText(rawText);
      if (!text) return res.json({ success: true, title, text: "", message: "Không trích xuất được nội dung văn bản trên trang này." });
      return res.json({ success: true, title, text });
    }
    return res.json({ success: true, title: url, text: rawText.slice(0, 30000) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: `Lỗi khi import URL: ${error.message}` });
  }
});

/* ===== Media hosting: upload file lên catbox.moe (host công khai miễn phí) ====
   Dùng để biến ảnh base64 / video đã render thành URL https công khai mà
   Zernio/Facebook có thể tải xuống. Giới hạn ~200MB, không cần API key. */
async function hostToCatbox(buffer: Buffer, filename: string, mime: string): Promise<string> {
  const form = new FormData();
  form.append("reqtype", "fileupload");
  form.append(
    "fileToUpload",
    new Blob([buffer], { type: mime }),
    filename
  );
  form.append("userhash", "");
  const res = await fetch("https://catbox.moe/user/api.php", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(180000),
  });
  const text = (await res.text()).trim();
  if (!res.ok || !/^https?:\/\/\S+$/i.test(text)) {
    throw new Error(`Catbox upload failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return text.replace(/^http:\/\//, "https://");
}

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
});

// Upload ảnh / video từ trình duyệt -> trả về URL công khai
app.post("/api/upload/media", multerUpload.single("file"), async (req, res) => {
  try {
    const file = req.file as Express.Multer.File | undefined;
    if (!file) {
      return res.status(400).json({ success: false, message: "Thiếu file upload (field name: file)" });
    }
    const mime = file.mimetype || "application/octet-stream";
    if (!mime.startsWith("image/") && !mime.startsWith("video/")) {
      return res.status(400).json({ success: false, message: "Chỉ hỗ trợ file hình ảnh hoặc video" });
    }
    const url = await hostToCatbox(file.buffer, file.originalname || `media_${Date.now()}`, mime);
    res.json({ success: true, url, size: file.size, mime });
  } catch (err: any) {
    console.error("[upload/media]", err.message);
    res.status(502).json({ success: false, message: err.message || "Không thể tải media lên host công khai" });
  }
});

// Start Express + Vite Middleware
async function startServer() {
  // Phục vụ tĩnh FFmpeg.wasm (worker + core ~32MB) trước Vite middleware:
  // dynamic import của trình duyệt (`/ffmpeg/.../?import`) sẽ 404 trên
  // module graph của Vite vì đây là file public thô, nên cho Express xử lý thẳng.
  app.use("/ffmpeg", express.static(path.join(process.cwd(), "public", "ffmpeg")));

  setupAuthRoutes(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
    });
    app.use(vite.middlewares);

    // Manual SPA fallback for non-API routes
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ffmpeg/')) {
        return next();
      }
      res.sendFile(path.join(process.cwd(), "index.html"));
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
