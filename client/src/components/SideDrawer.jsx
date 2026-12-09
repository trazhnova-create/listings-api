import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import {
  fetchFavorites,
  toggleFavoriteRequest,
  fetchBarterProposals,
  respondBarterProposal,
  getErrorMessage,
} from '../api';
import ListingDetailsModal from './ListingDetailsModal';

const STATUS_LABEL = {
  pending: '⏳ Ожидает',
  accepted: '✅ Согласен',
  rejected: '❌ Отказался',
};

function SideDrawer({
  open,
  initialTab = 'favorites',
  onClose,
  conversations,
  onOpenChat,
  proposals,
  setProposals,
}) {
  const { user, updateFavorites } = useAuth();
  const [tab, setTab] = useState(initialTab);
  const [favorites, setFavorites] = useState([]);
  const [loadingFavs, setLoadingFavs] = useState(false);
  const [selectedFav, setSelectedFav] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !user) return;
    if (tab === 'favorites') {
      setLoadingFavs(true);
      fetchFavorites()
        .then(setFavorites)
        .catch(() => {})
        .finally(() => setLoadingFavs(false));
    } else if (tab === 'proposals') {
      fetchBarterProposals().then(setProposals).catch(() => {});
    }
  }, [open, tab, user]);

  if (!open && !selectedFav) return null;
  if (!user) return null;

  async function handleRemoveFav(e, listingId) {
    e.stopPropagation();
    try {
      const ids = await toggleFavoriteRequest(listingId);
      updateFavorites(ids);
      setFavorites((prev) => prev.filter((item) => item.id !== listingId));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleRespond(proposalId, decision) {
    setBusyId(proposalId);
    setError('');
    try {
      const updated = await respondBarterProposal(proposalId, decision);
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteProposal(proposalId) {
    setBusyId(proposalId);
    setError('');
    try {
      await deleteBarterProposal(proposalId);
      setProposals((prev) => prev.filter((p) => p.id !== proposalId));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  function openGroupChat(conversationId) {
    const found = conversations.find((c) => c.id === String(conversationId));
    onClose();
    if (found) {
      onOpenChat(found);
    } else {
      onOpenChat({
        id: String(conversationId),
        listingTitle: '⇄ Групповой обмен',
        isGroup: true,
        role: 'group',
        withEmail: 'Все участники цепочки',
      });
    }
  }

  const pendingProposalsCount = proposals.filter(
    (p) =>
      p.status === 'pending' &&
      p.steps.some((s) => String(s.userId) === String(user.id) && s.status === 'pending')
  ).length;

  const unreadChats = conversations.reduce((sum, c) => sum + (c.unread || 0), 0);

  return (
    <>
      {open && (
        <div className="drawer-backdrop" onClick={onClose}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer__head">
              <div>
                <h2 className="drawer__title">Личный кабинет</h2>
                <span className="drawer__email">{user.email}</span>
              </div>
              <button className="chat__close" onClick={onClose} aria-label="Закрыть">×</button>
            </div>

            <nav className="drawer__tabs">
              <button
                className={`drawer__tab${tab === 'favorites' ? ' drawer__tab--active' : ''}`}
                onClick={() => setTab('favorites')}
              >
                ♥ Избранное ({user.favoriteIds?.length || 0})
              </button>
              <button
                className={`drawer__tab${tab === 'proposals' ? ' drawer__tab--active' : ''}`}
                onClick={() => setTab('proposals')}
              >
                ⇄ Заявки {pendingProposalsCount > 0 && <b className="badge">{pendingProposalsCount}</b>}
              </button>
              <button
                className={`drawer__tab${tab === 'messages' ? ' drawer__tab--active' : ''}`}
                onClick={() => setTab('messages')}
              >
                ✉ Сообщения {unreadChats > 0 && <b className="badge">{unreadChats}</b>}
              </button>
            </nav>

            {error && <p className="chat__error">{error}</p>}

            <div className="drawer__body">
              {tab === 'favorites' && (
                <>
                  {loadingFavs && <p className="loading-state">Загрузка...</p>}
                  {!loadingFavs && favorites.length === 0 && (
                    <p className="inbox__empty">Вы пока не добавили объявления в избранное. Нажмите ♥ на карточке товара.</p>
                  )}
                  <ul className="drawer__list">
                    {favorites.map((item) => (
                      <li
                        key={item.id}
                        className="drawer-fav drawer-fav--clickable"
                        onClick={() => {
                          onClose();
                          setSelectedFav(item);
                        }}
                      >
                        <div>
                          <strong>{item.title}</strong>
                          <div className="drawer-fav__meta">
                            {item.price > 0 ? `${item.price.toLocaleString('ru-RU')} Br` : 'Обмен'} · {item.category}
                          </div>
                        </div>
                        <button
                          className="btn-delete"
                          onClick={(e) => handleRemoveFav(e, item.id)}
                          title="Убрать из избранного"
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {tab === 'proposals' && (
                <>
                  {proposals.length === 0 ? (
                    <p className="inbox__empty">
                      Активных заявок на круговой обмен пока нет. Откройте цепочку обмена у любого товара и нажмите «Предложить обмен».
                    </p>
                  ) : (
                    <div className="drawer__list">
                      {proposals.map((prop) => {
                        const myStep = prop.steps.find((s) => String(s.userId) === String(user.id));
                        const needMyVote = prop.status === 'pending' && myStep?.status === 'pending';

                        return (
                          <div key={prop.id} className={`proposal-card proposal-card--${prop.status}`}>
                            <div className="proposal-card__top">
                              <span className="proposal-card__status">
                                {prop.status === 'accepted' && '🎉 Все согласны!'}
                                {prop.status === 'pending' && '⏳ Идёт согласование'}
                                {prop.status === 'rejected' && '❌ Цепочка отклонена'}
                                {(prop.status !== 'pending' || String(prop.initiatorId) === String(user.id)) && (
  <button
    type="button"
    className="comment-del"
    disabled={busyId === prop.id}
    onClick={() => handleDeleteProposal(prop.id)}
    title={prop.status === 'pending' ? 'Отменить заявку' : 'Удалить из истории'}
  >
    ×
  </button>
)}
                              </span>
                            </div>

                            <ul className="proposal-steps">
                              {prop.steps.map((step, idx) => (
                                <li key={idx} className="proposal-step">
                                  <span>
                                    <b>{step.listingTitle}</b> ({step.userEmail})
                                  </span>
                                  <span className="proposal-step__badge">{STATUS_LABEL[step.status]}</span>
                                </li>
                              ))}
                            </ul>

                            {needMyVote && (
                              <div className="proposal-card__actions">
                                <button
                                  className="btn-barter"
                                  disabled={busyId === prop.id}
                                  onClick={() => handleRespond(prop.id, 'accepted')}
                                >
                                  ✓ Согласен на обмен
                                </button>
                                <button
                                  className="btn-delete"
                                  disabled={busyId === prop.id}
                                  onClick={() => handleRespond(prop.id, 'rejected')}
                                >
                                  ✕ Отказаться
                                </button>
                              </div>
                            )}

                            {prop.status === 'accepted' && prop.conversationId && (
                              <button
                                className="btn-chat"
                                style={{ width: '100%', marginTop: '8px' }}
                                onClick={() => openGroupChat(prop.conversationId)}
                              >
                                Открыть общий чат цепочки
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {tab === 'messages' && (
                <>
                  {conversations.length === 0 ? (
                    <p className="inbox__empty">Диалогов пока нет.</p>
                  ) : (
                    <ul className="inbox__list">
                      {conversations.map((c) => (
                        <li key={c.id}>
                          <button
                            className="inbox__item"
                            onClick={() => {
                              onClose();
                              onOpenChat(c);
                            }}
                          >
                            <span className="inbox__title">{c.listingTitle}</span>
                            <span className="inbox__with">
                              {c.isGroup
                                ? `Участники: ${c.withEmail}`
                                : `${c.role === 'seller' ? 'Покупатель' : 'Продавец'}: ${c.withEmail}`}
                            </span>
                            <span className="inbox__last">{c.lastText || 'Сообщений пока нет'}</span>
                            {c.unread > 0 && <span className="inbox__badge">{c.unread}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {selectedFav && (
        <ListingDetailsModal
          listing={selectedFav}
          onClose={() => setSelectedFav(null)}
        />
      )}
    </>
  );
}

export default SideDrawer;