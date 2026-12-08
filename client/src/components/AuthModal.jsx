import { useState } from 'react';
import { useAuth } from '../AuthContext';
import { getErrorMessage, resendCodeRequest } from '../api';

function AuthModal() {
  const { showAuth, closeAuth, login, register, verifyEmail, sessionExpired } = useAuth();
  const [mode, setMode] = useState('login'); 
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!showAuth) return null;

  const isLogin = mode === 'login';
  const isVerify = mode === 'verify';

  function switchMode() {
    setMode(isLogin ? 'register' : 'login');
    setError('');
    setInfo('');
  }

  async function handleResend() {
    setError('');
    setInfo('');
    try {
      await resendCodeRequest(email.trim());
      setInfo('Новый код отправлен на почту');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      if (isVerify) {
        await verifyEmail(email.trim(), code.trim());
        setCode('');
        setMode('login');
      } else if (isLogin) {
        await login(email.trim(), password);
        setPassword('');
      } else {
        await register(email.trim(), password);
        setPassword('');
        setMode('verify');
        setInfo(`Мы отправили 6-значный код на ${email.trim()}`);
      }
    } catch (err) {
      if (err.response?.data?.requiresVerification) {
        setMode('verify');
        setInfo('Подтвердите почту: введите код из письма или запросите новый');
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={closeAuth}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h2 className="modal__title">
          {isVerify ? 'Подтверждение почты' : isLogin ? 'Вход' : 'Регистрация'}
        </h2>

        {sessionExpired && (
          <p className="modal__note">Сессия истекла. Войдите снова.</p>
        )}

        {info && <p className="modal__note">{info}</p>}

        {isVerify ? (
          <>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="6-значный код из письма"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
              autoFocus
            />

            {error && <p className="modal__error">{error}</p>}

            <button type="submit" className="modal__submit" disabled={submitting || code.length !== 6}>
              {submitting ? 'Проверка...' : 'Подтвердить'}
            </button>

            <button type="button" className="modal__switch" onClick={handleResend}>
              Отправить код повторно
            </button>
          </>
        ) : (
          <>
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
            <input
              type="password"
              placeholder={isLogin ? 'Пароль' : 'Пароль (не короче 6 символов)'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={isLogin ? undefined : 6}
            />

            {error && <p className="modal__error">{error}</p>}

            <button type="submit" className="modal__submit" disabled={submitting}>
              {submitting ? 'Подождите...' : isLogin ? 'Войти' : 'Создать аккаунт'}
            </button>

            <button type="button" className="modal__switch" onClick={switchMode}>
              {isLogin ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

export default AuthModal;