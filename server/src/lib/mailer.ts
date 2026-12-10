import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Messages "sent" without SMTP (also read by the tests). */
export const outbox: Mail[] = [];

let transporter: Transporter | null = null;
const getTransporter = () => {
  if (!env.smtp.host) return null;
  transporter ??= nodemailer.createTransport({
    // pooled connection: newsletters send many messages in a row
    pool: true,
    maxConnections: 3,
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  return transporter;
};

export async function sendMail(mail: Mail) {
  const t = getTransporter();
  if (t) {
    await t.sendMail({ from: env.smtp.from, ...mail });
    return;
  }
  outbox.push(mail);
  if (outbox.length > 50) outbox.shift();
  if (env.nodeEnv !== 'test') console.log(`[mail:console] para ${mail.to} — ${mail.subject}\n${mail.text}\n`);
}

/** What the UI may show when SMTP is not configured (development only). */
export const preview = (mail: Mail) => (env.mailPreview ? { to: mail.to, subject: mail.subject, text: mail.text } : undefined);

/* ------------------------------------------------------------ templates */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOT_REQUESTED = 'Se você não pediu esta mensagem, pode ignorá-la com segurança.';
const layout = (title: string, body: string, footer = esc(NOT_REQUESTED)) => `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#05060A;font-family:Arial,sans-serif;color:#E6E9F2">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#53DDF5;margin:0 0 16px">SingularII</p>
<h1 style="font-size:22px;margin:0 0 16px;color:#F4F6FC">${esc(title)}</h1>${body}
<p style="font-size:12px;color:#8A90A6;margin-top:32px">${footer}</p></div></body></html>`;
const box = (v: string) => `<p style="font:600 26px/1.2 'Courier New',monospace;letter-spacing:.12em;background:#11131C;border:1px solid #262A3A;border-radius:12px;padding:16px;text-align:center;color:#F4F6FC">${esc(v)}</p>`;
const button = (href: string, label: string) => `<p><a href="${esc(href)}" style="display:inline-block;background:#6C8CFF;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${esc(label)}</a></p>`;

export function verificationMail(name: string, email: string, code: string): Mail {
  const link = `${env.appUrl}/verificar-email?email=${encodeURIComponent(email)}`;
  return {
    to: email,
    subject: `Seu código de verificação: ${code}`,
    text: `Olá, ${name}!\n\nUse o código abaixo para confirmar seu e-mail no SingularII:\n\n${code}\n\nEle vale por 30 minutos. Página de confirmação: ${link}`,
    html: layout('Confirme seu e-mail', `<p>Olá, ${esc(name)}! Use o código abaixo para confirmar seu e-mail. Ele vale por 30 minutos.</p>${box(code)}${button(link, 'Confirmar e-mail')}`),
  };
}

export function passwordResetMail(name: string, email: string, tempPassword: string, invited = false): Mail {
  const link = `${env.appUrl}/redefinir-senha?email=${encodeURIComponent(email)}`;
  const intro = invited
    ? 'Uma conta foi criada para você no SingularII. Para o primeiro acesso, use a senha temporária abaixo e escolha a sua senha.'
    : 'Recebemos um pedido para redefinir sua senha. Use a senha temporária abaixo na página de redefinição e escolha uma nova senha. Sua senha atual continua valendo até lá.';
  return {
    to: email,
    subject: invited ? 'Sua conta no SingularII' : 'Redefinição de senha do SingularII',
    text: `Olá, ${name}!\n\n${intro}\n\nSenha temporária: ${tempPassword}\n\nEla vale por 1 hora. Acesse: ${link}`,
    html: layout(invited ? 'Bem-vindo(a) ao SingularII' : 'Redefinir senha', `<p>Olá, ${esc(name)}! ${esc(intro)}</p>${box(tempPassword)}<p>A senha temporária vale por 1 hora.</p>${button(link, invited ? 'Criar minha senha' : 'Redefinir senha')}`),
  };
}

/* ------------------------------------------------------------ newsletter */
export interface NewsletterItem {
  kind: 'article' | 'news' | 'event';
  title: string;
  summary: string;
  url: string;
  meta?: string;
}

const KIND_LABEL = { article: 'Artigo', news: 'Notícia', event: 'Evento' } as const;
const NL = '\n';

export function newsletterWelcomeMail(email: string, unsubscribeUrl: string, site = 'SingularII'): Mail {
  return {
    to: email,
    subject: `Inscrição confirmada na newsletter do ${site}`,
    text: `Olá!

Sua inscrição na newsletter do ${site} está confirmada. Você vai receber artigos, notícias e eventos selecionados.

Para cancelar a inscrição: ${unsubscribeUrl}`,
    html: layout('Inscrição confirmada', `<p>Sua inscrição na newsletter do ${esc(site)} está confirmada. Você vai receber artigos, notícias e eventos selecionados.</p>`, `Não quer mais receber? <a href="${esc(unsubscribeUrl)}" style="color:#8A90A6">Cancelar inscrição</a>.`),
  };
}

export function newsletterMail(input: { to: string; subject: string; intro: string; items: NewsletterItem[]; unsubscribeUrl: string; site?: string }): Mail {
  const { to, subject, intro, items, unsubscribeUrl } = input;
  const site = input.site ?? 'SingularII';
  const text = [
    intro,
    '',
    ...items.map((i) => `${KIND_LABEL[i.kind]}: ${i.title}${i.meta ? ` (${i.meta})` : ''}
${i.summary}
${i.url}
`),
    `Você recebe este e-mail porque se inscreveu na newsletter do ${site}. Cancelar inscrição: ${unsubscribeUrl}`,
  ].join(NL);
  const cards = items
    .map((i) => `<div style="border:1px solid #262A3A;border-radius:12px;padding:16px;margin:0 0 12px;background:#0B0D14">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#53DDF5">${KIND_LABEL[i.kind]}${i.meta ? ` · ${esc(i.meta)}` : ''}</p>
<p style="margin:0 0 8px;font-size:17px;font-weight:600"><a href="${esc(i.url)}" style="color:#F4F6FC;text-decoration:none">${esc(i.title)}</a></p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#B4BAD0">${esc(i.summary)}</p></div>`)
    .join('');
  const introHtml = intro.split(/\n{2,}/).map((p) => `<p style="line-height:1.6">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return {
    to,
    subject,
    text,
    html: layout(subject, introHtml + cards, `Você recebe este e-mail porque se inscreveu na newsletter do ${esc(site)}. <a href="${esc(unsubscribeUrl)}" style="color:#8A90A6">Cancelar inscrição</a>.`),
  };
}
