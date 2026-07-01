import nodemailer from "nodemailer";

import env from "@/config/env.js";

let transporter;

function getTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.MAIL_FROM) {
    throw { status: 500, message: "SMTP is not configured" };
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT),
      secure: Number(env.SMTP_PORT) === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  return transporter;
}

async function sendPasswordResetCode(email, code) {
  try {
    const mailer = getTransporter();

    await mailer.verify();
    console.log("SMTP OK");

    return await mailer.sendMail({
      from: env.MAIL_FROM,
      to: email,
      subject: "Mã xác nhận đặt lại mật khẩu",
      text: `Mã xác nhận đặt lại mật khẩu của bạn là: ${code}. Mã có hiệu lực trong 10 phút.`,
    });
  } catch (error) {
    console.error("SMTP ERROR:", error);
    throw { status: 500, message: error.message || "Send email failed" };
  }
}

export { sendPasswordResetCode };
