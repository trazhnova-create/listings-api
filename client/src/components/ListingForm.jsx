import { useState, useEffect } from 'react';
import { uploadImage, getErrorMessage } from '../api';

const DRAFT_KEY = 'listingDraft';
const EMPTY_FORM = {
  title: '',
  category: '',
  price: '',
  description: '',
  contactInfo: '',
  dealType: 'sale',
  wantedItemsText: '',
  image: '',
};

function ListingForm({ onSave, editingItem, onCancelEdit, categories }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [progress, setProgress] = useState(null);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (editingItem) {
      setForm({
        title: editingItem.title,
        category: editingItem.category,
        price: editingItem.price,
        description: editingItem.description || '',
        contactInfo: editingItem.contactInfo || '',
        dealType: editingItem.dealType || 'sale',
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