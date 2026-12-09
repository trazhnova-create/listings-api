const db = require('../db');
const { getIO } = require('../sockets');
const { notifyUserTelegram } = require('../utils/telegramBot');

exports.createProposal = async (req, res, next) => {
  try {
    const listingIds = Array.isArray(req.body) ? req.body : req.body?.listingIds;
    if (!Array.isArray(listingIds) || listingIds.length < 2) {
      return res.status(400).json({ error: 'Нужно минимум 2 объявления в цепочке' });
    }

    const uniqueIds =
      listingIds[0] === listingIds[listingIds.length - 1]
        ? listingIds.slice(0, -1)
        : listingIds;

    const listings = await db.listings.findByIds(uniqueIds);
    const byId = new Map(listings.map((l) => [l.id, l]));

    const steps = [];
    const participantIds = [];

    for (const id of uniqueIds) {
      const item = byId.get(String(id));
      if (!item) return res.status(404).json({ error: 'Одно из объявлений цепочки не найдено' });
      const owner = await db.users.findById(item.sellerId);
      if (!owner) return res.status(404).json({ error: 'Владелец объявления не найден' });

      const isInitiator = String(owner.id) === String(req.user.id);
      participantIds.push(String(owner.id));
      steps.push({
        listingId: item.id,
        listingTitle: item.title,
        category: item.category,
        price: item.price,
        userId: String(owner.id),
        userEmail: owner.email,
        status: isInitiator ? 'accepted' : 'pending',
      });
    }

    if (!participantIds.includes(String(req.user.id))) {
      return res.status(403).json({ error: 'Вы должны быть участником цепочки' });
    }

    const proposal = await db.barterProposals.create({
      initiatorId: req.user.id,
      steps,
      participantIds,
    });

    const io = getIO();
    for (const uid of participantIds) {
      if (uid !== String(req.user.id)) {
        if (io) {
          io.to(`user:${uid}`).emit('barter:updated', {
            proposal,
            notice: `${req.user.email} предлагает круговой обмен (${steps.length} участн.)!`,
          });
        }
        notifyUserTelegram(
          uid,
          `⇄ ${req.user.email} предлагает круговой обмен (${steps.length} участн.)! Зайдите в ☰ Меню → Заявки на сайте.`
        );
      }
    }

    res.status(201).json(proposal);
  } catch (err) {
    next(err);
  }
};

exports.listMyProposals = async (req, res, next) => {
  try {
    const list = await db.barterProposals.listForUser(req.user.id);
    res.status(200).json(list);
  } catch (err) {
    next(err);
  }
};

exports.respondProposal = async (req, res, next) => {
  try {
    const { decision } = req.body || {};
    if (!['accepted', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Некорректное решение' });
    }

    const proposal = await db.barterProposals.findById(req.params.id);
    if (!proposal) return res.status(404).json({ error: 'Заявка не найдена' });
    if (!proposal.participantIds.includes(String(req.user.id))) {
      return res.status(403).json({ error: 'Вы не участник этой цепочки' });
    }
    if (proposal.status !== 'pending') {
      return res.status(400).json({ error: 'Эта заявка уже закрыта' });
    }

    const updatedSteps = proposal.steps.map((s) =>
      String(s.userId) === String(req.user.id) ? { ...s, status: decision } : s
    );

    let nextStatus = 'pending';
    let conversationId = proposal.conversationId;

    if (decision === 'rejected') {
      nextStatus = 'rejected';
    } else if (updatedSteps.every((s) => s.status === 'accepted')) {
      nextStatus = 'accepted';
      const chainTitle = updatedSteps.map((s) => s.listingTitle).join(' → ');
      const groupConv = await db.conversations.createGroup({
        listingId: updatedSteps[0].listingId,
        listingTitle: chainTitle,
        participants: updatedSteps.map((s) => ({ userId: s.userId, email: s.userEmail })),
      });
      conversationId = groupConv.id;

      await db.messages.create({
        conversationId: groupConv.id,
        userId: req.user.id,
        author: 'Система',
        text: `Все ${updatedSteps.length} участников подтвердили круговой обмен! Договоритесь о месте и времени встречи.`,
      });
    }

    const updated = await db.barterProposals.update(proposal.id, {
      steps: updatedSteps,
      status: nextStatus,
      conversationId,
    });

    const noticeText =
      nextStatus === 'accepted'
        ? '🎉 Все участники согласны на обмен! Создан общий чат.'
        : nextStatus === 'rejected'
        ? `❌ ${req.user.email} отклонил(а) цепочку обмена.`
        : `✅ ${req.user.email} подтвердил(а) участие в обмене.`;

    const io = getIO();
    for (const uid of proposal.participantIds) {
      if (io) {
        io.to(`user:${uid}`).emit('barter:updated', {
          proposal: updated,
          notice: noticeText,
        });
      }
      if (uid !== String(req.user.id)) {
        notifyUserTelegram(uid, noticeText);
      }
    }

    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
};


exports.deleteProposal = async (req, res, next) => {
  try {
    const proposal = await db.barterProposals.findById(req.params.id);
    if (!proposal) return res.status(404).json({ error: 'Заявка не найдена' });

    const uid = String(req.user.id);
    if (!proposal.participantIds.includes(uid)) {
      return res.status(403).json({ error: 'Вы не участник этой цепочки' });
    }
    if (proposal.status === 'pending' && String(proposal.initiatorId) !== uid) {
      return res.status(403).json({ error: 'Отменить активную заявку может только её инициатор' });
    }

    await db.barterProposals.remove(proposal.id);
    res.status(200).json({ message: 'Заявка удалена', id: proposal.id });
  } catch (err) {
    next(err);
  }
};