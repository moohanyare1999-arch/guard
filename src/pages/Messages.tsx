import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { ChatMessage, Thread } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import { useRealtime } from '../lib/realtime';
import { Badge, Card, Empty, Loading, PhotoPicker, PhotoViewer, useToast } from '../components/ui';
import { relativeTime, timeOf } from '../lib/format';
import { IconBack, IconChat, IconPhoto, IconSend, IconShield, IconUsers } from '../components/icons';

export default function Messages() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);

  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeKey, setActiveKey] = useState<string>('department');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [announcement, setAnnouncement] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeThread = useMemo(
    () => threads.find((thread) => thread.threadKey === activeKey) ?? null,
    [threads, activeKey],
  );

  const loadThreads = useCallback(async () => {
    try {
      const data = await api.threads();
      setThreads(data.threads);
      if (data.threads.length > 0 && !data.threads.some((thread) => thread.threadKey === activeKey)) {
        setActiveKey(data.threads[0].threadKey);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load conversations.');
    } finally {
      setLoadingThreads(false);
    }
  }, [activeKey, toast]);

  const loadMessages = useCallback(
    async (key: string) => {
      try {
        const data = await api.messages(key);
        setMessages(data.messages);
        await api.markRead(key);
        setThreads((prev) => prev.map((thread) => (thread.threadKey === key ? { ...thread, unread: 0 } : thread)));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not load that conversation.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    setLoadingMessages(true);
    void loadMessages(activeKey);
  }, [activeKey, loadMessages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useRealtime((event) => {
    if (event.type === 'message' || event.type === 'announcement') {
      if (event.threadId === activeKey && event.message) {
        setMessages((prev) => {
          const next = event.message as ChatMessage;
          if (prev.some((message) => message.id === next.id)) return prev;
          return [...prev, next];
        });
        void api.markRead(activeKey);
      }
      void loadThreads();
    }
  });

  const send = async () => {
    const text = body.trim();
    if (!text && !photo) {
      toast.error('Write a message or attach a photo.');
      return;
    }
    setSending(true);
    try {
      const result = await api.sendMessage({
        thread: activeKey,
        body: text || 'Photo attached',
        photo,
        kind: admin && announcement ? 'announcement' : 'message',
      });
      setMessages((prev) => (prev.some((m) => m.id === result.message.id) ? prev : [...prev, result.message]));
      setBody('');
      setPhoto(null);
      setAnnouncement(false);
      void loadThreads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  const selectThread = (key: string) => {
    setActiveKey(key);
    setMobileOpen(true);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Secure communications</div>
          <h1 className="display">Messages</h1>
          <p>
            Department group chat for every guard and the security manager, plus private threads with command.
          </p>
        </div>
        <Badge tone="gold" pip>
          Live
        </Badge>
      </div>

      <div className={`chat-shell ${mobileOpen ? 'mobile-open' : ''}`}>
        <aside className="chat-list">
          <div className="chat-list-head">
            <span className="eyebrow">Conversations</span>
            <Badge tone="grey">{threads.length}</Badge>
          </div>
          {loadingThreads ? (
            <Loading label="Loading threads…" />
          ) : (
            <div className="thread-items">
              {threads.map((thread) => (
                <button
                  key={thread.threadKey}
                  className={`thread-item ${thread.threadKey === activeKey ? 'active' : ''}`}
                  onClick={() => selectThread(thread.threadKey)}
                >
                  <span className="thread-icon">
                    {thread.type === 'department' ? <IconUsers size={17} /> : <IconShield size={17} />}
                  </span>
                  <span className="thread-body">
                    <span className="thread-title">
                      {thread.title}
                      {thread.unread > 0 ? <span className="unread">{thread.unread}</span> : null}
                    </span>
                    <span className="thread-sub">
                      {thread.lastMessage
                        ? `${thread.lastMessage.senderName.split(' ')[0]}: ${thread.lastMessage.body.slice(0, 34)}`
                        : thread.subtitle}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="chat-main">
          <div className="chat-head">
            <button className="icon-btn only-mobile" onClick={() => setMobileOpen(false)} aria-label="Back to conversations">
              <IconBack size={17} />
            </button>
            <div>
              <h2>{activeThread?.title ?? 'Department chat'}</h2>
              <p>{activeThread?.subtitle ?? 'All guards and the security manager'}</p>
            </div>
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {loadingMessages ? (
              <Loading label="Loading conversation…" />
            ) : messages.length === 0 ? (
              <Empty text="No messages yet. Send the first message." icon={<IconChat size={26} />} />
            ) : (
              messages.map((message, index) => {
                const showDay =
                  index === 0 || message.createdAt.slice(0, 10) !== messages[index - 1].createdAt.slice(0, 10);
                return (
                  <div key={message.id}>
                    {showDay ? <div className="chat-day">{message.createdAt.slice(0, 10)}</div> : null}
                    <div className={`bubble-row ${message.mine ? 'mine' : ''}`}>
                      {!message.mine ? (
                        <div className="avatar sm">{message.senderName.slice(0, 2).toUpperCase()}</div>
                      ) : null}
                      <div className="bubble-wrap">
                        {!message.mine ? (
                          <span className="bubble-name">
                            {message.senderName}
                            <em>{message.senderRole}</em>
                          </span>
                        ) : null}
                        <div className={`bubble ${message.kind === 'announcement' ? 'announce' : ''}`}>
                          {message.kind === 'announcement' ? <span className="announce-tag">Announcement</span> : null}
                          <span className="wrap-anywhere">{message.body}</span>
                          {message.photo ? (
                            <button
                              className="bubble-photo"
                              onClick={() => setViewer(`/api/files/${message.photo!.id}`)}
                              aria-label="Open attached photo"
                            >
                              <img src={`/api/files/${message.photo.id}`} alt="Message attachment" />
                            </button>
                          ) : null}
                        </div>
                        <span className="bubble-time">{timeOf(message.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="chat-compose">
            {photo ? (
              <div className="compose-photo">
                <img src={photo} alt="Attachment ready" />
                <button className="icon-btn" onClick={() => setPhoto(null)} aria-label="Remove attachment">
                  <IconPhoto size={15} />
                </button>
              </div>
            ) : null}
            {admin ? (
              <label className="checkline">
                <input type="checkbox" checked={announcement} onChange={(event) => setAnnouncement(event.target.checked)} />
                <span>Send as announcement</span>
              </label>
            ) : null}
            <div className="compose-row">
              <PhotoPicker value={null} onChange={(value) => setPhoto(value)} label="" />
              <textarea
                className="input"
                rows={1}
                placeholder={announcement ? 'Announcement to the whole department…' : 'Write a message…'}
                value={body}
                maxLength={2000}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <button className="btn primary" onClick={send} disabled={sending} aria-label="Send message">
                {sending ? <span className="spinner" /> : <IconSend size={17} />}
              </button>
            </div>
          </div>
        </section>
      </div>

      <Card>
        <div className="row tight" style={{ justifyContent: 'space-between' }}>
          <span className="small muted">
            Messages are private to their thread. Department chat is visible to all guards and command staff.
          </span>
          <span className="tiny muted">Updated {relativeTime(new Date().toISOString())}</span>
        </div>
      </Card>

      <PhotoViewer src={viewer} onClose={() => setViewer(null)} />
    </div>
  );
}
