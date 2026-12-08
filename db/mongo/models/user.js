const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Поле email обязательно'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Некорректный email'],
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    telegramChatId: { type: String, default: null },
 telegramLinkCode: { type: String, default: null },
    isVerified: { type: Boolean, default: false },
    verificationCode: { type: String, default: null },
    verificationExpires: { type: Date, default: null },
    favoriteIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

userSchema.methods.toSafeObject = function () {
  return {
    id: this.id,
    email: this.email,
    role: this.role,
    isVerified: this.isVerified,
    favoriteIds: this.favoriteIds || [],
    createdAt: this.createdAt,
    telegramChatId: { type: String, default: null },
 telegramLinkCode: { type: String, default: null },
  };
};

module.exports = mongoose.model('User', userSchema);