import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import { useAuth } from './AuthContext';
import { fetchBarterProposals, fetchListings } from './api';
import ChatModal from './components/ChatModal';
import SideDrawer from './components/SideDrawer';

const ChatContext = createContext(null);
const byUpdated = (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt);

export function ChatProvider({ children }) {
  const { user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState('messages');
  const [active, setActive] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [unansweredComments, setUnansweredComments] = useState(0);
  const [toast, setToast] = useState(null);
  const activeIdRef = useRef(null);

  useEffect(() => {
    activeIdRef.current = active ? active.id : null;
  }, [active]);

  useEffect(() => {
    if (!user) {
      setConversations([]);
      setProposals([]);
      setUnansweredComments(0);
      setDrawerOpen(false);
      setActive(null);
      return;
    }

    fetchBarterProposals().then(setProposals).catch(() => {});

    async function loadUnansweredComments() {
      try {
        const { items } = await fetchListings({ sellerId: user.id, limit: 100, offset: 0 });
        const count = items.reduce(
          (sum, item) => sum + (item.comments || []).filter((c) => !c.reply).length,
          0
        );
        setUnansweredComments(count);
      } catch {
        // ignore
      }
    }

    function loadConversations() {
      socket.emit('conversations:list', (res) => {
        if (res?.ok) setConversations(res.conversations);
      });
    }

    function onUpdated(view) {
      setConversations((prev) => [view, ...prev.filter((c) => c.id !== view.id)].sort(byUpdated));
    }

    function onNotify(n) {
      if (activeIdRef.current === n.conversationId) return;
      setToast({ conversationId: n.conversationId, text: `${n.fromEmail}: ${n.text}` });
    }

    function onBarterUpdated({ proposal, notice }) {
      setProposals((prev) => {
        const exists = prev.some((p) => p.id === proposal.id);
        return exists ? prev.map((p) => (p.id === proposal.id ? proposal : p)) : [proposal, ...prev];
      });
      if (notice) setToast({ tab: 'proposals', text: notice });
      loadConversations();
    }

    function onNewComment({ listingTitle, comment }) {
      setUnansweredComments((c) => c + 1);
      setToast({ text: `Новый вопрос к «${listingTitle}»: ${comment.text.slice(0, 60)}` });
    }

    loadUnansweredComments();
    window.addEventListener('comments:changed', loadUnansweredComments);

    socket.on('connect', loadConversations);
    socket.on('conversation:updated', onUpdated);
    socket.on('notify', onNotify);
    socket.on('barter:updated', onBarterUpdated);
    socket.on('comment:new', onNewComment);
    socket.connect();

    return () => {
      window.removeEventListener('comments:changed', loadUnansweredComments);
      socket.off('connect', loadConversations);
      socket.off('conversation:updated', onUpdated);
      socket.off('notify', onNotify);
      socket.off('barter:updated', onBarterUpdated);
      socket.off('comment:new', onNewComment);
      socket.disconnect();
    };
  }, [user?.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  function openDrawer(tab = 'messages') {
    setDrawerTab(tab);
    setDrawerOpen(true);
  }

  function startChat(listing) {
    socket.emit('conversation:start', listing.id, (res) => {
      if (!res?.ok) return setToast({ text: res?.error || 'Не удалось открыть чат' });
      setActive(res.conversation);
    });
  }

  function openConversation(conv) {
    setActive(conv);
  }

  function onToastClick() {
    if (toast?.tab) {
      openDrawer(toast.tab);
    } else if (toast?.conversationId) {
      const conv = conversations.find((c) => c.id === toast.conversationId);
      if (conv) openConversation(conv);
    }
    setToast(null);
  }

  const unreadChats = conversations.reduce((sum, c) => sum + (c.unread || 0), 0);
  const pendingProposals = user
    ? proposals.filter(
        (p) =>
          p.status === 'pending' &&
          p.steps.some((s) => String(s.userId) === String(user.id) && s.status === 'pending')
      ).length
    : 0;
  const unreadTotal = unreadChats + pendingProposals;

  return (
    <ChatContext.Provider
      value={{
        startChat,
        openInbox: () => openDrawer('messages'),
        openDrawer,
        unreadTotal,
        unansweredComments,
      }}
    >
      {children}

      <SideDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        conversations={conversations}
        onOpenChat={openConversation}
        proposals={proposals}
        setProposals={setProposals}
      />

      {user && active && (
        <ChatModal
          key={active.id}
          conversation={active}
          onBack={() => {
            setActive(null);
            openDrawer('messages');
          }}
          onClose={() => setActive(null)}
        />
      )}

      {toast && (
        <div
          className="toast toast--chat"
          role="alert"
          onClick={toast.conversationId || toast.tab ? onToastClick : undefined}
        >
          <span>{toast.conversationId ? `Новое сообщение от ${toast.text}` : toast.text}</span>
          <button onClick={(e) => { e.stopPropagation(); setToast(null); }} aria-label="Закрыть">
            ×
          </button>
        </div>
      )}
    </ChatContext.Provider>
  );
}

export function useChat() {
  return useContext(ChatContext);
}