import { describe, expect, it, vi } from "vitest";

vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn(() => ({ sendMail: vi.fn() })) },
}));
import nodemailer from "nodemailer";
import { smtpSender } from "./mail.ts";

const options = () => vi.mocked(nodemailer.createTransport).mock.lastCall![0] as object;

describe("smtpSender", () => {
  it("ohne Host oder Absender: kein Versand", () => {
    expect(smtpSender({})).toBeUndefined();
    expect(smtpSender({ SMTP_HOST: "mail" })).toBeUndefined();
  });

  it("erzwingt TLS: STARTTLS auf 587 (Standard), implizites TLS auf 465", () => {
    smtpSender({ SMTP_HOST: "mail", SMTP_FROM: "a@b.de" });
    expect(options()).toMatchObject({ port: 587, secure: false, requireTLS: true });
    smtpSender({ SMTP_HOST: "mail", SMTP_FROM: "a@b.de", SMTP_PORT: 465 });
    expect(options()).toMatchObject({ port: 465, secure: true, requireTLS: true });
  });
});
