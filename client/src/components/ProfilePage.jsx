import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import {
  fetchListings,
  updateListing,
  deleteListing,
  createTelegramLinkRequest,
  unlinkTelegramRequest,
  fetchAdminUsers,
  deleteAdminUser,
  getErrorMessage,
} from '../api';
import { CATEGORIES } from './ListingList';
import ListingForm from './ListingForm';
import ListingDetailsModal from './ListingDetailsModal';

const STATUS_FLOW = {
  available: { next: 'reserved', label: '🟢 Активно' },
  reserved: { next: 'sold', label: '🟡 Бронь' },
  sold: { next: 'available', label: '🔴 Продано' },
};

function ProfilePage({ onBack }) {
  const { user } = useAuth();
  const [myListings, setMyListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState(null);
  const [selectedListing, setSelectedListing] = useState(null);
  const [notice, setNotice] = useState('');
  const [tgLink, setTgLink] = useState(null);
  const [tgLinked, setTgLinked] = useState(Boolean(user?.telegramLinked));
  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    fetchListings({ sellerId: user.id, limit: 100, offset: 0 })
      .then(({ items }) => setMyListings(items))
      .catch((err) => setNotice(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [user?.id]);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    setLoadingUsers(true);
    fetchAdminUsers()
      .then(setUsersList)
      .catch((err) => setNotice(getErrorMessage(err)))
      .finally(() => setLoadingUsers(false));
  }, [user?.role]);

  async function handleDeleteUser(targetId) {
    try {
      await deleteAdminUser(targetId);
      setUsersList((prev) => prev.filter((u) => u.id !== targetId));
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }

  async function handleConnectTg() {
    try {
      const data = await createTelegramLinkRequest();
      setTgLink(data);
      window.open(data.url, '_blank', 'noopener');
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }

  async function handleUnlinkTg() {
    try {
      await unlinkTelegramRequest();
      setTgLinked(false);
      setTgLink(null);
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }

  async function handleSaveEdit(data) {
    if (!data.id) return;
    try {
      const saved = await updateListing(data.id, data);
      setMyListings((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
      setEditingItem(null);
      window.dispatchEvent(new Event('listings:changed'));
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }

  function handleCycleStatus(item) {
    const current = item.status || 'available';
    const nextStatus = STATUS_FLOW[current]?.next || 'available';
    handleSaveEdit({ ...item, status: nextStatus });
  }

  async function handleDelete(id) {
    try {
      await deleteListing(id);
      setMyListings((prev) => prev.filter((it) => it.id !== id));
      if (editingItem?.id === id) setEditingItem(null);
      window.dispatchEvent(new Event('listings:changed'));
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }

  if (!user) return null;

  return (
    <div className="profile-page">
      <button type="button" className="btn-cancel" onClick={onBack} style={{ marginBottom: '20px' }}>
        ← Назад ко всем объявлениям
      </button>

      <div className="profile-card">
        <div className="profile-card__avatar">
          {user.email.charAt(0).toUpperCase()}
        </div>
        <div className="profile-card__info">
          <div className="profile-card__row">
            <h2 className="profile-card__email">{user.email}</h2>
            <span className="profile-badge-verified">✓ Почта подтверждена</span>
            {user.role === 'admin' && <span className="role-badge">Администратор</span>}
          </div>
          <p className="profile-card__meta">
            Дата регистрации: {user.createdAt ? new Date(user.createdAt).toLocaleDateString('ru-RU') : 'Недавно'} ·
            Моих объявлений: <b>{myListings.length}</b> ·
            В избранном: <b>{user.favoriteIds?.length || 0}</b>
          </p>

          <div style={{ marginTop: '12px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            {tgLinked ? (
              <>
                <span className="profile-badge-verified">✈️ Telegram привязан</span>
                <button type="button" className="btn-delete" onClick={handleUnlinkTg}>
                  Отвязать
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-barter"
                style={{ width: 'auto' }}
                onClick={handleConnectTg}
              >
                ✈️ Привязать Telegram-бота
              </button>
            )}
            {tgLink && !tgLinked && (
              <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                Если бот не открылся автоматически, отправьте ему команду: <b>/start {tgLink.code}</b>
              </span>
            )}
          </div>
        </div>
      </div>

      {user.role === 'admin' && (
        <div style={{ marginTop: '24px', marginBottom: '28px' }}>
          <h2 className="app__title" style={{ fontSize: '24px' }}>
            Пользователи системы ({usersList.length})
          </h2>
          <p className="app__subtitle">Панель администратора: просмотр и удаление учётных записей</p>

          {loadingUsers ? (
            <p className="loading-state"><span className="spinner" /> Загрузка пользователей...</p>
          ) : (
            <ul className="drawer__list" style={{ marginTop: '12px' }}>
              {usersList.map((u) => (
                <li key={u.id} className="drawer-fav">
                  <div>
                    <strong>{u.email}</strong>{' '}
                    {u.role === 'admin' && <span className="role-badge">админ</span>}
                    <div className="drawer-fav__meta">
                      Регистрация: {u.createdAt ? new Date(u.createdAt).toLocaleDateString('ru-RU') : '—'}
                    </div>
                  </div>

                  {String(u.id) !== String(user.id) && (
                    <button
                      type="button"
                      className="btn-delete"
                      onClick={() => handleDeleteUser(u.id)}
                    >
                      Удалить
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <h2 className="app__title" style={{ fontSize: '28px', marginTop: '28px' }}>
        Мои размещённые объявления
      </h2>
      <p className="app__subtitle">Здесь отображаются только ваши товары (нажмите на статус, чтобы изменить его)</p>

      {editingItem && (
        <ListingForm
          onSave={handleSaveEdit}
          editingItem={editingItem}
          onCancelEdit={() => setEditingItem(null)}
          categories={CATEGORIES}
        />
      )}

      {notice && <p className="modal__error">{notice}</p>}

      {loading ? (
        <p className="loading-state"><span className="spinner" /> Загрузка ваших объявлений...</p>
      ) : myListings.length === 0 ? (
        <p className="empty-state">У вас пока нет размещённых объявлений.</p>
      ) : (
        <ul className="listing-list">
          {myListings.map((item) => (
            <li
              key={item.id}
              className="listing-card listing-card--clickable"
              style={item.status === 'sold' ? { opacity: 0.7 } : undefined}
              onClick={() => setSelectedListing(item)}
            >
              <div className="listing-card__photo">
                {item.image ? (
                  <img src={item.image} alt={item.title} />
                ) : (
                  <span className="listing-card__photo-placeholder">
                    {item.title.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="listing-card__body">
                <span className="listing-card__title">{item.title}</span>
                <div className="listing-card__meta">
                  <span className="listing-card__price">
                    {item.dealType === 'exchange'
                      ? (item.price > 0 ? `Обмен (≈ ${item.price.toLocaleString('ru-RU')} Br)` : 'Обмен')
                      : `${item.price.toLocaleString('ru-RU')} Br`}
                  </span>
                  <span className="listing-card__category">{item.category}</span>
                </div>
                {item.description && (
                  <p className="listing-card__snippet">{item.description}</p>
                )}
              </div>

              <div className="listing-card__actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => handleCycleStatus(item)}
                  title="Нажмите, чтобы переключить статус"
                >
                  {STATUS_FLOW[item.status || 'available']?.label}
                </button>
                <button
                  type="button"
                  className="btn-edit"
                  onClick={() => {
                    setEditingItem(item);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  Изменить
                </button>
                <button
                  type="button"
                  className="btn-delete"
                  onClick={() => handleDelete(item.id)}
                >
                  Удалить
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {selectedListing && (
        <ListingDetailsModal
          listing={selectedListing}
          onClose={() => setSelectedListing(null)}
        />
      )}
    </div>
  );
}

export default ProfilePage;