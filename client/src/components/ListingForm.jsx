import { useState, useEffect } from 'react';
import { uploadImage, fetchListings, getErrorMessage } from '../api';

const DRAFT_KEY = 'listingDraft';
const EMPTY_FORM = {
  title: '',
  category: '',
  price: '',
  description: '',
  contactInfo: '',
  dealType: 'sale',
  status: 'available',
  wantedItemsText: '',
  image: '',
};

const CATEGORY_KEYWORDS = {
  'Электроника': ['iphone', 'телефон', 'смартфон', 'ноутбук', 'macbook', 'гитара', 'наушники', 'монитор', 'ps5', 'xbox', 'планшет', 'камера'],
  'Мебель': ['стол', 'стул', 'шкаф', 'диван', 'кресло', 'кровать', 'ikea', 'комод', 'полка'],
  'Одежда': ['куртка', 'кроссовки', 'ботинки', 'пальто', 'худи', 'джинсы', 'пуховик', 'костюм'],
  'Спорт и отдых': ['велосипед', 'самокат', 'лыжи', 'гантели', 'палатка', 'ролики', 'сноуборд'],
};

const DESCRIPTION_TEMPLATES = {
  'Электроника': 'Технически полностью исправен, любые проверки при встрече. Бережное использование.',
  'Мебель': 'В хорошем состоянии, без критических дефектов. Самовывоз, помогу с выносом.',
  'Одежда': 'Состояние отличное, носилась аккуратно. Возможна примерка при встрече.',
  'Спорт и отдых': 'Полностью готов к сезону, всё исправно работает. Осмотр по договорённости.',
  'Другое': 'Состояние хорошее, аккуратное использование. Пишите в чат, отвечу на вопросы.',
};

