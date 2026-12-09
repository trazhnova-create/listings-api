import axios from 'axios';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});


api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.config?.headers?.Authorization) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.dispatchEvent(new Event('auth:expired'));
    }
    return Promise.reject(error);
  }
);

const normalize = (item) => ({
  ...item,
  description: item.description || '',
  contactInfo: item.contactInfo || '',
  viewsCount: Number(item.viewsCount) || 0,
  comments: Array.isArray(item.comments) ? item.comments : [],
  price: Number(item.price),
  dealType: item.dealType || (Number(item.price) > 0 ? 'sale' : 'exchange'),
  wantedCategories: Array.isArray(item.wantedCategories) ? item.wantedCategories : [],
  wantedItems: Array.isArray(item.wantedItems) ? item.wantedItems : [],
  image: item.image || '',
});

export const isCancel = axios.isCancel;

export const deleteBarterProposal = (proposalId) =>
  api.delete(`/barter/proposals/${proposalId}`);

export function getErrorMessage(err) {
  if (err.response) {
    const { status, data } = err.response;
    if (status >= 500) return `Ошибка сервера (${status}). Попробуйте позже.`;
    return data?.error || `Ошибка запроса (${status})`;
  }
  if (err.code === 'ECONNABORTED') return 'Сервер не ответил вовремя.';
  return 'Сервер недоступен. Проверьте, что он запущен.';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));


async function withRetry(fn, attempts = 3, delay = 500) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err.response?.status;
      const retryable = !axios.isCancel(err) && (!err.response || status >= 500);
      if (!retryable || i === attempts - 1) break;
      await sleep(delay * 2 ** i); 
    }
  }
  throw lastError;
}


export const registerRequest = (email, password) =>
  api.post('/auth/register', { email, password });

export async function verifyEmailRequest(email, code) {
  const { data } = await api.post('/auth/verify-email', { email, code });
  return data;
}

export const resendCodeRequest = (email) =>
  api.post('/auth/resend-code', { email });

export async function loginRequest(email, password) {
  const { data } = await api.post('/auth/login', { email, password });
  return data;
}



export async function fetchListings(params = {}, signal) {
  const { data, headers } = await withRetry(() =>
    api.get('/listings', { params, signal })
  );
  return {
    items: data.map(normalize),
    total: Number(headers['x-total-count']) || data.length,
  };
}

export async function addListing(listing) {
  const { data } = await api.post('/listings', listing);
  return normalize(data);
}

export async function updateListing(id, updated) {
  const { data } = await api.put(`/listings/${id}`, updated);
  return normalize(data);
}

export const deleteListing = (id) => api.delete(`/listings/${id}`);


export async function uploadImage(file, onProgress) {
  const form = new FormData();
  form.append('image', file);
  
  const { data } = await api.post('/listings/upload', form, {
    onUploadProgress: (e) => {
      if (e.total) onProgress?.(Math.round((e.loaded * 100) / e.total));
    },
  });
  return data.url;
}

export async function fetchBarterChains(listingId) {
  const { data } = await api.get(`/listings/${listingId}/barter-chains`);
  return data;
}

export async function toggleFavoriteRequest(listingId) {
  const { data } = await api.post(`/profile/favorites/${listingId}`);
  return data.favoriteIds;
}

export async function fetchFavorites() {
  const { data } = await api.get('/profile/favorites');
  return data.map(normalize);
}

export async function createBarterProposal(listingIds) {
  const { data } = await api.post('/barter/proposals', { listingIds });
  return data;
}

export async function fetchBarterProposals() {
  const { data } = await api.get('/barter/proposals');
  return data;
}

export async function respondBarterProposal(proposalId, decision) {
  const { data } = await api.post(`/barter/proposals/${proposalId}/respond`, { decision });
  return data;
}

export async function fetchListingById(id) {
  const { data } = await api.get(`/listings/${id}`);
  return normalize(data);
}

export async function addCommentRequest(listingId, text) {
  const { data } = await api.post(`/listings/${listingId}/comments`, { text });
  return data;
}

export async function likeCommentRequest(listingId, commentId) {
  const { data } = await api.post(`/listings/${listingId}/comments/${commentId}/like`);
  return data;
}

export async function replyCommentRequest(listingId, commentId, text) {
  const { data } = await api.post(`/listings/${listingId}/comments/${commentId}/reply`, { text });
  return data;
}

export async function deleteCommentRequest(listingId, commentId) {
  await api.delete(`/listings/${listingId}/comments/${commentId}`);
}

export async function createTelegramLinkRequest() {
  const { data } = await api.post('/profile/telegram/link');
  return data;
}

export async function unlinkTelegramRequest() {
  const { data } = await api.delete('/profile/telegram/link');
  return data;
}

export async function fetchAdminUsers() {
  const { data } = await api.get('/admin/users');
  return data;
}

export const deleteAdminUser = (userId) =>
  api.delete(`/admin/users/${userId}`);