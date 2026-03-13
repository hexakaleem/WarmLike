import { Resend } from 'resend';

let connectionSettings: any;

async function getCredentials() {
  // Prioritize environment variable if set directly
  if (process.env.RESEND_API_KEY) {
    return {
      apiKey: process.env.RESEND_API_KEY,
      fromEmail: process.env.RESEND_FROM_EMAIL || 'contact@warmlike.com'
    };
  }

  // Fallback to Replit Connector API
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? 'repl ' + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? 'depl ' + process.env.WEB_REPL_RENEWAL
      : null;

  if (xReplitToken && hostname) {
    try {
      connectionSettings = await fetch(
        'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=resend',
        {
          headers: {
            'Accept': 'application/json',
            'X_REPLIT_TOKEN': xReplitToken
          }
        }
      ).then(res => res.json()).then(data => data.items?.[0]);

      if (connectionSettings && connectionSettings.settings.api_key) {
        return {
          apiKey: connectionSettings.settings.api_key,
          fromEmail: connectionSettings.settings.from_email || 'contact@warmlike.com'
        };
      }
    } catch (e) {
      console.error('[Email] Failed to fetch Replit connector settings:', e);
    }
  }

  throw new Error('Resend API key not found in environment (RESEND_API_KEY) or Replit connectors');
}

async function getResendClient() {
  const { apiKey, fromEmail } = await getCredentials();
  return {
    client: new Resend(apiKey),
    fromEmail
  };
}

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

export async function sendEmail(options: SendEmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { client, fromEmail } = await getResendClient();

    const { data, error } = await client.emails.send({
      from: `WarmLike <${fromEmail}>`,
      to: Array.isArray(options.to) ? options.to : [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text,
      replyTo: options.replyTo || 'support@warmlike.com',
    });

    if (error) {
      console.error('[Email] Send error:', error);
      return { success: false, error: error.message };
    }

    console.log('[Email] Sent successfully:', data?.id);
    return { success: true, messageId: data?.id };
  } catch (err: any) {
    console.error('[Email] Error:', err);
    return { success: false, error: err.message };
  }
}

export async function sendVerificationEmail(to: string, verificationCode: string, userName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Verify Your Email - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #0d87f2 0%, #0066cc 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Verify Your Email Address</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Thanks for signing up for WarmLike! Please use the verification code below to complete your registration:
                  </p>
                  <div style="background-color: #f4f4f5; border-radius: 8px; padding: 24px; text-align: center; margin: 0 0 24px 0;">
                    <span style="font-size: 32px; font-weight: 700; letter-spacing: 4px; color: #0d87f2;">${verificationCode}</span>
                  </div>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    This code will expire in 15 minutes. If you didn't create an account with WarmLike, you can safely ignore this email.
                  </p>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    This email was sent by WarmLike. If you have questions, contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Verify Your Email Address

${userName ? `Hi ${userName},` : 'Hi there,'}

Thanks for signing up for WarmLike! Please use the verification code below to complete your registration:

${verificationCode}

This code will expire in 15 minutes. If you didn't create an account with WarmLike, you can safely ignore this email.

---
This email was sent by WarmLike. If you have questions, contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Verify Your Email - WarmLike',
    html,
    text,
  });
}

export async function sendPasswordResetEmail(to: string, resetLink: string, userName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Reset Your Password - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #0d87f2 0%, #0066cc 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Reset Your Password</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    We received a request to reset your password. Click the button below to create a new password:
                  </p>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="${resetLink}" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Reset Password</a>
                  </div>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    This link will expire in 1 hour. If you didn't request a password reset, you can safely ignore this email.
                  </p>
                  <p style="margin: 0 0 24px 0; color: #71717a; font-size: 12px; line-height: 1.6;">
                    If the button doesn't work, copy and paste this link into your browser:<br>
                    <a href="${resetLink}" style="color: #0d87f2; word-break: break-all;">${resetLink}</a>
                  </p>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    This email was sent by WarmLike. If you have questions, contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Reset Your Password

${userName ? `Hi ${userName},` : 'Hi there,'}

We received a request to reset your password. Click the link below to create a new password:

${resetLink}

This link will expire in 1 hour. If you didn't request a password reset, you can safely ignore this email.

---
This email was sent by WarmLike. If you have questions, contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Reset Your Password - WarmLike',
    html,
    text,
  });
}