function ListingForm({ onSave, editingItem, onCancelEdit, categories }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [progress, setProgress] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [filling, setFilling] = useState(false);

  useEffect(() => {
    if (editingItem) {
      setForm({
        title: editingItem.title,
        category: editingItem.category,
        price: editingItem.price,
        description: editingItem.description || '',
        contactInfo: editingItem.contactInfo || '',
        dealType: editingItem.dealType || 'sale',
        status: editingItem.status || 'available',
        wantedItemsText: (editingItem.wantedItems || []).join(', '),
        image: editingItem.image || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [editingItem]);

  useEffect(() => {
    if (editingItem) return;
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (draft) setForm({ ...EMPTY_FORM, ...draft });
    } catch (err) {
      console.error('Ошибка чтения черновика:', err);
    }
  }, []);

  useEffect(() => {
    if (editingItem) return;
    const timer = setTimeout(() => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    }, 500);
    return () => clearTimeout(timer);
  }, [form, editingItem]);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSmartFill() {
    const q = form.title.trim().toLowerCase();
    if (!q || filling) return;

    setFilling(true);
    try {
      let detectedCat = form.category;
      for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
        if (categories.includes(cat) && words.some((w) => q.includes(w))) {
          detectedCat = cat;
          break;
        }
      }
      if (!detectedCat && categories.length > 0) {
        detectedCat = categories[categories.length - 1];
      }

      const nextDescription = form.description.trim()
        ? form.description
        : (DESCRIPTION_TEMPLATES[detectedCat] || DESCRIPTION_TEMPLATES['Другое']);

      let nextPrice = form.price;
      const keyword = q.split(/\s+/)[0];
      if (keyword.length >= 2) {
        const { items } = await fetchListings({ search: keyword, limit: 15, offset: 0 });
        const prices = items.map((i) => Number(i.price)).filter((p) => p > 0);
        if (prices.length > 0) {
          nextPrice = String(Math.round(prices.reduce((a, b) => a + b, 0) / prices.length));
        }
      }

      setForm((prev) => ({
        ...prev,
        category: detectedCat || prev.category,
        description: nextDescription,
        price: nextPrice,
      }));
    } catch {
    } finally {
      setFilling(false);
    }
  }

  async function handleFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    setUploadError('');
    setProgress(0);
    try {
      const url = await uploadImage(file, setProgress);
      updateField('image', url);
    } catch (err) {
      setUploadError(getErrorMessage(err));
    } finally {
      setProgress(null);
    }
  }

  const isExchangeEnabled = form.dealType === 'exchange' || form.dealType === 'both';

  function handleSubmit(e) {
    e.preventDefault();
    if (progress !== null) return;
    if (!form.title.trim() || !form.category) return;
    if (form.dealType === 'sale' && form.price === '') return;

    const parsedWantedItems = isExchangeEnabled
      ? form.wantedItemsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    onSave({
      ...(editingItem ? { id: editingItem.id } : {}),
      title: form.title.trim(),
      category: form.category,
      price: Number(form.price) || 0,
      description: form.description.trim(),
      contactInfo: form.contactInfo.trim(),
      dealType: form.dealType,
      status: form.status,
      wantedCategories: [],
      wantedItems: parsedWantedItems,
      image: form.image,
    });

    if (!editingItem) {
      setForm(EMPTY_FORM);
      localStorage.removeItem(DRAFT_KEY);
    }
  }

  return (
    <form className="listing-form" onSubmit={handleSubmit}>
      <input
        type="text"
        placeholder="Название товара"
        value={form.title}
        onChange={(e) => updateField('title', e.target.value)}
        required
      />

      <button
        type="button"
        className="btn-cancel"
        onClick={handleSmartFill}
        disabled={!form.title.trim() || filling}
        title="Подобрать категорию, среднюю цену и описание по названию"
      >
        {filling ? 'Подбор...' : '✨ Автозаполнение'}
      </button>

      <select value={form.category} onChange={(e) => updateField('category', e.target.value)} required>
        <option value="" disabled>Категория</option>
        {categories.map((cat) => (
          <option key={cat} value={cat}>{cat}</option>
        ))}
      </select>

      <select value={form.dealType} onChange={(e) => updateField('dealType', e.target.value)}>
        <option value="sale">Только продажа</option>
        <option value="exchange">Только обмен (бартер)</option>
        <option value="both">Продажа или обмен</option>
      </select>

      {editingItem && (
        <select value={form.status} onChange={(e) => updateField('status', e.target.value)}>
          <option value="available">🟢 Активно</option>
          <option value="reserved">🟡 Забронировано</option>
          <option value="sold">🔴 Продано</option>
        </select>
      )}

      <input
        type="number"
        min="0"
        placeholder={isExchangeEnabled ? 'Оценка, Br (необяз.)' : 'Цена, Br'}
        value={form.price}
        onChange={(e) => updateField('price', e.target.value)}
        required={form.dealType === 'sale'}
      />

      <textarea
        className="listing-form__desc"
        rows={2}
        placeholder="Описание: состояние, комплектация, район встречи (необязательно)"
        value={form.description}
        onChange={(e) => updateField('description', e.target.value)}
      />

      <input
        type="text"
        placeholder="Контакты: телефон или @telegram (необязательно)"
        value={form.contactInfo}
        onChange={(e) => updateField('contactInfo', e.target.value)}
      />

      <div className="file-field">
        <label className="file-btn">
          {form.image ? 'Заменить фото' : 'Выбрать фото'}
          <input type="file" accept="image/*" onChange={handleFile} hidden />
        </label>

        {progress !== null && (
          <div className="progress" title={`${progress}%`}>
            <div className="progress__bar" style={{ width: `${progress}%` }} />
          </div>
        )}

        {form.image && progress === null && (
          <span className="file-preview">
            <img src={form.image} alt="" />
            <button type="button" onClick={() => updateField('image', '')} aria-label="Убрать фото">×</button>
          </span>
        )}

        {uploadError && <span className="modal__error">{uploadError}</span>}
      </div>

      {isExchangeEnabled && (
        <div className="wanted-box">
          <span className="wanted-box__label">На что готовы обменять (названия вещей через запятую):</span>
          <input
            type="text"
            style={{ width: '100%' }}
            placeholder="Например: ноутбук, электрогитара, велосипед"
            value={form.wantedItemsText}
            onChange={(e) => updateField('wantedItemsText', e.target.value)}
          />
        </div>
      )}

      <div className="listing-form__buttons">
        <button type="submit" disabled={progress !== null}>
          {editingItem ? 'Сохранить' : 'Добавить'}
        </button>
        {editingItem && (
          <button type="button" className="btn-cancel" onClick={onCancelEdit}>
            Отмена
          </button>
        )}
      </div>
    </form>
  );
}

export default ListingForm;