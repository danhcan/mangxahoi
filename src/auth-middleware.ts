import { Request, Response, NextFunction } from "express";
import * as crypto from "crypto";

// ===== Session & Types =====
export interface SessionData {
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  userAccessToken: string;
  selectedPageId?: string;
  pages: Array<{ id: string; name: string; picture?: string; accessToken?: string }>;
  tokenExpiresAt: number;
  loginTime: number;
}

export const sessionStore = new Map<string, SessionData>();

const generateSessionId = (): string => crypto.randomBytes(32).toString("hex");

const getCookie = (req: any, name: string): string | undefined => {
  try {
    const cookieHeader = req.headers?.cookie;
    if (!cookieHeader) return undefined;
    const cookies = cookieHeader.split(";").map((c) => c.trim());
    const match = cookies.find((c) => c.startsWith(`${name}=`));
    if (!match) return undefined;
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return undefined;
  }
};

// ===== Middleware =====
export const verifySession = (req: any, res: Response, next: NextFunction) => {
  const sessionId = getCookie(req, "postai_session");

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

// ===== Auth Routes Handler =====
export const setupAuthRoutes = (app: any) => {
  // Facebook OAuth Login - Redirect to Facebook
  app.get("/api/auth/facebook", (req: Request, res: Response) => {
    const appId = process.env.VITE_FACEBOOK_APP_ID || process.env.FACEBOOK_APP_ID;
    if (!appId) {
      return res.status(500).json({ success: false, message: "Missing Facebook App ID" });
    }

    const host = req.get("host") || "localhost:3001";
    const protocol = req.secure || host.includes("railway.app") ? "https" : req.protocol;
    const redirectUri = `${protocol}://${host}/api/auth/facebook/callback`;
    const scope =
      "public_profile,email,pages_manage_posts,pages_manage_metadata,pages_read_engagement,pages_read_user_content,pages_show_list,pages_messaging";

    const url = new URL("https://www.facebook.com/v19.0/dialog/oauth");
    url.searchParams.set("client_id", appId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", scope);
    url.searchParams.set("response_type", "code");

    res.redirect(url.toString());
  });

  // Facebook OAuth Callback
  app.get("/api/auth/facebook/callback", async (req: Request, res: Response) => {
    try {
      const { code } = req.query;
      if (!code || typeof code !== "string") {
        return res.redirect("/?error=oauth_denied");
      }

      const appId = process.env.VITE_FACEBOOK_APP_ID || process.env.FACEBOOK_APP_ID;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      const host = req.get("host") || "localhost:3001";
      const protocol = req.secure || host.includes("railway.app") ? "https" : req.protocol;
      const redirectUri = `${protocol}://${host}/api/auth/facebook/callback`;

      if (!appSecret) {
        console.error("[facebook-oauth] missing app secret");
        return res.redirect("/?error=missing_app_secret");
      }

      // Exchange code for access token
      const tokenRes = await fetch(
        `https://graph.facebook.com/v19.0/oauth/access_token?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(code)}`
      );
      const tokenData = await tokenRes.json();
      if (tokenData.error) {
        console.error("[facebook-oauth] token error", tokenData.error);
        return res.redirect("/?error=token_failed");
      }

      const accessToken = tokenData.access_token as string;

      // Get user info
      const meRes = await fetch(
        `https://graph.facebook.com/v19.0/me?fields=id,name,email,picture&access_token=${encodeURIComponent(accessToken)}`
      );
      const meData = await meRes.json();
      if (meData.error) {
        console.error("[facebook-oauth] me error", meData.error);
        return res.redirect("/?error=profile_failed");
      }

      // Get user pages
      const pagesRes = await fetch(
        `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,picture,access_token&access_token=${encodeURIComponent(accessToken)}`
      );
      const pagesData = await pagesRes.json();
      const pages = (pagesData.data || []).map((page: any) => ({
        id: page.id,
        name: page.name,
        picture: page.picture?.data?.url,
        accessToken: page.access_token,
      }));

      // Auto-subscribe pages to app webhook so Messenger events are delivered
      for (const page of pages) {
        if (page.accessToken) {
          try {
            await fetch(`https://graph.facebook.com/v19.0/${page.id}/subscribed_apps`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${page.accessToken}`,
              },
            });
          } catch (e) {
            console.error(`[facebook-oauth] subscribe page ${page.id} failed`, e);
          }
        }
      }

      const user = {
        id: meData.id,
        name: meData.name,
        email: meData.email,
        picture: { data: { url: meData.picture?.data?.url || "" } },
      };

      // Create session
      const sessionId = generateSessionId();
      const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;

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

      res.cookie("postai_session", sessionId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production" || req.secure,
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });

      res.redirect("/");
    } catch (error: any) {
      console.error("[facebook-oauth] callback error", error.message);
      res.redirect("/?error=server_error");
    }
  });

  // Keep old JSON login route for compatibility
  app.post("/api/auth/facebook-login", async (req: Request, res: Response) => {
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
        });
      } catch (verifyError: any) {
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
  app.get("/api/auth/session", (req: Request, res: Response) => {
    try {
      const sessionId = getCookie(req, "postai_session");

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
      });
    } catch (error: any) {
      console.error("[session]", error.message);
      res.status(500).json({ success: false, message: "Failed to get session" });
    }
  });

  // Select Page
  app.post("/api/auth/select-page", verifySession, (req: any, res: Response) => {
    try {
      const { pageId } = req.body;
      const sessionId = getCookie(req, "postai_session");

      if (!sessionId) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
      }

      req.session.selectedPageId = pageId;
      sessionStore.set(sessionId, req.session);

      res.json({ success: true, selectedPageId: pageId });
    } catch (error: any) {
      console.error("[select-page]", error.message);
      res.status(500).json({ success: false, message: "Failed to select page" });
    }
  });

  // Logout
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    try {
      const sessionId = getCookie(req, "postai_session");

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
};
