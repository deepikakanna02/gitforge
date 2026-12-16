import nodemailer from 'nodemailer';
import { env } from '@config/env';
import { logger } from '@config/logger';

interface MailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

// Escape user-controlled values to prevent HTML injection in emails
const escapeHtml = (str: string): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

/** "deepika@example.com" -> "d***@example.com", for logs. */
export const maskEmail = (address: string): string => {
  const at = address.lastIndexOf('@');
  return at > 0 ? `${address[0]}***${address.slice(at)}` : '***';
};

const createTransporter = () => {
  if (env.NODE_ENV === 'test') {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  if (!env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_HOST) {
    logger.warn(
      '⚠️  SMTP credentials are not configured (SMTP_HOST/SMTP_USER/SMTP_PASS). ' +
      'Email sending will be silently skipped. Configure SMTP credentials to enable emails.'
    );
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: parseInt(env.SMTP_PORT),
    secure: parseInt(env.SMTP_PORT) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    // Give up quickly instead of hanging for minutes when the mail server can't be reached
    // (some hosts, such as Render's free plan, block the usual SMTP ports).
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
};

const transporter = createTransporter();

/** Returns whether the email went out. Never throws: a mail problem mustn't break sign-up. */
const sendMail = async (options: MailOptions): Promise<boolean> => {
  if (env.NODE_ENV !== 'test' && !env.smtpConfigured) {
    logger.debug(`Email skipped (SMTP not configured): ${options.subject} to ${options.to}`);
    return false;
  }

  try {
    await transporter.sendMail({
      from: `"${env.FROM_NAME}" <${env.FROM_EMAIL}>`,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });
    // The address is masked: production logs are kept at info level and should not hold personal data.
    logger.info(`Email sent to ${maskEmail(options.to)}: ${options.subject}`);
    return true;
  } catch (error) {
    logger.error('Email sending failed:', error);
    return false;
  }
};

const baseTemplate = (content: string): string => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>GitForge</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0d1117; color: #c9d1d9; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 40px auto; background: #161b22; border: 1px solid #30363d; border-radius: 8px; overflow: hidden; }
    .header { background: #21262d; padding: 24px 32px; border-bottom: 1px solid #30363d; }
    .logo { font-size: 24px; font-weight: 700; color: #58a6ff; letter-spacing: -0.5px; }
    .body { padding: 32px; }
    .footer { background: #161b22; padding: 24px 32px; border-top: 1px solid #30363d; font-size: 12px; color: #8b949e; text-align: center; }
    h2 { color: #f0f6fc; font-size: 20px; margin: 0 0 16px; }
    p { line-height: 1.6; color: #8b949e; margin: 0 0 16px; }
    .btn { display: inline-block; background: #238636; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: 600; font-size: 14px; margin: 16px 0; }
    .btn:hover { background: #2ea043; }
    .code-box { background: #0d1117; border: 1px solid #30363d; border-radius: 6px; padding: 16px; font-family: monospace; font-size: 18px; letter-spacing: 4px; color: #58a6ff; text-align: center; margin: 16px 0; }
    .warning { color: #f85149; font-size: 13px; }
    a { color: #58a6ff; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header"><span class="logo">⬡ GitForge</span></div>
    <div class="body">${content}</div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} GitForge. You're receiving this because you signed up for GitForge.</p>
      <p>If you didn't request this, please ignore this email.</p>
    </div>
  </div>
</body>
</html>`;

export const EmailService = {
  async sendVerificationEmail(to: string, username: string, token: string): Promise<boolean> {
    const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${token}`;
    // Local development: print the link so the flow can be finished without a working inbox.
    if (env.NODE_ENV === 'development') logger.info(`Email verification link for ${username}: ${verifyUrl}`);
    const safeUsername = escapeHtml(username);
    return sendMail({
      to,
      subject: 'Verify your GitForge email address',
      html: baseTemplate(`
        <h2>Welcome to GitForge, ${safeUsername}! 👋</h2>
        <p>Thanks for signing up. Please verify your email address to get started.</p>
        <a href="${verifyUrl}" class="btn">Verify Email Address</a>
        <p class="warning">This link expires in 24 hours. If you didn't create an account, you can safely ignore this email.</p>
      `),
    });
  },

  async sendPasswordResetEmail(to: string, username: string, token: string): Promise<void> {
    const resetUrl = `${env.CLIENT_URL}/reset-password?token=${token}`;
    const safeUsername = escapeHtml(username);
    await sendMail({
      to,
      subject: 'Reset your GitForge password',
      html: baseTemplate(`
        <h2>Reset your password</h2>
        <p>Hi ${safeUsername}, we received a request to reset your password.</p>
        <a href="${resetUrl}" class="btn">Reset Password</a>
        <p class="warning">This link expires in 1 hour. If you didn't request a password reset, please ignore this email and your password will remain unchanged.</p>
      `),
    });
  },

  async sendWelcomeEmail(to: string, username: string): Promise<void> {
    await sendMail({
      to,
      subject: 'Welcome to GitForge!',
      html: baseTemplate(`
        <h2>You're all set, ${username}! 🎉</h2>
        <p>Your GitForge account is verified and ready to go. Start by creating your first repository.</p>
        <a href="${env.CLIENT_URL}/new" class="btn">Create a Repository</a>
        <p>Need help? Check out our <a href="${env.CLIENT_URL}/docs">documentation</a>.</p>
      `),
    });
  },

  async sendFollowNotification(to: string, username: string, followerName: string): Promise<void> {
    await sendMail({
      to,
      subject: `${followerName} is now following you on GitForge`,
      html: baseTemplate(`
        <h2>${followerName} followed you</h2>
        <p>You have a new follower on GitForge.</p>
        <a href="${env.CLIENT_URL}/${followerName}" class="btn">View Profile</a>
      `),
    });
  },
};
