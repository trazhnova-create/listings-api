import { useEffect, useState } from 'react';
import {
  fetchListingById,
  addCommentRequest,
  likeCommentRequest,
  replyCommentRequest,
  deleteCommentRequest,
  getErrorMessage,
} from '../api';
import { useAuth } from '../AuthContext';
import { useChat } from '../ChatContext';

function ListingDetailsModal({ listing, onClose, onOpenBarter }) {
  const { user, openAuth } = useAuth();
  const { startChat } = useChat();
  const [details, setDetails] = useState(listing);
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchListingById(listing.id)
      .then((full) => {
        if (alive) setDetails(full);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [listing.id]);

  const isSeller = Boolean(user && details.sellerId && String(details.sellerId) === String(user.id));

  async function handleAddComment(e) {
    e.preventDefault();
    if (!user) return openAuth();
    const clean = commentText.trim();
    if (!clean || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      const created = await addCommentRequest(details.id, clean);
      setDetails((prev) => ({
        ...prev,
        comments: [...(prev.comments || []), created],
      }));
      setCommentText('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendReply(e, commentId) {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      const updated = await replyCommentRequest(details.id, commentId, clean);
      setDetails((prev) => ({
        ...prev,
        comments: prev.comments.map((c) => (c.id === commentId ? updated : c)),
      }));
      window.dispatchEvent(new Event('comments:changed'));
      setReplyingTo(null);
      setReplyText('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLike(commentId) {
    if (!user) return openAuth();
    try {
      const updated = await likeCommentRequest(details.id, commentId);
      setDetails((prev) => ({
        ...prev,
        comments: prev.comments.map((c) => (c.id === commentId ? updated : c)),
      }));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      await deleteCommentRequest(details.id, commentId);
      setDetails((prev) => ({
        ...prev,
        comments: prev.comments.filter((c) => c.id !== commentId),
      }));
      window.dispatchEvent(new Event('comments:changed'));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const isExchange = details.dealType === 'exchange' || details.dealType === 'both';
  const wantsList = details.wantedItems?.length ? details.wantedItems : details.wantedCategories;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="details-modal" onClick={(e) => e.stopPropagation()}>
        <div className="chat__head">
          <div>
            <h2 className="chat__title">{details.title}</h2>
            <p className="chat__online">
              {details.category} · 👁 {details.viewsCount} просм.
            </p>
          </div>
          <button className="chat__close" onClick={onClose} aria-label="Закрыть">×</button>
        </div>

        <div className="details-modal__body">
          <div className="details-modal__top">
            <div className="details-modal__photo">
              {details.image ? (
                <img src={details.image} alt={details.title} />
              ) : (
                <span className="listing-card__photo-placeholder">
                  {details.title.charAt(0).toUpperCase()}
                </span>
              )}
            </div>

            <div className="details-modal__info">
              <div className="details-modal__price">
                {details.dealType === 'exchange'
                  ? (details.price > 0 ? `Обмен (≈ ${details.price.toLocaleString('ru-RU')} Br)` : 'Только обмен')
                  : `${details.price.toLocaleString('ru-RU')} Br`}
              </div>

              {isExchange && wantsList?.length > 0 && (
                <div className="listing-card__barter-info">
                  ⇄ Обмен на: {wantsList.join(', ')}
                </div>
              )}

              <div className="details-modal__section">
                <strong>Описание продавца</strong>
                <p className="details-modal__desc">
                  {details.description || 'Продавец не добавил подробное описание.'}
                </p>
              </div>

              {details.contactInfo && (
                <div className="details-modal__contacts">
                  <strong>📞 Контакты для связи:</strong>
                  <span>{details.contactInfo}</span>
                </div>
              )}

              <div className="details-modal__actions">
                {isExchange && onOpenBarter && (
                  <button
                    type="button"
                    className="btn-barter"
                    onClick={() => {
                      onClose();
                      onOpenBarter(details);
                    }}
                  >
                    ⇄ Найти цепочку обмена
                  </button>
                )}

                {user && !isSeller && details.sellerId && (
                  <button
                    type="button"
                    className="btn-chat"
                    onClick={() => {
                      onClose();
                      startChat(details);
                    }}
                  >
                    Написать продавцу в чат
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="details-comments">
            <h3>Вопросы и комментарии ({details.comments?.length || 0})</h3>

            {error && <p className="modal__error">{error}</p>}

            {(!details.comments || details.comments.length === 0) ? (
              <p className="details-comments__empty">
                {isSeller ? 'Покупатели пока не задавали вопросов по этому товару.' : 'Пока нет вопросов. Спросите продавца первым!'}
              </p>
            ) : (
              <ul className="details-comments__list">
                {details.comments.map((c) => {
                  const canDel = user && (user.role === 'admin' || String(c.userId) === String(user.id));
                  return (
                    <li key={c.id} className="comment-item">
                      <div className="comment-item__head">
                        <strong>{c.author}</strong>
                        <div className="comment-item__btns">
                          {isSeller && !c.reply && (
                            <button
                              type="button"
                              className="comment-reply-btn"
                              onClick={() => {
                                setReplyingTo(replyingTo === c.id ? null : c.id);
                                setReplyText('');
                              }}
                            >
                              {replyingTo === c.id ? 'Отмена' : 'Ответить'}
                            </button>
                          )}
                          <button type="button" className="comment-like" onClick={() => handleLike(c.id)}>
                            👍 {c.likes || 0}
                          </button>
                          {canDel && (
                            <button type="button" className="comment-del" onClick={() => handleDeleteComment(c.id)}>
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="comment-item__text">{c.text}</p>

                      {c.reply && (
                        <div className="comment-reply">
                          <span className="comment-reply__badge">Ответ продавца</span>
                          <p className="comment-reply__text">{c.reply.text}</p>
                        </div>
                      )}

                      {isSeller && replyingTo === c.id && (
                        <form className="comment-form" style={{ marginTop: '8px' }} onSubmit={(e) => handleSendReply(e, c.id)}>
                          <input
                            type="text"
                            placeholder="Ваш ответ покупателю..."
                            maxLength={500}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            autoFocus
                          />
                          <button type="submit" disabled={submitting || !replyText.trim()}>
                            Ответить
                          </button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {!user ? (
              <p className="details-comments__empty">
                <button type="button" className="modal__switch" onClick={openAuth}>Войдите</button>, чтобы задать вопрос.
              </p>
            ) : isSeller ? (
              <p className="details-comments__empty">
                Вы владелец этого объявления — нажмите «Ответить» под любым вопросом покупателя.
              </p>
            ) : (
              <form className="comment-form" onSubmit={handleAddComment}>
                <input
                  type="text"
                  placeholder="Задать вопрос продавцу..."
                  maxLength={500}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                />
                <button type="submit" disabled={submitting || !commentText.trim()}>
                  Отправить
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ListingDetailsModal;