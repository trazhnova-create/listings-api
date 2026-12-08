import { useEffect, useState } from 'react';
import { fetchBarterChains, createBarterProposal, getErrorMessage } from '../api';
import { useAuth } from '../AuthContext';
import { useChat } from '../ChatContext';

function BarterModal({ listing, onClose }) {
  const { user, openAuth } = useAuth();
  const { startChat, openDrawer } = useChat();
  const [chains, setChains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchBarterChains(listing.id)
      .then((res) => {
        if (alive) setChains(res.chains || []);
      })
      .catch((err) => {
        if (alive) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [listing.id]);

  function handleContact(targetItem) {
    if (!user) {
      onClose();
      openAuth();
      return;
    }
    onClose();
    startChat(targetItem);
  }

  async function handleProposeChain(chain) {
    if (!user) {
      onClose();
      openAuth();
      return;
    }
    try {
      await createBarterProposal(chain.map((n) => n.id));
      onClose();
      openDrawer('proposals');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="barter-modal" onClick={(e) => e.stopPropagation()}>
        <div className="chat__head">
          <div>
            <h2 className="chat__title">Граф цепочек обмена</h2>
            <p className="chat__online">
              Исходный товар: <b>{listing.title}</b> ({listing.category})
            </p>
          </div>
          <button className="chat__close" onClick={onClose} aria-label="Закрыть">×</button>
        </div>

        <div className="barter-modal__body">
          {loading && <p className="loading-state"><span className="spinner" /> Поиск циклов в графе...</p>}
          {error && <p className="modal__error">{error}</p>}

          {!loading && !error && chains.length === 0 && (
            <div className="barter-empty">
              <p>Подходящих замкнутых цепочек обмена пока не найдено.</p>
              <p className="barter-empty__hint">
                Алгоритм ищет циклы из 2–4 участников, где желаемые вещи совпадают, а разница в оценке не превышает 35%.
              </p>
            </div>
          )}

          {!loading && chains.map((chain, idx) => {
            const isDirect = chain.length === 3;
            const nextStepItem = chain[1];
            const isParticipant = user && chain.some((n) => String(n.sellerId) === String(user.id));

            return (
              <div key={idx} className="barter-chain">
                <div className="barter-chain__head">
                  <span className="barter-chain__badge">
                    {isDirect ? 'Прямой обмен (1 на 1)' : `Круговой обмен (${chain.length - 1} участников)`}
                  </span>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {isParticipant && (
                      <button
                        type="button"
                        className="btn-barter"
                        style={{ width: 'auto' }}
                        onClick={() => handleProposeChain(chain)}
                      >
                        🤝 Предложить круговой обмен
                      </button>
                    )}

                    {user && nextStepItem && String(nextStepItem.sellerId) !== String(user.id) && (
                      <button
                        type="button"
                        className="btn-chat"
                        onClick={() => handleContact(nextStepItem)}
                      >
                        Написать владельцу «{nextStepItem.title}»
                      </button>
                    )}
                  </div>
                </div>

                <div className="barter-graph">
                  {chain.map((node, stepIdx) => {
                    const isLast = stepIdx === chain.length - 1;
                    const wantsList = node.wantedItems?.length ? node.wantedItems : node.wantedCategories;
                    return (
                      <div key={`${node.id}-${stepIdx}`} className="barter-graph__step">
                        <div className={`barter-node${stepIdx === 0 || isLast ? ' barter-node--root' : ''}`}>
                          <span className="barter-node__cat">{node.category}</span>
                          <strong className="barter-node__title">{node.title}</strong>
                          <span className="barter-node__price">
                            {Number(node.price) > 0 ? `≈ ${Number(node.price).toLocaleString('ru-RU')} Br` : 'Без оценки'}
                          </span>
                          {!isLast && wantsList?.length > 0 && (
                            <span className="barter-node__wants">
                              Ищет: {wantsList.join(', ')}
                            </span>
                          )}
                        </div>
                        {!isLast && <div className="barter-arrow" title="Обменивает на">➔</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default BarterModal;