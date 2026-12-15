import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { Resvg } from '@resvg/resvg-js';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { decryptSecret, encryptSecret, newId } from '../utils/crypto.js';

function getSettingsEncryptionKey(): string {
  return (process.env.SETTINGS_ENCRYPTION_KEY || env.jwtSecret).trim();
}

const KEY_SENDER_EMAIL = 'mail_sender_email';
const KEY_SENDER_APP_PASS = 'mail_sender_app_password';
const KEY_GOOGLE_CLIENT_ID = 'google_client_id';

const FACEBOOK_URL = 'https://www.facebook.com/share/1AHwX5E1ej/';
const ZALO_PHONE = '0932525650';
const ZALO_URL = `https://zalo.me/${ZALO_PHONE}`;

const FALLBACK_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="dfGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8B5CF6"/>
      <stop offset="100%" stop-color="#6366F1"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="18" fill="url(#dfGrad)"/>
  <rect x="14" y="18" width="36" height="32" rx="7" fill="#FFFFFF"/>
  <path d="M14 25C14 21.134 17.134 18 21 18H43C46.866 18 50 21.134 50 25V28H14V25Z" fill="#EDE9FE"/>
  <rect x="22" y="13" width="4" height="9" rx="2" fill="#FFFFFF"/>
  <rect x="38" y="13" width="4" height="9" rx="2" fill="#FFFFFF"/>
  <path d="M25 38L30 43L40 33" stroke="#7C3AED" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const FB_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="18" fill="#1877F2"/>
  <path d="M36.5 52V33.8H42.6L43.5 26.7H36.5V22.2C36.5 20.1 37.1 18.7 40 18.7H43.8V12.4C43.1 12.3 40.9 12.1 38.3 12.1C32.8 12.1 29.1 15.4 29.1 21.5V26.7H23V33.8H29.1V52H36.5Z" fill="#FFFFFF"/>
