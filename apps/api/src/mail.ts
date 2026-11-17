import nodemailer from "nodemailer";
import type { Env } from "@hysocial/config";

export type SendMail = (to: string, subject: string, text: string) => Promise<void>;
type SmtpEnv = Pick<Env, "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASS" | "SMTP_FROM">;

/** undefined, wenn SMTP nicht (vollständig) konfiguriert ist: dann gibt es keinen Passwort-Reset. */
export function smtpSender(env: SmtpEnv): SendMail | undefined {
  if (!env.SMTP_HOST || !env.SMTP_FROM) return undefined;
  const port = env.SMTP_PORT ?? 587;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465, // implizites TLS
    requireTLS: true, // sonst STARTTLS erzwingen: nie Zugangsdaten oder Reset-Links im Klartext

    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return async (to, subject, text) => {
    await transport.sendMail({ from: env.SMTP_FROM, to, subject, text });
  };
}
