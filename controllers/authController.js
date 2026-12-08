const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { sendVerificationEmail } = require('../utils/mailer');

const SALT_ROUNDS = 10;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const CODE_TTL_MS = 15 * 60 * 1000; // 15 минут

const toSafe = (user) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  isVerified: user.isVerified,
  createdAt: user.createdAt,
  favoriteIds: user.favoriteIds || [],
  telegramLinked: Boolean(user.telegramChatId),
});

function generateCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );
}

exports.register = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Поля email и password обязательны' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
    }
    if (password.length > 72) {
      return res.status(400).json({ error: 'Пароль не длиннее 72 символов' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      return res.status(400).json({ error: 'Некорректный email' });
    }

    const code = generateCode();
    const expires = new Date(Date.now() + CODE_TTL_MS);

    const existing = await db.users.findByEmail(normalizedEmail);
    if (existing) {
      if (existing.isVerified) {
        return res.status(400).json({ error: 'Пользователь с таким email уже зарегистрирован' });
      }
      
      await db.users.setVerificationCode(normalizedEmail, code, expires);
      await sendVerificationEmail(normalizedEmail, code);
      return res.status(200).json({ requiresVerification: true, email: normalizedEmail });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    await db.users.create({
      email: normalizedEmail,
      passwordHash,
      isVerified: false,
      verificationCode: code,
      verificationExpires: expires,
    });

    await sendVerificationEmail(normalizedEmail, code);

    res.status(201).json({ requiresVerification: true, email: normalizedEmail });
  } catch (err) {
    const normalized = db.normalizeError(err);
    if (normalized?.duplicate) {
      return res.status(400).json({ error: 'Пользователь с таким email уже зарегистрирован' });
    }
    if (normalized) return res.status(normalized.status).json({ error: normalized.message });
    next(err);
  }
};

exports.verifyEmail = async (req, res, next) => {
  try {
    const { email, code } = req.body || {};
    if (typeof email !== 'string' || typeof code !== 'string' || !email.trim() || !code.trim()) {
      return res.status(400).json({ error: 'Укажите email и код подтверждения' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await db.users.findByEmail(normalizedEmail);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    if (user.isVerified) {
      return res.status(200).json({ token: signToken(user), user: toSafe(user) });
    }

    if (!user.verificationCode || user.verificationCode !== code.trim()) {
      return res.status(400).json({ error: 'Неверный код подтверждения' });
    }
    if (!user.verificationExpires || new Date(user.verificationExpires) < new Date()) {
      return res.status(400).json({ error: 'Срок действия кода истёк. Запросите новый код' });
    }

    const verifiedUser = await db.users.markVerified(normalizedEmail);
    res.status(200).json({ token: signToken(verifiedUser), user: toSafe(verifiedUser) });
  } catch (err) {
    next(err);
  }
};

exports.resendCode = async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Укажите email' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await db.users.findByEmail(normalizedEmail);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    if (user.isVerified) {
      return res.status(400).json({ error: 'Email уже подтверждён' });
    }

    const code = generateCode();
    const expires = new Date(Date.now() + CODE_TTL_MS);
    await db.users.setVerificationCode(normalizedEmail, code, expires);
    await sendVerificationEmail(normalizedEmail, code);

    res.status(200).json({ message: 'Новый код отправлен на почту' });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Поля email и password обязательны' });
    }

    const user = await db.users.findByEmail(email.trim().toLowerCase());
    if (!user) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        error: 'Почта не подтверждена. Введите код из письма',
        requiresVerification: true,
        email: user.email,
      });
    }

    res.status(200).json({ token: signToken(user), user: toSafe(user) });
  } catch (err) {
    next(err);
  }
};

exports.getProfile = async (req, res, next) => {
  try {
    const user = await db.users.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    res.status(200).json(toSafe(user));
  } catch (err) {
    next(err);
  }
};

exports.toggleFavorite = async (req, res, next) => {
  try {
    const favoriteIds = await db.users.toggleFavorite(req.user.id, req.params.listingId);
    res.status(200).json({ favoriteIds });
  } catch (err) {
    next(err);
  }
};

exports.getFavorites = async (req, res, next) => {
  try {
    const user = await db.users.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    const items = await db.listings.findByIds(user.favoriteIds || []);
    res.status(200).json(items);
  } catch (err) {
    next(err);
  }
};

exports.createTelegramLink = async (req, res, next) => {
  try {
    const code = crypto.randomBytes(12).toString('hex');
    await db.users.setTelegramLinkCode(req.user.id, code);
    const botUsername = process.env.TELEGRAM_BOT_USERNAME || 'your_bot';
    res.status(200).json({
      code,
      botUsername,
      url: `https://t.me/${botUsername}?start=${code}`,
    });
  } catch (err) {
    next(err);
  }
};

exports.unlinkTelegram = async (req, res, next) => {
  try {
    await db.users.unlinkTelegram(req.user.id);
    res.status(200).json({ telegramLinked: false });
  } catch (err) {
    next(err);
  }
};