import crypto from 'crypto';
import nodemailer from 'nodemailer';

const OTP_SECRET = (process.env.OTP_SECRET || 'gtech-admissions-otp-secret-change-me').trim();
const SMTP_HOST = (process.env.SMTP_HOST || 'smtp.hostinger.com').trim();
const SMTP_PORT = Number((process.env.SMTP_PORT || '465').trim());
const SMTP_USER = (process.env.SMTP_USER || 'admin@gtechadmissions.com').trim();
const SMTP_PASS = (process.env.SMTP_PASS || '').trim();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@gtechadmissions.com').trim();

function createTransporter() {
  if (!SMTP_PASS) {
    throw new Error('SMTP_PASS is not configured on the server.');
  }
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 999999));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDetailValue(val) {
  if (val === null || val === undefined || val === '') return 'Not Provided';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (Array.isArray(val)) return val.length ? val.join(', ') : 'None';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function signOtpPayload({ email, purpose, code, expiresAt }) {
  const payloadObj = {
    email: String(email).trim().toLowerCase(),
    purpose: String(purpose).trim().toLowerCase(),
    code: String(code).trim(),
    expiresAt: Number(expiresAt),
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', OTP_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyOtpToken({ token, email, purpose, code }) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'Missing or invalid OTP token.' };
  }
  const [encoded, providedSig] = token.split('.');
  if (!encoded || !providedSig) {
    return { valid: false, reason: 'Malformed OTP token.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', OTP_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid OTP signature.' };
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'Corrupted OTP token.' };
  }

  if (Date.now() > Number(data.expiresAt || 0)) {
    return { valid: false, reason: 'OTP has expired. Please request a new OTP.' };
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPurpose = String(purpose || '').trim().toLowerCase();
  const normalizedCode = String(code || '').trim();

  if (
    data.email !== normalizedEmail ||
    data.purpose !== normalizedPurpose ||
    data.code !== normalizedCode
  ) {
    return { valid: false, reason: 'Invalid OTP code.' };
  }

  return { valid: true };
}

function buildStyledNotificationHtml({ subject, text, details, eventType, recipientEmail }) {
  const cleanEvent = String(eventType || '').trim().toLowerCase();
  const isStudentSubmission = cleanEvent === 'application_submitted_university';
  const isRegistration = cleanEvent.includes('register');

  const badgeText = isStudentSubmission
    ? 'APPLICATION SUBMITTED TO UNIVERSITY'
    : isRegistration
      ? 'NEW REGISTRATION'
      : 'NEW APPLICATION';

  const accentColor = isStudentSubmission
    ? '#059669'
    : isRegistration
      ? '#0284c7'
      : '#4f46e5';

  const d = details && typeof details === 'object' ? details : {};
  const studentName = formatDetailValue(d.student_name || d.name || d.full_name || '');
  const gtechId = formatDetailValue(d.gtech_id || d.student_id || '');
  const phoneNumber = formatDetailValue(d.phone_number || d.phone || d.mobile || '');
  const universityOrExam = formatDetailValue(d.university_or_exam || d.uni || '');
  const marksApplied = formatDetailValue(d.marks_applied || d.jee_score || 'Not Provided');

  const hiddenKeys = new Set([
    'student_name',
    'name',
    'full_name',
    'gtech_id',
    'student_id',
    'phone_number',
    'phone',
    'mobile',
    'marks_applied',
    'jee_score',
  ]);
  if (isStudentSubmission && d.university_or_exam) {
    hiddenKeys.add('university_or_exam');
  }

  const extraEntries = Object.entries(d).filter(([k, v]) => {
    if (v === null || v === undefined || String(v).trim() === '') return false;
    return !hiddenKeys.has(k);
  });

  const extraRows = extraEntries
    .map(
      ([k, v]) => `
        <tr>
          <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: #475569; font-size: 12px; text-transform: uppercase; letter-spacing: 0.4px; width: 38%;">
            ${escapeHtml(String(k).replace(/_/g, ' '))}
          </td>
          <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-size: 13px; font-weight: 600;">
            ${escapeHtml(formatDetailValue(v))}
          </td>
        </tr>`
    )
    .join('');

  const footerText = isStudentSubmission
    ? `Confirmation sent to <strong>${escapeHtml(recipientEmail || '')}</strong> • <strong>Gtech Admissions</strong>`
    : `Automated notification from <strong>Gtech Admissions</strong> to <strong>${escapeHtml(ADMIN_EMAIL)}</strong>`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f1f5f9; padding: 28px 14px; margin: 0;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08);">
        <div style="background: linear-gradient(135deg, #0b2545 0%, ${accentColor} 60%, #0ea5e9 100%); padding: 24px 28px; color: #ffffff;">
          <span style="display: inline-block; background: rgba(255,255,255,0.18); padding: 4px 10px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;">
            ${escapeHtml(badgeText)} • GTECH ADMISSIONS
          </span>
          <h1 style="margin: 10px 0 4px; font-size: 20px; font-weight: 800; line-height: 1.3; color: #ffffff;">
            ${escapeHtml(subject)}
          </h1>
          <p style="margin: 0; font-size: 12px; color: rgba(255,255,255,0.88);">
            GreenTech Education Consultancy &amp; Services • ${isStudentSubmission ? 'Application Confirmation' : 'Admissions Alert'}
          </p>
        </div>

        <div style="padding: 24px 28px;">
          <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #334155; white-space: pre-line;">
            ${escapeHtml(text)}
          </p>

          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 14px; padding: 14px 16px; margin-bottom: 18px;">
            <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.7px; color: #0369a1; margin-bottom: 10px;">
              ${isStudentSubmission ? 'Submitted Application Summary' : 'Key Student Summary'}
            </div>
            <table style="width: 100%; border-collapse: collapse;">
              ${
                isStudentSubmission
                  ? `<tr>
                      <td style="padding: 6px 0; font-size: 13px; color: #64748b; font-weight: 600; width: 38%;">University / Exam</td>
                      <td style="padding: 6px 0; font-size: 14px; color: #047857; font-weight: 800;">${escapeHtml(universityOrExam)}</td>
                    </tr>`
                  : ''
              }
              <tr>
                <td style="padding: 6px 0; font-size: 13px; color: #64748b; font-weight: 600; width: 38%;">Student Name</td>
                <td style="padding: 6px 0; font-size: 14px; color: #0f172a; font-weight: 800;">${escapeHtml(studentName)}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; font-size: 13px; color: #64748b; font-weight: 600;">Gtech ID</td>
                <td style="padding: 6px 0; font-size: 14px; color: #4338ca; font-weight: 800; font-family: monospace;">${escapeHtml(gtechId)}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; font-size: 13px; color: #64748b; font-weight: 600;">Phone Number</td>
                <td style="padding: 6px 0; font-size: 14px; color: #0f172a; font-weight: 700;">${escapeHtml(phoneNumber)}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; font-size: 13px; color: #64748b; font-weight: 600;">Marks Applied</td>
                <td style="padding: 6px 0; font-size: 13px; color: #047857; font-weight: 700;">${escapeHtml(marksApplied)}</td>
              </tr>
            </table>
          </div>

          ${
            extraRows
              ? `<table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #ffffff;">
                  <tbody>${extraRows}</tbody>
                </table>`
              : ''
          }
        </div>

        <div style="background: #f8fafc; padding: 14px 28px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; text-align: center;">
          ${footerText}
        </div>
      </div>
    </div>
  `;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const body = req.body || {};
  const action = String(body.action || '').trim().toLowerCase();

  try {
    if (action === 'send-otp') {
      const email = String(body.email || '').trim().toLowerCase();
      const purpose = String(body.purpose || 'login').trim().toLowerCase();
      const gtechId = String(body.gtechId || '').trim();

      if (!email || !email.includes('@')) {
        return res.status(400).json({ message: 'Please enter a valid email address.' });
      }

      const code = generateSixDigitOtp();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const otpToken = signOtpPayload({ email, purpose, code, expiresAt });

      const transporter = createTransporter();
      const purposeLabel = purpose === 'register' ? 'Registration' : 'Login';

      await transporter.sendMail({
        from: `"Gtech Admissions" <${SMTP_USER}>`,
        to: email,
        subject: `Your Gtech Admissions ${purposeLabel} OTP: ${code}${gtechId ? ` (${gtechId})` : ''}`,
        text: `Your OTP for Gtech Admissions ${purposeLabel} is ${code}. It is valid for 10 minutes.`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #f1f5f9; padding: 24px 14px;">
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px rgba(15, 23, 42, 0.07);">
              <div style="background: linear-gradient(135deg, #0b2545 0%, #0284c7 60%, #16a34a 100%); padding: 22px 24px; color: #ffffff;">
                <div style="font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">
                  Gtech Admissions
                </div>
                <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 800;">
                  ${escapeHtml(purposeLabel)} Verification OTP
                </h2>
              </div>
              <div style="padding: 24px;">
                <p style="margin: 0 0 14px; color: #334155; font-size: 14px; line-height: 1.5;">
                  Use the 6-digit verification code below to complete your <strong>${escapeHtml(purposeLabel)}</strong>:
                </p>
                <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; text-align: center; padding: 16px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 14px; color: #0369a1;">
                  ${escapeHtml(code)}
                </div>
                ${
                  gtechId
                    ? `<p style="margin: 14px 0 0; font-size: 13px; color: #0f172a;">
                        <strong>Gtech ID:</strong> <span style="font-family: monospace; color: #4338ca; font-weight: 800;">${escapeHtml(gtechId)}</span>
                      </p>`
                    : ''
                }
                <p style="margin: 14px 0 0; color: #64748b; font-size: 12px;">
                  This code expires in 10 minutes. Do not share it with anyone.
                </p>
              </div>
            </div>
          </div>
        `,
      });

      return res.status(200).json({
        ok: true,
        sent: true,
        success: true,
        message: 'OTP sent successfully',
        otpToken,
      });
    }

    if (action === 'verify-otp') {
      const { email, purpose, code, token } = body;
      const check = verifyOtpToken({ token, email, purpose, code });

      if (!check.valid) {
        return res.status(400).json({
          ok: false,
          verified: false,
          success: false,
          message: check.reason,
        });
      }

      return res.status(200).json({
        ok: true,
        verified: true,
        success: true,
        message: 'OTP verified successfully',
      });
    }

    if (action === 'send-notification') {
      const eventType = String(body.eventType || '').trim().toLowerCase();
      const isAdminOnlyEvent =
        eventType === 'new_student_registered_admin' ||
        eventType === 'application_submitted_admin';

      const to = isAdminOnlyEvent
        ? ADMIN_EMAIL
        : String(body.to || ADMIN_EMAIL).trim();

      if (!to || !to.includes('@')) {
        return res.status(400).json({ message: 'Valid recipient email is required.' });
      }

      const subject = String(body.subject || 'Gtech Admissions Notification').trim();
      const text = String(body.text || '').trim();
      const details = body.details && typeof body.details === 'object' ? body.details : null;

      const transporter = createTransporter();

      const detailsLines = details
        ? '\n\nDetails:\n' +
          Object.entries(details)
            .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
            .map(([k, v]) => `- ${k}: ${formatDetailValue(v)}`)
            .join('\n')
        : '';

      await transporter.sendMail({
        from: `"Gtech Admissions" <${SMTP_USER}>`,
        to,
        subject,
        text: `${text}${detailsLines}`.trim(),
        html: buildStyledNotificationHtml({
          subject,
          text,
          details,
          eventType,
          recipientEmail: to,
        }),
      });

      return res.status(200).json({
        ok: true,
        sent: true,
        success: true,
        message: 'Notification sent successfully',
      });
    }

    return res.status(400).json({ message: 'Invalid action' });
  } catch (err) {
    console.error('api/mail error:', err);
    return res.status(500).json({
      message: err?.message || 'Internal mail server error',
    });
  }
}
