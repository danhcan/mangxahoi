import express, { Router, Request, Response } from "express";
import crypto from "crypto";

// ===== Session Store & Types =====
export interface SessionData {
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  userAccessToken: string;
  selectedPageId?: string;
  pages: Array<{
    id: string;
    name: string;
    picture?: string;
    accessToken?: string;
  }>;
  tokenExpiresAt: number;
  loginTime: number;
}

// In-memory session store
export const sessionStore = new Map<string, SessionData>();

// Generate session ID
const generateSessionId = (): string => crypto.randomBytes(32).toString("hex");

// ===== Auth Routes =====
export const createAuthRouter = (): Router => {
  const router = Router();

  // Facebook OAuth Login
  router.post("/facebook-login", async (req: Request, res: Response) => {
    try {
      const { accessToken, user, pages } = req.body;

      if (!accessToken || !user) {
        return res.status(400).json({
          success: false,
          message: "Missing accessToken or user data",
        });
      }

      // Verify token with Facebook Graph API
      try {
        const verifyRes = await fetch(
          `https://graph.facebook.com/me?access_token=${encodeURIComponent(accessToken)}&fields=id,name,email`
        );
        const verifyData = await verifyRes.json();

        if (verifyData.error) {
          return res.status(401).json({
            success: false,
            message: "Invalid or expired access token",
          });
        }

        // Create session
        const sessionId = generateSessionId();
        const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days

        sessionStore.set(sessionId, {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userAvatar: user.picture?.data?.url,
          userAccessToken: accessToken,
          selectedPageId: pages?.[0]?.id,
          pages: pages || [],
          tokenExpiresAt: expiresAt,
          loginTime: Date.now(),
        });

        // Set session cookie
        res.cookie("postai_session", sessionId, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 30 * 24 * 60 * 60 * 1000,
        });

        res.json({
          success: true,
          sessionId,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            avatar: user.picture?.data?.url,
          },
          pages: pages || [],
          message: "Login successful",
        });
      } catch (verifyError) {
        console.error("[Facebook Token Verification]", verifyError);
        res.status(500).json({
          success: false,
          message: "Failed to verify Facebook token",
        });
      }
    } catch (error: any) {
      console.error("[facebook-login]", error.message);
      res.status(500).json({ success: false, message: "Login failed" });
    }
  });

  // Get Current Session
  router.get("/session", (req: Request, res: Response) => {
    try {
      const sessionId = (req as any).cookies?.postai_session;

      if (!sessionId) {
        return res.json({ success: false, isLoggedIn: false });
      }

      const session = sessionStore.get(sessionId);

      if (!session || session.tokenExpiresAt < Date.now()) {
        sessionStore.delete(sessionId);
        res.clearCookie("postai_session");
        return res.json({ success: false, isLoggedIn: false });
      }

      res.json({
        success: true,
        isLoggedIn: true,
        user: {
          id: session.userId,
          name: session.userName,
          email: session.userEmail,
          avatar: session.userAvatar,
        },
        pages: session.pages,
        selectedPageId: session.selectedPageId,
        sessionId,
      });
    } catch (error: any) {
      console.error("[session]", error.message);
      res.status(500).json({ success: false, message: "Failed to get session" });
    }
  });

  // Select Page
  router.post("/select-page", (req: Request, res: Response) => {
    try {
      const sessionId = (req as any).cookies?.postai_session;
      const { pageId } = req.body;

      if (!sessionId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
      }

      const session = sessionStore.get(sessionId);
      if (!session) {
        return res.status(401).json({ success: false, message: "Session not found" });
      }

      session.selectedPageId = pageId;
      sessionStore.set(sessionId, session);

      res.json({
        success: true,
        selectedPageId: pageId,
        message: "Page selected",
      });
    } catch (error: any) {
      console.error("[select-page]", error.message);
      res.status(500).json({ success: false, message: "Failed to select page" });
    }
  });

  // Logout
  router.post("/logout", (req: Request, res: Response) => {
    try {
      const sessionId = (req as any).cookies?.postai_session;

      if (sessionId) {
        sessionStore.delete(sessionId);
      }

      res.clearCookie("postai_session");
      res.json({ success: true, message: "Logged out successfully" });
    } catch (error: any) {
      console.error("[logout]", error.message);
      res.status(500).json({ success: false, message: "Logout failed" });
    }
  });

  return router;
};

// ===== Middleware: Verify Session =====
export const verifySession = (req: any, res: Response, next: any) => {
  const sessionId = req.cookies?.postai_session;

  if (!sessionId) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  const session = sessionStore.get(sessionId);

  if (!session || session.tokenExpiresAt < Date.now()) {
    sessionStore.delete(sessionId);
    return res.status(401).json({ success: false, message: "Session expired" });
  }

  req.session = session;
  next();
};

// ===== Meta Graph API Helper =====
export const postToFacebook = async (
  pageAccessToken: string,
  pageId: string,
  message: string,
  imageUrl?: string,
  videoUrl?: string,
  scheduledTime?: string
): Promise<{
  success: boolean;
  postId?: string;
  permalinkUrl?: string;
  error?: string;
}> => {
  try {
    const body: any = { message };

    if (imageUrl) body.url = imageUrl;
    if (videoUrl) body.source = videoUrl;
    if (scheduledTime) body.scheduled_publish_time = new Date(scheduledTime).getTime() / 1000;

    const params = new URLSearchParams();
    params.append("access_token", pageAccessToken);

    const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/feed?${params}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    });

    const data = await res.json();

    if (data.error) {
      return {
        success: false,
        error: data.error.message || "Failed to post to Facebook",
      };
    }

    return {
      success: true,
      postId: data.id,
      permalinkUrl: `https://facebook.com/${data.id}`,
    };
  } catch (error: any) {
    return {
      success: false,
      error: error.message || "Failed to post to Facebook",
    };
  }
};

// Upload photo to Facebook and return media_fbid for unpublished content
export const uploadFacebookPhoto = async (
  pageAccessToken: string,
  dataUrl: string,
  published = false
): Promise<string> => {
  const mimeMatch = dataUrl.match(/^data:([^;,]+)?/);
  const mime = mimeMatch?.[1] || "image/png";
  const base64 = dataUrl.replace(/^data:[^,]+,/, "");
  const buf = Buffer.from(base64, "base64");

  const form = new FormData();
  form.append("source", new Blob([buf], { type: mime }), "upload.png");
  form.append("access_token", pageAccessToken);
  form.append("published", String(published));

  const res = await fetch("https://graph.facebook.com/v19.0/me/photos", {
    method: "POST",
    body: form as any,
  });

  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "Upload photo failed");
  return data.id;
};

// Upload video to Facebook and return media_fbid for unpublished content
export const uploadFacebookVideo = async (
  pageAccessToken: string,
  dataUrl: string,
  published = false
): Promise<string> => {
  const mimeMatch = dataUrl.match(/^data:([^;,]+)?/);
  const mime = mimeMatch?.[1] || "video/mp4";
  const base64 = dataUrl.replace(/^data:[^,]+,/, "");
  const buf = Buffer.from(base64, "base64");

  const form = new FormData();
  form.append("source", new Blob([buf], { type: mime }), "upload.mp4");
  form.append("access_token", pageAccessToken);
  form.append("published", String(published));

  const res = await fetch("https://graph.facebook.com/v19.0/me/videos", {
    method: "POST",
    body: form as any,
  });

  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "Upload video failed");
  return data.id;
};
