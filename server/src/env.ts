const bool = (v: string | undefined) => v === '1' || v === 'true';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const smtpHost = process.env.SMTP_HOST || '';

export const env = {
  port: Number(process.env.PORT ?? 3333),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  nodeEnv,
  /** Folder where uploaded files are stored (a Docker volume in production). */
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  /** Largest accepted upload, in MB. */
  uploadMaxMb: Number(process.env.UPLOAD_MAX_MB ?? 200),
  /** Public address of the site, used in links sent by e-mail. */
  appUrl: (process.env.APP_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
  smtp: {
    host: smtpHost,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: bool(process.env.SMTP_SECURE),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.MAIL_FROM ?? 'SingularII <no-reply@singularii.ciencia>',
  },
  /** Block login until the e-mail is confirmed (turn on once SMTP works). */
  emailVerificationRequired: bool(process.env.EMAIL_VERIFICATION_REQUIRED),
  /**
   * Without SMTP, e-mails are only logged. In development the API can also
   * return the message so the UI shows it ("e-mail simulado"). Never in production.
   */
  mailPreview: !smtpHost && nodeEnv !== 'production' && bool(process.env.MAIL_PREVIEW),
};

if (env.nodeEnv === 'production' && env.jwtSecret === 'dev-secret-change-me') {
  console.warn('[singularii] JWT_SECRET não definido — defina uma chave forte em produção.');
}
if (!env.smtp.host) console.warn('[singularii] SMTP não configurado — e-mails serão apenas registrados no log.');
