import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      },
      tls: { rejectUnauthorized: false }
    });
  }
  return transporter;
}

export async function sendOTPEmail(email, otp, purpose = 'verify') {
  const subject = purpose === 'reset'
    ? 'FIXIT - Password Reset OTP'
    : 'FIXIT - Email Verification OTP';

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#f9fafb;padding:32px;border-radius:12px;">
      <div style="text-align:center;margin-bottom:24px;">
        <h1 style="color:#0d9488;font-size:28px;margin:0;">FIXIT</h1>
        <p style="color:#6b7280;font-size:13px;margin:4px 0 0;">Quick, Reliable Repairs Done Right At Home</p>
      </div>
      <div style="background:#fff;border-radius:8px;padding:24px;border:1px solid #e5e7eb;">
        <h2 style="color:#111827;font-size:18px;margin:0 0 12px;">${purpose === 'reset' ? 'Password Reset' : 'Verify Your Email'}</h2>
        <p style="color:#374151;font-size:14px;margin:0 0 20px;">
          ${purpose === 'reset'
            ? 'Use the OTP below to reset your password. It expires in 10 minutes.'
            : 'Use the OTP below to verify your email address. It expires in 10 minutes.'}
        </p>
        <div style="background:#f0fdfa;border:2px dashed #0d9488;border-radius:8px;padding:20px;text-align:center;margin:0 0 20px;">
          <span style="font-size:36px;font-weight:700;letter-spacing:8px;color:#0d9488;">${otp}</span>
        </div>
        <p style="color:#6b7280;font-size:12px;margin:0;">
          Do not share this OTP with anyone. FIXIT will never ask for your OTP.
        </p>
      </div>
      <p style="color:#9ca3af;font-size:11px;text-align:center;margin:16px 0 0;">
        &copy; ${new Date().getFullYear()} FIXIT Platform. All rights reserved.
      </p>
    </div>
  `;

  if (!process.env.SMTP_USER || process.env.SMTP_USER === 'your_gmail@gmail.com') {
    console.log(`[EMAIL] OTP for ${email}: ${otp} (SMTP not configured - dev mode)`);
    return { success: true, dev: true };
  }

  try {
    await getTransporter().sendMail({
      from: `"FIXIT Platform" <${process.env.SMTP_USER}>`,
      to: email,
      subject,
      html
    });
    return { success: true };
  } catch (err) {
    console.error('[EMAIL] Send failed:', err.message);
    console.log(`[EMAIL] OTP for ${email}: ${otp} (fallback log)`);
    return { success: false, error: err.message };
  }
}