export async function sendWelcomeEmail(to: string, userName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Welcome to WarmLike!</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #0d87f2 0%, #0066cc 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Welcome to WarmLike!</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Thank you for joining WarmLike! We're excited to help you grow your LinkedIn presence with organic engagement.
                  </p>
                  <p style="margin: 0 0 16px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    Here's what you can do next:
                  </p>
                  <ul style="margin: 0 0 24px 0; padding-left: 20px; color: #52525b; font-size: 14px; line-height: 1.8;">
                    <li>Connect your LinkedIn account or request a rented account</li>
                    <li>Create your first campaign targeting your ideal audience</li>
                    <li>Set up filters to react only to relevant content</li>
                    <li>Watch your organic reach grow!</li>
                  </ul>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/dashboard" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Go to Dashboard</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Need help? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Welcome to WarmLike!

${userName ? `Hi ${userName},` : 'Hi there,'}

Thank you for joining WarmLike! We're excited to help you grow your LinkedIn presence with organic engagement.

Here's what you can do next:
- Connect your LinkedIn account or request a rented account
- Create your first campaign targeting your ideal audience
- Set up filters to react only to relevant content
- Watch your organic reach grow!

Go to your dashboard: https://warmlike.com/dashboard

---
Need help? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Welcome to WarmLike!',
    html,
    text,
  });
}

