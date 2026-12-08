const { Telegraf } = require('telegraf');
const db = require('../db');

let botInstance = null;

function initTelegramBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('[TG-BOT] TELEGRAM_BOT_TOKEN не задан — бот отключён');
    return null;
  }

  const bot = new Telegraf(token);

  bot.start(async (ctx) => {
    const payload = (ctx.payload || '').trim();
    if (!payload) {
      return ctx.reply(
        'Привет! Это бот маркетплейса «Барахолка».\n' +
        'Чтобы получать уведомления о сообщениях, вопросах и цепочках бартера, нажмите «Привязать Telegram» в профиле на сайте.'
      );
    }

    try {
      const user = await db.users.linkTelegramByCode(payload, ctx.chat.id);
      if (!user) {
        return ctx.reply('Код привязки недействителен или устарел. Сгенерируйте новую ссылку в профиле на сайте.');
      }
      await ctx.reply(
        `✅ Аккаунт ${user.email} успешно привязан!\n\n` +
        'Доступные команды:\n' +
        '/my — мои активные объявления\n' +
        '/unlink — отвязать уведомления'
      );
    } catch (err) {
      console.error('[TG-BOT] start error:', err);
      await ctx.reply('Произошла ошибка при привязке аккаунта.');
    }
  });

  bot.command('my', async (ctx) => {
    try {
      const allUsers = await db.users.list();
      const user = allUsers.find((u) => String(u.telegramChatId) === String(ctx.chat.id));
      if (!user) {
        return ctx.reply('Ваш Telegram ещё не привязан к аккаунту на сайте.');
      }
      const { rows } = await db.listings.findMany({ sellerId: user.id, limit: 20, offset: 0 });
      if (rows.length === 0) {
        return ctx.reply('У вас пока нет размещённых объявлений.');
      }
      const text = rows
        .map((it, i) => `${i + 1}. ${it.title} — ${it.price > 0 ? `${it.price} Br` : 'Обмен'} (${it.category})`)
        .join('\n');
      await ctx.reply(`📦 Ваши объявления (${rows.length}):\n\n${text}`);
    } catch (err) {
      console.error('[TG-BOT] /my error:', err);
      await ctx.reply('Не удалось загрузить объявления.');
    }
  });

  bot.command('unlink', async (ctx) => {
    try {
      const allUsers = await db.users.list();
      const user = allUsers.find((u) => String(u.telegramChatId) === String(ctx.chat.id));
      if (user) {
        await db.users.unlinkTelegram(user.id);
      }
      await ctx.reply('🔕 Уведомления отключены. Вы всегда можете привязать аккаунт снова на сайте.');
    } catch (err) {
      console.error('[TG-BOT] /unlink error:', err);
    }
  });

  bot.launch().catch((err) => console.error('[TG-BOT] launch error:', err.message));
  console.log('[TG-BOT] Telegram-бот запущен');
  botInstance = bot;
  return bot;
}

async function notifyUserTelegram(userId, message) {
  if (!botInstance || !userId) return;
  try {
    const user = await db.users.findById(userId);
    if (!user || !user.telegramChatId) return;
    await botInstance.telegram.sendMessage(user.telegramChatId, message);
  } catch (err) {
    console.error('[TG-BOT] notify error:', err.message);
  }
}

module.exports = { initTelegramBot, notifyUserTelegram };