</svg>`;

const ZALO_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="18" fill="#0068FF"/>
  <path d="M32 13C20.4 13 11 20.8 11 30.5C11 35.8 13.8 40.6 18.3 43.8L16.2 51L23.9 47.4C26.4 48.1 29.2 48.5 32 48.5C43.6 48.5 53 40.7 53 30.5C53 20.8 43.6 13 32 13Z" fill="#FFFFFF"/>
  <path d="M23 23H41L25.5 39H41.5" stroke="#0068FF" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

let cachedLogoPng: Buffer | null = null;
let cachedFbIconPng: Buffer | null = null;
let cachedZaloIconPng: Buffer | null = null;

function renderSvgPng(svg: string, width: number): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
  });
  return Buffer.from(resvg.render().asPng());
}

function getLogoPngBuffer(): Buffer {
  if (cachedLogoPng) return cachedLogoPng;
  let svg = FALLBACK_LOGO_SVG;
  try {
    const candidate = path.resolve(process.cwd(), '../frontend/public/icon.svg');
    if (fs.existsSync(candidate)) {
      svg = fs.readFileSync(candidate, 'utf8');
    }
  } catch {
    // Use fallback SVG
  }
  cachedLogoPng = renderSvgPng(svg, 128);
  return cachedLogoPng;
}

function getFbIconPngBuffer(): Buffer {
  if (!cachedFbIconPng) cachedFbIconPng = renderSvgPng(FB_ICON_SVG, 72);
  return cachedFbIconPng;
}

function getZaloIconPngBuffer(): Buffer {
  if (!cachedZaloIconPng) cachedZaloIconPng = renderSvgPng(ZALO_ICON_SVG, 72);
  return cachedZaloIconPng;
}

async function readSystemSetting(key: string): Promise<string | null> {
  const db = getDb();
  const row = await db
    .prepare('SELECT setting_value FROM system_settings WHERE setting_key = ?')
    .get<{ setting_value: string }>(key);
  if (!row) return null;
  try {
    const val = JSON.parse(row.setting_value);
    return typeof val === 'string' ? val : null;
  } catch {
    return null;
  }
}

async function upsertSystemSetting(key: string, value: string, description: string, updatedBy?: string | null) {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const valJson = JSON.stringify(value);
  const existing = await db.prepare('SELECT id FROM system_settings WHERE setting_key = ?').get<{ id: string }>(key);
  if (existing) {
    await db
      .prepare('UPDATE system_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?')
      .run(valJson, updatedBy || null, nowIso, key);
  } else {
    await db
      .prepare(
        'INSERT INTO system_settings (id, setting_key, setting_value, description, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(newId(), key, valJson, description, updatedBy || null, nowIso);
  }
}

function normalizeGoogleClientId(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

export async function getMailConfig() {
  const [senderSetting, passSetting, googleSetting] = await Promise.all([
    readSystemSetting(KEY_SENDER_EMAIL),
    readSystemSetting(KEY_SENDER_APP_PASS),
    readSystemSetting(KEY_GOOGLE_CLIENT_ID),
  ]);

  const senderEmail = (senderSetting !== null ? senderSetting : env.smtpUser || '').trim();
  const rawAppPassword = (passSetting !== null ? decryptSecret(passSetting, getSettingsEncryptionKey()) : env.smtpPass || '').trim();
  const appPassword = rawAppPassword;
  const googleClientId = normalizeGoogleClientId(googleSetting !== null ? googleSetting : env.googleClientId || '');
  return { senderEmail, appPassword, googleClientId };
}

export async function getMailConfigPublic() {
  const { senderEmail, appPassword, googleClientId } = await getMailConfig();
  return {
    senderEmail,
    hasAppPassword: Boolean(appPassword),
    googleClientId,
  };
}

export async function updateMailConfig(params: {
  senderEmail: string;
  appPassword?: string;
  googleClientId?: string;
  updatedBy: string;
}) {
  await upsertSystemSetting(
    KEY_SENDER_EMAIL,
    params.senderEmail.trim().toLowerCase(),
    'Email người gửi mã xác nhận đăng ký và quên mật khẩu',
    params.updatedBy
  );
  if (typeof params.appPassword === 'string' && params.appPassword.trim()) {
    const cleaned = params.appPassword.trim().replace(/\s+/g, '');
    await upsertSystemSetting(
      KEY_SENDER_APP_PASS,
      encryptSecret(cleaned, getSettingsEncryptionKey()),
      'Mật khẩu ứng dụng Gmail SMTP (mã hóa AES-256-GCM)',
      params.updatedBy
    );
  }
  if (typeof params.googleClientId === 'string') {
    await upsertSystemSetting(
      KEY_GOOGLE_CLIENT_ID,
      normalizeGoogleClientId(params.googleClientId),
      'Google OAuth Client ID cho đăng nhập nhanh Google',
      params.updatedBy
    );
  }
}

export async function sendMail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachLogo?: boolean;
}): Promise<{ sent: boolean; senderEmail: string; error?: string }> {
  const { senderEmail, appPassword } = await getMailConfig();

  if (env.nodeEnv === 'test') {
    return { sent: false, senderEmail, error: 'Chế độ kiểm thử không gửi SMTP ra ngoài.' };
  }

  if (!senderEmail || !appPassword) {
    return {
      sent: false,
      senderEmail,
      error: senderEmail
        ? `Chưa cấu hình Mật khẩu ứng dụng Gmail cho ${senderEmail}.`
        : 'Chưa cấu hình Email gửi và Mật khẩu ứng dụng Gmail.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: senderEmail,
        pass: appPassword,
      },
    });

    const attachments =
      params.attachLogo === false
        ? []
        : [
            {
              filename: 'dailyflow-logo.png',
              content: getLogoPngBuffer(),
              cid: 'dailyflow-logo',
            },
            {
              filename: 'facebook-icon.png',
              content: getFbIconPngBuffer(),
              cid: 'dailyflow-fb',
            },
            {
              filename: 'zalo-icon.png',
              content: getZaloIconPngBuffer(),
              cid: 'dailyflow-zalo',
            },
          ];

    await transporter.sendMail({
      from: `"DailyFlow" <${senderEmail}>`,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
      attachments,
    });
    return { sent: true, senderEmail };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không thể kết nối máy chủ gửi mail SMTP.';
    console.error('[DailyFlow Mail Error]', msg);
    return {
      sent: false,
      senderEmail,
      error: msg,
    };
  }
}

function escHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CONTACT_FOOTER_HTML = `
  <div style="margin-top:20px;padding-top:16px;border-top:1px solid #E2E8F0;text-align:center;">
    <p style="margin:0 0 10px;font-size:12px;font-weight:700;color:#475569;">Liên hệ hỗ trợ</p>
    <table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
      <tr>
        <td style="padding:0 8px;">
          <a href="${FACEBOOK_URL}" target="_blank" rel="noopener noreferrer" title="Facebook" style="display:inline-block;text-decoration:none;">
            <img src="cid:dailyflow-fb" alt="Facebook" width="36" height="36" style="display:block;border-radius:10px;border:0;" />
          </a>
        </td>
        <td style="padding:0 8px;">
          <a href="${ZALO_URL}" target="_blank" rel="noopener noreferrer" title="Zalo" style="display:inline-block;text-decoration:none;">
            <img src="cid:dailyflow-zalo" alt="Zalo" width="36" height="36" style="display:block;border-radius:10px;border:0;" />
          </a>
        </td>
      </tr>
    </table>
  </div>