export async function sendSubscriptionConfirmationEmail(to: string, planName: string, userName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Subscription Confirmed - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #0d87f2 0%, #0066cc 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Subscription Confirmed!</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Your subscription to the <strong>${planName}</strong> plan is now active. You're all set to start growing your LinkedIn presence!
                  </p>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #166534; font-size: 14px; font-weight: 500;">
                      Your plan: ${planName}
                    </p>
                  </div>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/dashboard" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Start Creating Campaigns</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Manage your subscription at any time from your account settings.
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Subscription Confirmed!

${userName ? `Hi ${userName},` : 'Hi there,'}

Your subscription to the ${planName} plan is now active. You're all set to start growing your LinkedIn presence!

Your plan: ${planName}

Start creating campaigns: https://warmlike.com/dashboard

---
Manage your subscription at any time from your account settings.
  `.trim();

  return sendEmail({
    to,
    subject: 'Subscription Confirmed - WarmLike',
    html,
    text,
  });
}

export async function sendPaymentFailedEmail(to: string, userName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Payment Failed - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Payment Failed</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    We were unable to process your payment. Your subscription has been paused, and your campaigns will not run until payment is resolved.
                  </p>
                  <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #991b1b; font-size: 14px;">
                      Please update your payment method to continue using WarmLike.
                    </p>
                  </div>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/subscription" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Update Payment Method</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Questions? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Payment Failed

${userName ? `Hi ${userName},` : 'Hi there,'}

We were unable to process your payment. Your subscription has been paused, and your campaigns will not run until payment is resolved.

Please update your payment method to continue using WarmLike.

Update your payment method: https://warmlike.com/subscription

---
Questions? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Payment Failed - Action Required - WarmLike',
    html,
    text,
  });
}

export async function sendRentedAccountApprovedEmail(to: string, userName?: string, campaignName?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Virtual Account Request Approved - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #0d87f2 0%, #0066cc 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Virtual Account Request Approved!</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Great news! Your request for a virtual rented account has been approved${campaignName ? ` for your campaign "${campaignName}"` : ''}.
                  </p>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0 0 12px 0; color: #166534; font-size: 14px; font-weight: 500;">
                      ✅ A virtual account has been assigned to you
                    </p>
                    <p style="margin: 0; color: #166534; font-size: 14px;">
                      You can now view it in your Accounts dashboard and start using it for campaigns.
                    </p>
                  </div>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    <strong>Next steps:</strong><br>
                    1. Go to your Accounts page to view the assigned account<br>
                    2. Complete the setup to link your company page<br>
                    3. Add the rented profile as Content Admin on your page<br>
                    4. Your campaign will activate once setup is complete
                  </p>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/accounts" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">View Your Accounts</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Need help? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Virtual Account Request Approved!

${userName ? `Hi ${userName},` : 'Hi there,'}

Great news! Your request for a virtual rented account has been approved${campaignName ? ` for your campaign "${campaignName}"` : ''}.

✅ A virtual account has been assigned to you

You can now view it in your Accounts dashboard and start using it for campaigns.

Next steps:
1. Go to your Accounts page to view the assigned account
2. Complete the setup to link your company page
3. Add the rented profile as Content Admin on your page
4. Your campaign will activate once setup is complete

View your accounts: https://warmlike.com/accounts

---
Need help? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Virtual Account Request Approved - WarmLike',
    html,
    text,
  });
}

export async function sendRentedAccountRejectedEmail(to: string, userName?: string, campaignName?: string, reason?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Virtual Account Request Update - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Virtual Account Request Not Approved</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Unfortunately, your request for a virtual rented account${campaignName ? ` for campaign "${campaignName}"` : ''} was not approved.
                  </p>
                  ${reason ? `
                  <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #991b1b; font-size: 14px;">
                      <strong>Reason:</strong> ${reason}
                    </p>
                  </div>
                  ` : ''}
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    You can submit a new request with updated information or contact our support team for assistance.
                  </p>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/accounts" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Submit New Request</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Questions? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Virtual Account Request Not Approved

${userName ? `Hi ${userName},` : 'Hi there,'}

Unfortunately, your request for a virtual rented account${campaignName ? ` for campaign "${campaignName}"` : ''} was not approved.
${reason ? `\nReason: ${reason}\n` : ''}
You can submit a new request with updated information or contact our support team for assistance.

Submit a new request: https://warmlike.com/accounts

---
Questions? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: 'Virtual Account Request Update - WarmLike',
    html,
    text,
  });
}

/**
 * ADMIN NOTIFICATIONS
 */

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'kaleemhassan321@gmail.com';

export async function sendAdminNewUserEmail(userName: string, userEmail: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <h1>New User Registered</h1>
    <p>A new user has joined WarmLike:</p>
    <ul>
      <li><strong>Username:</strong> ${userName}</li>
      <li><strong>Email:</strong> ${userEmail}</li>
    </ul>
  `;

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin] New User Registration: ${userName}`,
    html,
  });
}

export async function sendAdminNewCampaignEmail(userName: string, campaignName: string, accountSource: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <h1>New Campaign Created</h1>
    <p>User <strong>${userName}</strong> has created a new campaign:</p>
    <ul>
      <li><strong>Campaign Name:</strong> ${campaignName}</li>
      <li><strong>Account Source:</strong> ${accountSource}</li>
    </ul>
    <p><a href="https://warmlike.com/admin">View in Admin Panel</a></p>
  `;

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin] New Campaign: ${campaignName} by ${userName}`,
    html,
  });
}

export async function sendAdminRentedRequestEmail(userName: string, campaignName: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <h1>New Virtual Account Request</h1>
    <p>User <strong>${userName}</strong> is requesting a virtual account for campaign: <strong>${campaignName}</strong></p>
    <p><a href="https://warmlike.com/admin">Approve/Reject in Admin Panel</a></p>
  `;

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin] Virtual Account Request: ${userName}`,
    html,
  });
}

/**
 * Notify admin when a virtual account needs maintenance (auth issues)
 */
export async function sendAdminVirtualAccountMaintenanceEmail(
  accountName: string,
  accountId: string,
  reason: string,
  assignedUserId?: string
): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Virtual Account Maintenance Required</title>
    </head>
    <body style="margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f4f4f5;">
      <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 8px; padding: 32px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <h1 style="color: #dc2626; margin-bottom: 24px;">⚠️ Virtual Account Needs Attention</h1>
        
        <p style="font-size: 16px; color: #374151;">A virtual account in the pool requires re-authentication or maintenance.</p>
        
        <table style="width: 100%; margin: 24px 0; border-collapse: collapse;">
          <tr>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600; color: #374151;">Account Name</td>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">${accountName}</td>
          </tr>
          <tr>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600; color: #374151;">Account ID</td>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280; font-family: monospace;">${accountId}</td>
          </tr>
          <tr>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600; color: #374151;">Issue</td>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #dc2626;">${reason}</td>
          </tr>
          ${assignedUserId ? `
          <tr>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600; color: #374151;">Assigned User</td>
            <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">${assignedUserId}</td>
          </tr>
          ` : ''}
        </table>
        
        <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; margin: 24px 0; border-radius: 4px;">
          <p style="margin: 0; color: #92400e;">
            <strong>Action Required:</strong> The account status has been set to "maintenance" and any associated campaigns have been paused.
            Please re-authenticate this account in the admin panel.
          </p>
        </div>
        
        <a href="https://warmlike.com/admin" style="display: inline-block; background: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Go to Admin Panel
        </a>
      </div>
    </body>
    </html>
  `;

  const text = `
⚠️ Virtual Account Needs Attention

Account: ${accountName}
ID: ${accountId}
Issue: ${reason}
${assignedUserId ? `Assigned User: ${assignedUserId}` : ''}

Action Required: The account status has been set to "maintenance" and any associated campaigns have been paused.
Please re-authenticate this account in the admin panel.

https://warmlike.com/admin
  `.trim();

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[URGENT] Virtual Account Maintenance: ${accountName}`,
    html,
    text,
  });
}

/**
 * CAMPAIGN MODERATION EMAILS
 */

export async function sendAdminCampaignPendingEmail(userName: string, campaignName: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <h1>Campaign Pending Approval</h1>
    <p>User <strong>${userName}</strong> has submitted a campaign for moderation:</p>
    <ul>
      <li><strong>Campaign Name:</strong> ${campaignName}</li>
    </ul>
    <p><a href="https://warmlike.com/admin">Review in Admin Panel</a></p>
  `;

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin] Campaign Pending Approval: ${campaignName} by ${userName}`,
    html,
  });
}

export async function sendAdminChangeRequestEmail(userName: string, campaignName: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <h1>Campaign Change Request</h1>
    <p>User <strong>${userName}</strong> has submitted a change request for campaign:</p>
    <ul>
      <li><strong>Campaign Name:</strong> ${campaignName}</li>
    </ul>
    <p><a href="https://warmlike.com/admin">Review in Admin Panel</a></p>
  `;

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin] Change Request: ${campaignName} by ${userName}`,
    html,
  });
}

export async function sendCampaignApprovedEmail(to: string, userName: string, campaignName: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Campaign Approved - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #10b981 0%, #059669 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Campaign Approved!</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Great news! Your campaign <strong>"${campaignName}"</strong> has been approved and is now active.
                  </p>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #166534; font-size: 14px; font-weight: 500;">
                      ✅ Campaign is now live and running
                    </p>
                  </div>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/campaigns" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">View Campaign</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Need help? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Campaign Approved!

${userName ? `Hi ${userName},` : 'Hi there,'}

Great news! Your campaign "${campaignName}" has been approved and is now active.

✅ Campaign is now live and running

View your campaign: https://warmlike.com/campaigns

---
Need help? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: `Campaign Approved - ${campaignName}`,
    html,
    text,
  });
}

export async function sendCampaignRejectedEmail(to: string, userName: string, campaignName: string, reason?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Campaign Not Approved - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Campaign Not Approved</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Unfortunately, your campaign <strong>"${campaignName}"</strong> was not approved.
                  </p>
                  ${reason ? `
                  <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #991b1b; font-size: 14px;">
                      <strong>Reason:</strong> ${reason}
                    </p>
                  </div>
                  ` : ''}
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    You can edit your campaign and submit it again for approval, or contact our support team for assistance.
                  </p>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/campaigns" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">Edit Campaign</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Questions? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Campaign Not Approved

${userName ? `Hi ${userName},` : 'Hi there,'}

Unfortunately, your campaign "${campaignName}" was not approved.
${reason ? `\nReason: ${reason}\n` : ''}

You can edit your campaign and submit it again for approval, or contact our support team for assistance.

Edit your campaign: https://warmlike.com/campaigns

---
Questions? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: `Campaign Not Approved - ${campaignName}`,
    html,
    text,
  });
}

export async function sendChangeRequestApprovedEmail(to: string, userName: string, campaignName: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Change Request Approved - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #10b981 0%, #059669 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Change Request Approved!</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Your change request for campaign <strong>"${campaignName}"</strong> has been approved and the changes are now active.
                  </p>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #166534; font-size: 14px; font-weight: 500;">
                      ✅ Changes have been applied to your campaign
                    </p>
                  </div>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/campaigns" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">View Campaign</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Need help? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Change Request Approved!

${userName ? `Hi ${userName},` : 'Hi there,'}

Your change request for campaign "${campaignName}" has been approved and the changes are now active.

✅ Changes have been applied to your campaign

View your campaign: https://warmlike.com/campaigns

---
Need help? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: `Change Request Approved - ${campaignName}`,
    html,
    text,
  });
}

export async function sendChangeRequestRejectedEmail(to: string, userName: string, campaignName: string, reason?: string): Promise<{ success: boolean; error?: string }> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Change Request Not Approved - WarmLike</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f4f4f5;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
          <td>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <tr>
                <td style="padding: 32px 40px; text-align: center; background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">WarmLike</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 40px;">
                  <h2 style="margin: 0 0 16px 0; color: #18181b; font-size: 20px; font-weight: 600;">Change Request Not Approved</h2>
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 16px; line-height: 1.6;">
                    ${userName ? `Hi ${userName},` : 'Hi there,'}<br><br>
                    Unfortunately, your change request for campaign <strong>"${campaignName}"</strong> was not approved.
                  </p>
                  ${reason ? `
                  <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
                    <p style="margin: 0; color: #991b1b; font-size: 14px;">
                      <strong>Reason:</strong> ${reason}
                    </p>
                  </div>
                  ` : ''}
                  <p style="margin: 0 0 24px 0; color: #52525b; font-size: 14px; line-height: 1.6;">
                    Your campaign will continue running with its current settings. You can submit a new change request with different parameters, or contact our support team for assistance.
                  </p>
                  <div style="text-align: center; margin: 0 0 24px 0;">
                    <a href="https://warmlike.com/campaigns" style="display: inline-block; padding: 14px 32px; background-color: #0d87f2; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 6px; font-size: 16px;">View Campaign</a>
                  </div>
                  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
                  <p style="margin: 0; color: #a1a1aa; font-size: 12px; text-align: center;">
                    Questions? Contact us at support@warmlike.com
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const text = `
Change Request Not Approved

${userName ? `Hi ${userName},` : 'Hi there,'}

Unfortunately, your change request for campaign "${campaignName}" was not approved.
${reason ? `\nReason: ${reason}\n` : ''}

Your campaign will continue running with its current settings. You can submit a new change request with different parameters, or contact our support team for assistance.

View your campaign: https://warmlike.com/campaigns

---
Questions? Contact us at support@warmlike.com
  `.trim();

  return sendEmail({
    to,
    subject: `Change Request Not Approved - ${campaignName}`,
    html,
    text,
  });
}
