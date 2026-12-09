const { Op } = require('sequelize');
const crypto = require('node:crypto');
const { createSequelize, defineModels } = require('./models');

const sequelize = createSequelize();
const { User, Listing, Conversation, Message, BarterProposal } = defineModels(sequelize);

const isValidId = (id) => typeof id === 'string' && /^\d{1,9}$/.test(id);
const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');
const str = (v) => (v === null || v === undefined ? v : String(v));

async function connect() {
  await sequelize.authenticate();
  await sequelize.sync();

  const addListingCol = (name, ddl) =>
    sequelize.query(`ALTER TABLE "Listings" ADD COLUMN IF NOT EXISTS "${name}" ${ddl}`);
  await addListingCol('tags', `VARCHAR(255)[] DEFAULT '{}'`);
  await addListingCol('city', `VARCHAR(255) DEFAULT ''`);
  await addListingCol('district', `VARCHAR(255) DEFAULT ''`);
  await addListingCol('comments', `JSONB DEFAULT '[]'::jsonb`);
  await addListingCol('image', `TEXT DEFAULT ''`);
  await addListingCol('wantedCategories', `VARCHAR(255)[] DEFAULT '{}'`);
  await addListingCol('wantedItems', `VARCHAR(255)[] DEFAULT '{}'`);
  await addListingCol('contactInfo', `VARCHAR(255) DEFAULT ''`);

  const addUserCol = (name, ddl) =>
    sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "${name}" ${ddl}`);
  await addUserCol('isVerified', `BOOLEAN NOT NULL DEFAULT false`);
  await addUserCol('verificationCode', `VARCHAR(6)`);
  await addUserCol('verificationExpires', `TIMESTAMPTZ`);
  await addUserCol('favoriteIds', `VARCHAR(255)[] DEFAULT '{}'`);
  await addUserCol('telegramChatId', `VARCHAR(64)`);
await addUserCol('telegramLinkCode', `VARCHAR(32)`);

  const addConvCol = (name, ddl) =>
    sequelize.query(`ALTER TABLE "Conversations" ADD COLUMN IF NOT EXISTS "${name}" ${ddl}`);
  await addConvCol('isGroup', `BOOLEAN NOT NULL DEFAULT false`);
  await addConvCol('participantIds', `VARCHAR(255)[] DEFAULT '{}'`);
  await addConvCol('participantEmails', `VARCHAR(255)[] DEFAULT '{}'`);
  await sequelize.query(`DROP INDEX IF EXISTS "conversations_listing_id_buyer_id"`);

  console.log('PostgreSQL connected');
}

async function isHealthy() {
  try {
    await sequelize.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

function normalizeError(err) {
  if (err.name === 'SequelizeValidationError') {
    return { status: 400, message: err.errors.map((e) => e.message).join('; ') };
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    return { status: 400, message: 'Такая запись уже существует', duplicate: true };
  }
  const code = err.original?.code || err.parent?.code;
  if (err.name === 'SequelizeDatabaseError' && (code === '22P02' || code === '22003')) {
    return { status: 400, message: 'Некорректное значение в запросе' };
  }
  return null;
}

function plainUser(row) {
  if (!row) return null;
  return {
    id: str(row.id),
    email: row.email,
    passwordHash: row.passwordHash,
    role: row.role,
    isVerified: Boolean(row.isVerified),
    verificationCode: row.verificationCode || null,
    verificationExpires: row.verificationExpires || null,
    favoriteIds: row.favoriteIds || [],
    createdAt: row.createdAt,
    telegramChatId: row.telegramChatId || null,
telegramLinkCode: row.telegramLinkCode || null,
  };
}

function plainListing(row) {
  if (!row) return null;
  return {
    id: str(row.id),
    title: row.title,
    description: row.description || '',
    contactInfo: row.contactInfo || '',
    category: row.category,
    price: Number(row.price),
    dealType: row.dealType,
    wantedCategories: row.wantedCategories || [],
    wantedItems: row.wantedItems || [],
    condition: row.condition,
    status: row.status,
    image: row.image || '',
    viewsCount: row.viewsCount,
    sellerId: str(row.sellerId),
    tags: row.tags || [],
    location: { city: row.city || '', district: row.district || '' },
    comments: row.comments || [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function plainConversation(row) {
  if (!row) return null;
  return {
    id: str(row.id),
    listingId: str(row.listingId),
    listingTitle: row.listingTitle,
    sellerId: str(row.sellerId),
    sellerEmail: row.sellerEmail,
    buyerId: str(row.buyerId),
    buyerEmail: row.buyerEmail,
    isGroup: Boolean(row.isGroup),
    participantIds: row.participantIds || [],
    participantEmails: row.participantEmails || [],
    lastText: row.lastText,
    lastAt: row.lastAt,
    unreadSeller: row.unreadSeller,
    unreadBuyer: row.unreadBuyer,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function plainMessage(row) {
  if (!row) return null;
  return {
    id: str(row.id),
    conversationId: str(row.conversationId),
    userId: str(row.userId),
    author: row.author,
    text: row.text,
    createdAt: row.createdAt,
  };
}

function plainProposal(row) {
  if (!row) return null;
  return {
    id: str(row.id),
    initiatorId: str(row.initiatorId),
    status: row.status,
    steps: row.steps || [],
    participantIds: row.participantIds || [],
    conversationId: row.conversationId ? str(row.conversationId) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toColumns(data) {
  const { location, ...rest } = data;
  if (location && typeof location === 'object') {
    if (location.city !== undefined) rest.city = location.city;
    if (location.district !== undefined) rest.district = location.district;
  }
  return rest;
}

const users = {
  async findByEmail(email) {
    return plainUser(await User.findOne({ where: { email } }));
  },
  async findById(id) {
    if (!isValidId(String(id))) return null;
    return plainUser(await User.findByPk(id));
  },
  async create({ email, passwordHash, role, isVerified = false, verificationCode = null, verificationExpires = null }) {
    return plainUser(
      await User.create({
        email,
        passwordHash,
        ...(role ? { role } : {}),
        isVerified,
        verificationCode,
        verificationExpires,
      })
    );
  },
  async setVerificationCode(email, code, expires) {
    await User.update({ verificationCode: code, verificationExpires: expires }, { where: { email } });
  },
  async markVerified(email) {
    await User.update(
      { isVerified: true, verificationCode: null, verificationExpires: null },
      { where: { email } }
    );
    return this.findByEmail(email);
  },
  async toggleFavorite(userId, listingId) {
    const row = await User.findByPk(userId);
    if (!row) return [];
    const current = new Set((row.favoriteIds || []).map(String));
    const lid = str(listingId);
    if (current.has(lid)) current.delete(lid);
    else current.add(lid);
    const next = [...current];
    await User.update({ favoriteIds: next }, { where: { id: userId } });
    return next;
  },
  async list() {
    return (await User.findAll({ order: [['createdAt', 'ASC'], ['id', 'ASC']] })).map(plainUser);
  },
  async remove(id) {
    if (!isValidId(String(id))) return null;
    const row = await User.findByPk(id);
    if (!row) return null;
    await row.destroy();
    return true;
  },
  async removeAll() {
    await User.destroy({ where: {}, truncate: true, restartIdentity: true, cascade: true });
  },
  async setTelegramLinkCode(userId, code) {
  await User.update({ telegramLinkCode: code }, { where: { id: userId } });
},
async linkTelegramByCode(code, chatId) {
  const row = await User.findOne({ where: { telegramLinkCode: code } });
  if (!row) return null;
  await row.update({ telegramChatId: String(chatId), telegramLinkCode: null });
  return plainUser(row);
},
async unlinkTelegram(userId) {
  await User.update({ telegramChatId: null, telegramLinkCode: null }, { where: { id: userId } });
},
};

const ORDERS = {
  new: [['createdAt', 'DESC'], ['id', 'DESC']],
  old: [['createdAt', 'ASC'], ['id', 'ASC']],
  priceAsc: [['price', 'ASC'], ['id', 'DESC']],
  priceDesc: [['price', 'DESC'], ['id', 'DESC']],
};

async function withCommentsLock(id, fn) {
  return sequelize.transaction(async (t) => {
    const row = await Listing.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row) return null;
    const comments = [...(row.comments || [])];
    const result = fn(comments);
    if (result === undefined) return null;
    await row.update({ comments }, { transaction: t });
    return result;
  });
}

const listings = {
  async findMany(f) {
    const where = {};
    if (f.category) where.category = f.category;
    if (f.status) where.status = f.status;
    if (f.dealType) where.dealType = f.dealType;
    if (f.tag) where.tags = { [Op.contains]: [f.tag] };
    if (f.city) where.city = f.city;
    if (f.sellerId) where.sellerId = f.sellerId;
    if (f.search) where.title = { [Op.iLike]: `%${escapeLike(f.search)}%` };
    if (f.minPrice !== undefined || f.maxPrice !== undefined) {
      where.price = {};
      if (f.minPrice !== undefined) where.price[Op.gte] = f.minPrice;
      if (f.maxPrice !== undefined) where.price[Op.lte] = f.maxPrice;
    }

    const query = { where, order: ORDERS[f.sort] || ORDERS.new };
    if (f.limit > 0) {
      query.limit = f.limit;
      query.offset = f.offset || 0;
    }

    const [rows, total] = await Promise.all([Listing.findAll(query), Listing.count({ where })]);
    return { rows: rows.map(plainListing), total };
  },

  async findByIds(ids) {
    const valid = ids.filter((id) => isValidId(String(id)));
    if (valid.length === 0) return [];
    const rows = await Listing.findAll({ where: { id: { [Op.in]: valid } } });
    return rows.map(plainListing);
  },

  async findById(id) {
    if (!isValidId(String(id))) return null;
    return plainListing(await Listing.findByPk(id));
  },

  async viewById(id) {
    if (!isValidId(String(id))) return null;
    await Listing.increment('viewsCount', { by: 1, where: { id } });
    return plainListing(await Listing.findByPk(id));
  },

  async create(data) {
    return plainListing(await Listing.create(toColumns(data)));
  },

  async update(id, data) {
    if (!isValidId(String(id))) return null;
    const row = await Listing.findByPk(id);
    if (!row) return null;
    row.set(toColumns(data));
    await row.save();
    return plainListing(row);
  },

  async remove(id) {
    if (!isValidId(String(id))) return null;
    const row = await Listing.findByPk(id);
    if (!row) return null;
    const result = plainListing(row);
    await row.destroy();
    return result;
  },

  async createMany(items) {
    const created = [];
    for (const item of items) created.push(plainListing(await Listing.create(toColumns(item))));
    return created;
  },

  async removeAll() {
    await Listing.destroy({ where: {}, truncate: true, restartIdentity: true });
  },

  async addComment(id, { userId, author, text }) {
    if (!isValidId(String(id))) return null;
    return withCommentsLock(id, (comments) => {
      const comment = {
        id: crypto.randomUUID(),
        userId: str(userId),
        author,
        text,
        likes: 0,
        createdAt: new Date().toISOString(),
      };
      comments.push(comment);
      return comment;
    });
  },

  async likeComment(id, commentId) {
    if (!isValidId(String(id))) return null;
    return withCommentsLock(id, (comments) => {
      const idx = comments.findIndex((c) => c.id === commentId);
      if (idx === -1) return undefined;
      comments[idx] = { ...comments[idx], likes: (comments[idx].likes || 0) + 1 };
      return comments[idx];
    });
  },

async replyComment(id, commentId, { author, text }) {
    if (!isValidId(String(id))) return null;
    return withCommentsLock(id, (comments) => {
      const idx = comments.findIndex((c) => c.id === commentId);
      if (idx === -1) return undefined;
      comments[idx] = {
        ...comments[idx],
        reply: {
          author,
          text,
          createdAt: new Date().toISOString(),
        },
      };
      return comments[idx];
    });
  },

  async removeComment(id, commentId) {
    if (!isValidId(String(id))) return;
    await withCommentsLock(id, (comments) => {
      const idx = comments.findIndex((c) => c.id === commentId);
      if (idx === -1) return undefined;
      comments.splice(idx, 1);
      return true;
    });
  },
};

const conversations = {
  async listForUser(userId) {
    const uid = str(userId);
    const rows = await Conversation.findAll({
      where: {
        [Op.or]: [
          { sellerId: userId, isGroup: false, lastAt: { [Op.ne]: null } },
          { buyerId: userId, isGroup: false },
          { isGroup: true, participantIds: { [Op.contains]: [uid] } },
        ],
      },
      order: [['updatedAt', 'DESC']],
      limit: 100,
    });
    return rows.map(plainConversation);
  },

  async findById(id) {
    if (!isValidId(String(id))) return null;
    return plainConversation(await Conversation.findByPk(id));
  },

  async removeAll() {
    await Conversation.destroy({ where: {}, truncate: true, restartIdentity: true });
  },

  async findOrCreate({ listingId, buyerId }, data) {
    const existing = await Conversation.findOne({ where: { listingId, buyerId, isGroup: false } });
    if (existing) return plainConversation(existing);
    return plainConversation(
      await Conversation.create({
        ...data,
        listingId,
        buyerId,
        isGroup: false,
        participantIds: [str(data.sellerId), str(buyerId)],
        participantEmails: [data.sellerEmail, data.buyerEmail],
      })
    );
  },

  async createGroup({ listingId, listingTitle, participants }) {
    const first = participants[0];
    const second = participants[1] || first;
    return plainConversation(
      await Conversation.create({
        listingId,
        listingTitle,
        sellerId: first.userId,
        sellerEmail: first.email,
        buyerId: second.userId,
        buyerEmail: second.email,
        isGroup: true,
        participantIds: participants.map((p) => str(p.userId)),
        participantEmails: participants.map((p) => p.email),
        lastText: 'Все участники подтвердили обмен!',
        lastAt: new Date(),
      })
    );
  },

  async resetUnread(id, role) {
    const field = role === 'seller' ? 'unreadSeller' : 'unreadBuyer';
    await Conversation.update({ [field]: 0 }, { where: { id }, silent: true });
  },

  async touch(id, { text, at, unreadFor }) {
    const changes = { lastText: text, lastAt: at };
    if (unreadFor) {
      const field = unreadFor === 'seller' ? 'unreadSeller' : 'unreadBuyer';
      changes[field] = sequelize.literal(`"${field}" + 1`);
    }
    await Conversation.update(changes, { where: { id } });
    return plainConversation(await Conversation.findByPk(id));
  },
};

const messages = {
  async removeAll() {
    await Message.destroy({ where: {}, truncate: true, restartIdentity: true });
  },
  async create({ conversationId, userId, author, text }) {
    return plainMessage(await Message.create({ conversationId, userId, author, text }));
  },
  async history(conversationId, limit = 50) {
    const rows = await Message.findAll({
      where: { conversationId },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit,
    });
    return rows.reverse().map(plainMessage);
  },
};

const barterProposals = {
  async create({ initiatorId, steps, participantIds }) {
    return plainProposal(
      await BarterProposal.create({
        initiatorId: str(initiatorId),
        status: 'pending',
        steps,
        participantIds: participantIds.map(str),
      })
    );
  },
  async findById(id) {
    if (!isValidId(String(id))) return null;
    return plainProposal(await BarterProposal.findByPk(id));
  },
  async listForUser(userId) {
    const uid = str(userId);
    const rows = await BarterProposal.findAll({
      where: { participantIds: { [Op.contains]: [uid] } },
      order: [['createdAt', 'DESC']],
    });
    return rows.map(plainProposal);
  },
  async update(id, data) {
    const row = await BarterProposal.findByPk(id);
    if (!row) return null;
    await row.update(data);
    return plainProposal(row);
  },
  async remove(id) {
    if (!isValidId(String(id))) return null;
    const row = await BarterProposal.findByPk(id);
    if (!row) return null;
    await row.destroy();
    return true;
  },
  async removeAll() {
    await BarterProposal.destroy({ where: {}, truncate: true, restartIdentity: true });
  },
};

module.exports = {
  connect,
  isHealthy,
  isValidId,
  normalizeError,
  users,
  listings,
  conversations,
  messages,
  barterProposals,
};