import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { ContentStudio } from './components/ContentStudio';
import { SchedulerCalendar } from './components/SchedulerCalendar';
import { AutoCommentStudio } from './components/AutoCommentStudio';
import { CskhInbox } from './components/CskhInbox';
import { AiReplyConfig } from './components/AiReplyConfig';
import { FacebookSetup } from './components/FacebookSetup';
import { LoginPage } from './components/LoginPage';
import { initialFacebookConfig, initialPosts } from './data/samplePosts';
import { FacebookPost, FacebookConfig, FacebookUser, FacebookPage } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('studio');
  const [currentUser, setCurrentUser] = useState<FacebookUser | null>(null);
  const [currentPages, setCurrentPages] = useState<FacebookPage[]>([]);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [loginError, setLoginError] = useState<string>('');

  const [config, setConfig] = useState<FacebookConfig>(() => {
    const saved = localStorage.getItem('fb_ai_config');
    return saved ? JSON.parse(saved) : initialFacebookConfig;
  });

  const [posts, setPosts] = useState<FacebookPost[]>(() => {
    const saved = localStorage.getItem('fb_ai_posts');
    return saved ? JSON.parse(saved) : initialPosts;
  });

  // Check existing session on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        const data = await res.json();
        if (!cancelled && data.success && data.isLoggedIn) {
          setCurrentUser({
            id: data.user.id,
            name: data.user.name,
            email: data.user.email,
            picture: { data: { url: data.user.avatar || '' } },
          });
          setCurrentPages(data.pages || []);
          if (data.selectedPageId) {
            setConfig((prev) => ({ ...prev, selectedPageId: data.selectedPageId }));
          }
        }
      } catch {
        // ignore session check errors
      } finally {
        if (!cancelled) setIsLoadingSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoginSuccess = (user: FacebookUser, accessToken: string, pages: FacebookPage[]) => {
    setCurrentUser(user);
    setCurrentPages(pages);
    setLoginError('');
    if (pages.length > 0 && !config.selectedPageId) {
      setConfig((prev) => ({ ...prev, selectedPageId: pages[0].id, isLiveMode: true, isTokenValid: true }));
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'omit' });
    } catch {
      // ignore logout errors
    }
    setCurrentUser(null);
    setCurrentPages([]);
    setConfig((prev) => ({ ...prev, selectedPageId: undefined, isLiveMode: false, isTokenValid: false }));
  };

  // Sync state with localStorage
  useEffect(() => {
    localStorage.setItem('fb_ai_config', JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    localStorage.setItem('fb_ai_posts', JSON.stringify(posts));
  }, [posts]);

  // Fetch posts periodically from server in case background cron published posts
  useEffect(() => {
    const fetchServerPosts = async () => {
      try {
        const res = await fetch('/api/posts');
        const data = await res.json();
        if (data.success && Array.isArray(data.posts)) {
          setPosts(data.posts);
        }
      } catch (err) {
        console.error('Failed to fetch posts from server:', err);
      }
    };

    fetchServerPosts();
    const interval = setInterval(fetchServerPosts, 10000);
    return () => clearInterval(interval);
  }, []);

  // Post Now Handler
  const handlePostNow = async (postData: Partial<FacebookPost>) => {
    const newPostId = `post-${Date.now()}`;
    const newPost: FacebookPost = {
      id: newPostId,
      topic: postData.topic || 'Bài viết mới',
      content: postData.content || '',
      tone: postData.tone || 'vui_ve',
      imageUrl: postData.imageUrl || '',
      imagePrompt: postData.imagePrompt || '',
      videoUrl: postData.videoUrl || '',
      status: 'published',
      publishedTime: new Date().toISOString(),
      useAsKnowledge: !!postData.useAsKnowledge,
      createdAt: new Date().toISOString(),
      metrics: {
        likes: Math.floor(Math.random() * 20) + 5,
        comments: Math.floor(Math.random() * 5),
        shares: Math.floor(Math.random() * 2),
        reach: Math.floor(Math.random() * 500) + 150,
        clicks: Math.floor(Math.random() * 40) + 5,
      },
    };

    // Save to server
    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPost),
    });

    // Call Facebook Graph API
    const fbRes = await fetch('/api/facebook/post-feed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: newPostId,
        isLiveMode: config.isLiveMode,
        message: postData.content,
        imageUrl: postData.imageUrl,
        videoUrl: postData.videoUrl,
      }),
    });

    const fbData = await fbRes.json();
    if (fbData.success) {
      newPost.fbPostId = fbData.fbPostId;
      newPost.fbPermalinkUrl = fbData.permalinkUrl;
    }

    setPosts((prev) => [newPost, ...prev]);
  };

  // Schedule Post Handler
  const handleSchedulePost = async (postData: Partial<FacebookPost>, scheduledTime: string) => {
    const newPostId = `post-${Date.now()}`;
    const newPost: FacebookPost = {
      id: newPostId,
      topic: postData.topic || 'Bài viết lên lịch',
      content: postData.content || '',
      tone: postData.tone || 'vui_ve',
      imageUrl: postData.imageUrl || '',
      imagePrompt: postData.imagePrompt || '',
      videoUrl: postData.videoUrl || '',
      status: 'scheduled',
      scheduledTime,
      useAsKnowledge: !!postData.useAsKnowledge,
      createdAt: new Date().toISOString(),
      metrics: { likes: 0, comments: 0, shares: 0, reach: 0, clicks: 0 },
    };

    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPost),
    });

    if (config.isLiveMode) {
      try {
        const fbRes = await fetch('/api/facebook/post-feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            postId: newPostId,
            isLiveMode: true,
            message: postData.content,
            imageUrl: postData.imageUrl,
            videoUrl: postData.videoUrl,
            scheduledTime,
          }),
        });
        const fbData = await fbRes.json();
        if (fbData.success && fbData.fbPostId) {
          newPost.fbPostId = fbData.fbPostId;
          newPost.fbPermalinkUrl = fbData.permalinkUrl;
          await fetch(`/api/posts/${newPostId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fbPostId: fbData.fbPostId, fbPermalinkUrl: fbData.permalinkUrl }),
          });
        }
      } catch (err) {
        console.error('Failed to schedule via Facebook Graph API:', err);
      }
    }

    setPosts((prev) => [newPost, ...prev]);
  };

  // Save Draft Handler
  const handleSaveDraft = async (postData: Partial<FacebookPost>) => {
    const draftPost: FacebookPost = {
      id: `post-${Date.now()}`,
      topic: postData.topic || 'Bản nháp mới',
      content: postData.content || '',
      tone: postData.tone || 'vui_ve',
      imageUrl: postData.imageUrl || '',
      imagePrompt: postData.imagePrompt || '',
      videoUrl: postData.videoUrl || '',
      status: 'draft',
      useAsKnowledge: !!postData.useAsKnowledge,
      createdAt: new Date().toISOString(),
      metrics: { likes: 0, comments: 0, shares: 0, reach: 0, clicks: 0 },
    };

    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftPost),
    });

    setPosts((prev) => [draftPost, ...prev]);
  };

  // Reply to Comment Handler
  const handleReplyComment = (postId: string, commentId: string, replyText: string) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id === postId && post.comments) {
          const updatedComments = post.comments.map((c) => {
            if (c.id === commentId) {
              return { ...c, aiReply: replyText, isReplied: true };
            }
            return c;
          });
          return { ...post, comments: updatedComments };
        }
        return post;
      })
    );
  };

  // Delete Post Handler
  const handleDeletePost = async (id: string) => {
    await fetch(`/api/posts/${id}`, { method: 'DELETE' });
    setPosts((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-blue-600 selection:text-white flex flex-col">
      {isLoadingSession ? (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">Đang kiểm tra phiên đăng nhập...</div>
      ) : !currentUser ? (
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          currentUser={currentUser}
          currentPages={currentPages}
          onLogout={handleLogout}
          isLoading={false}
          error={loginError}
        />
      ) : (
        <>
          <Header
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            config={config}
            onToggleMode={() => setConfig((prev) => ({ ...prev, isLiveMode: !prev.isLiveMode }))}
            currentPages={currentPages}
            selectedPageId={config.selectedPageId}
            onSelectPage={(pageId) => setConfig((prev) => ({ ...prev, selectedPageId: pageId }))}
            onLogout={handleLogout}
          />

          <main className="flex-1 lg:pl-64 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {/* Tab 1: AI Content Studio */}
            {activeTab === 'studio' && (
              <ContentStudio
                config={config}
                onPostNow={handlePostNow}
                onSchedulePost={handleSchedulePost}
                onSaveDraft={handleSaveDraft}
              />
            )}

            {/* Tab 2: Scheduler & Post Manager */}
            {activeTab === 'schedule' && (
              <SchedulerCalendar
                posts={posts}
                onPublishNow={async (id) => {
                  const target = posts.find((p) => p.id === id);
                  if (target) await handlePostNow(target);
                }}
                onDeletePost={handleDeletePost}
                onSelectPostToEdit={(post) => {
                  setActiveTab('studio');
                }}
                onNewPostClick={() => setActiveTab('studio')}
              />
            )}

            {/* Tab 4: Auto Comment Studio */}
            {activeTab === 'comments' && (
              <AutoCommentStudio
                posts={posts}
                onReplyComment={handleReplyComment}
                aiModel={config.aiModel || '@cf/meta/llama-3.1-8b-instruct-fp8'}
              />
            )}

            {/* Tab 4b: CSKH (Customer Care) Inbox via Facebook Messenger */}
            {activeTab === 'cskh' && (
              <CskhInbox config={config} aiModel={config.aiModel || '@cf/meta/llama-3.1-8b-instruct-fp8'} />
            )}

            {/* Tab 4c: AI Trả lời Tự Động — phong cách + kho dữ liệu */}
            {activeTab === 'ai-reply' && (
              <AiReplyConfig config={config} aiModel={config.aiModel || '@cf/meta/llama-3.1-8b-instruct-fp8'} />
            )}

            {/* Tab 5: Facebook Meta API Configuration */}
            {activeTab === 'setup' && (
              <FacebookSetup
                config={config}
                onSaveConfig={(updated) => setConfig((prev) => ({ ...prev, ...updated }))}
              />
            )}
          </main>

          {/* Footer */}
          <footer className="border-t border-slate-900 bg-slate-950 py-4 text-center text-xs text-slate-500">
            <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
              <span>FB AI AutoPoster © 2026 • Powering Automated Social Media Growth with Gemini AI</span>
              <span className="text-slate-600 font-mono">POST.AI · Facebook API</span>
            </div>
          </footer>
        </>
      )}
    </div>
  );
}
