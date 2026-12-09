const db = require('../db');

exports.listUsers = async (req, res, next) => {
  try {
    const users = await db.users.list();
    res.status(200).json(
      users.map(({ id, email, role, createdAt }) => ({ id, email, role, createdAt }))
    );
  } catch (err) {
    next(err);
  }
};

exports.deleteUser = async (req, res, next) => {
  try {
    if (String(req.params.id) === String(req.user.id)) {
      return res.status(400).json({ error: 'Нельзя удалить самого себя' });
    }
    const deleted = await db.users.remove(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Пользователь не найден' });
    res.status(200).json({ message: 'Пользователь удалён' });
  } catch (err) {
    next(err);
  }
};