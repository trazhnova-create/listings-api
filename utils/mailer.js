const nodemailer = require('nodemailer');

function createTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendVerificationEmail(toEmail, code) {
    console.log(`[MAILER] Код подтверждения для ${toEmail}: ${code}`);

  const transporter = createTransporter();
  if (!transporter) return;

  await transporter.sendMail({
    from: `"Барахолка" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: 'Код подтверждения регистрации — Барахолка',
    text: `Ваш код подтверждения: ${code}. Он действителен 15 минут.`,
    html: `
      <div style="font-family: sans-serif; max-width: 460px; padding: 24px; border: 2px solid #c8102e; border-radius: 8px;">
        <h2 style="color: #c8102e; margin-top: 0;">◆ Барахолка ◆</h2>
        <p>Для завершения регистрации введите этот код на сайте:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #22201f; background: #faf7f1; padding: 12px 20px; text-align: center; border-radius: 6px;">
          ${code}
        </div>
        <p style="color: #7a7266; font-size: 13px; margin-bottom: 0;">Код действителен 15 минут.</p>
      </div>
    `,
  });
}

module.exports = { sendVerificationEmail };