`;

const CONTACT_FOOTER_TEXT = `\n\nLiên hệ hỗ trợ DailyFlow:\n- Facebook: ${FACEBOOK_URL}\n- Zalo: ${ZALO_PHONE} (${ZALO_URL})`;

export function buildDailyFlowEmailHtml(params: { headingHtml?: string; bodyHtml: string }): string {
  return `
    <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 18px;background:#FFFFFF;color:#1E293B;">
      <div style="text-align:center;margin-bottom:18px;">
        <img src="cid:dailyflow-logo" alt="DailyFlow Logo" width="52" height="52" style="display:block;margin:0 auto;border-radius:14px;" />
        ${params.headingHtml || ''}
      </div>
      <div style="border:1px solid #CBD5E1;border-radius:12px;padding:24px;background:#FFFFFF;">
        ${params.bodyHtml}
        ${CONTACT_FOOTER_HTML}
      </div>
    </div>
  `;
}

export async function sendRegisterVerificationEmail(params: { to: string; code: string; fullName?: string }) {
  const rawName = (params.fullName || '').trim() || params.to.split('@')[0] || 'bạn';
  const displayName = escHtml(rawName);
  const spacedCode = escHtml(params.code.split('').join(' '));
  const html = buildDailyFlowEmailHtml({
    headingHtml: `
      <h2 style="margin:14px 0 0;font-size:21px;font-weight:500;color:#0F172A;">
        Vui lòng xác minh danh tính, <strong style="font-weight:700;">${displayName}</strong>
      </h2>
    `,
    bodyHtml: `
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Dưới đây là mã xác nhận tài khoản DailyFlow của bạn:
      </p>
      <div style="margin:16px 0 22px;text-align:center;">
        <span style="font-size:30px;font-weight:700;letter-spacing:4px;color:#0F172A;">${spacedCode}</span>
      </div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#334155;">
        Mã này có hiệu lực trong vòng <strong>1 phút</strong> và chỉ được sử dụng một lần.
      </p>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#334155;">
        <strong>Vui lòng không chia sẻ mã này với bất kỳ ai:</strong> chúng tôi sẽ không bao giờ hỏi mã này qua điện thoại hoặc email.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#334155;">
        Cảm ơn bạn,<br/>
        Đội ngũ DailyFlow
      </p>
    `,
  });
  const text = `Vui lòng xác minh danh tính, ${rawName}\nDưới đây là mã xác nhận tài khoản DailyFlow của bạn: ${params.code}\nMã này có hiệu lực trong vòng 1 phút và chỉ được sử dụng một lần.\nVui lòng không chia sẻ mã này với bất kỳ ai.\nCảm ơn bạn,\nĐội ngũ DailyFlow${CONTACT_FOOTER_TEXT}`;
  return sendMail({
    to: params.to,
    subject: '[DailyFlow] Mã xác nhận đăng ký tài khoản',
    html,
    text,
  });
}

export async function sendForgotPasswordEmail(params: { to: string; fullName?: string; resetUrl: string }) {
  const rawName = (params.fullName || '').trim() || 'bạn';
  const safeName = escHtml(rawName);
  const safeUrl = escHtml(params.resetUrl);
  const html = buildDailyFlowEmailHtml({
    headingHtml: `
      <h2 style="margin:14px 0 0;font-size:20px;font-weight:700;color:#0F172A;">
        Đặt lại mật khẩu DailyFlow
      </h2>
    `,
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#0F172A;">
        Xin chào <strong>${safeName}</strong>,
      </p>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
        Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.
      </p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Để thiết lập mật khẩu mới, vui lòng nhấn vào nút bên dưới:
      </p>
      <div style="margin:22px 0;text-align:center;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 28px;border-radius:10px;background:#6D28D9;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.4px;">
          ĐẶT LẠI MẬT KHẨU
        </a>
      </div>
      <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#0F172A;">Lưu ý:</p>
      <ul style="margin:0 0 16px;padding-left:18px;font-size:13px;line-height:1.7;color:#475569;">
        <li>Liên kết đặt lại mật khẩu chỉ có hiệu lực trong vòng 15 phút.</li>
        <li>Liên kết chỉ được sử dụng một lần.</li>
        <li>Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email. Tài khoản của bạn vẫn được giữ an toàn.</li>
      </ul>
      <p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#334155;">
        Cảm ơn bạn đã sử dụng dịch vụ của chúng tôi!
      </p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#334155;">
        Trân trọng,<br/>
        <strong>Đội ngũ hỗ trợ khách hàng DailyFlow</strong>
      </p>
    `,
  });
  const text = `Xin chào ${rawName},\n\nChúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.\nĐể thiết lập mật khẩu mới, vui lòng truy cập liên kết bên dưới:\n${params.resetUrl}\n\nLưu ý:\n- Liên kết đặt lại mật khẩu chỉ có hiệu lực trong vòng 15 phút.\n- Liên kết chỉ được sử dụng một lần.\n- Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email. Tài khoản của bạn vẫn được giữ an toàn.\n\nCảm ơn bạn đã sử dụng dịch vụ của chúng tôi!\n\nTrân trọng,\nĐội ngũ hỗ trợ khách hàng DailyFlow${CONTACT_FOOTER_TEXT}`;
  return sendMail({
    to: params.to,
    subject: 'DailyFlow – Đặt lại mật khẩu tài khoản',
    html,
    text,
  });
}
