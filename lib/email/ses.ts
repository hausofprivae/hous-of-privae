import AWS from "aws-sdk";
import { renderCustomerOrderConfirmation, renderCustomerOrderStatus, type CustomerOrderStatus } from "./customer-order";
import { escapeHtml } from "./html";
import { statusLabel } from "@/lib/orders/status";

const FROM_EMAIL = "no-reply@hausofprivae.com";
const ADMIN_EMAIL = "privaecare@hausofprivae.com";

type OrderEmailItem = {
  productId?: string;
  variantId?: string;
  image?: string;
  name: string;
  quantity: number;
  size?: string | null;
  color?: string | null;
  variant?: string | null;
  unitPrice: number;
  isFullPrice?: boolean;
};

export type OrderEmailInput = {
  orderId: string;
  orderNumber: string;
  user: {
    name?: string;
    email: string;
    number?: string;
  };
  address: {
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  items: OrderEmailItem[];
  subtotalAmount: number;
  deliveryCharge: number;
  giftWrap?: boolean;
  giftWrapCharge?: number;
  giftWrapNote?: string;
  atelierNote?: string;
  discountAmount: number;
  loyaltyPointsRedeemed?: number;
  giftCardAmount?: number;
  giftCardSuffix?: string | null;
  cashAmount?: number;
  checkoutFingerprint?: string;
  circle?: { programVersion: 1; tierKey: import("../account/rules").CircleTierKey; multiplier: number; eligibleAmount: number; netEligibleAmount: number; normalPoints: number };
  totalAmountPaid: number;
  couponCode?: string | null;
};

type FormEmailInput = {
  requireDelivery?: boolean;
  type: string;
  title: string;
  fields: Record<string, string | number | null | undefined>;
  userEmail?: string | null;
  userSubject?: string;
  adminSubject?: string;
};

type BasicEmailContent = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

function sesClient(options: AWS.SES.ClientConfiguration = {}) {
  return new AWS.SES({
    accessKeyId: process.env.NEXT_PUBLIC_S3_ACCESS_KEY,
    secretAccessKey: process.env.NEXT_S3_SECRET_KEY,
    region: process.env.NEXT_PUBLIC_S3_REGION,
    ...options,
  });
}

function htmlFieldRows(fields: FormEmailInput["fields"]) {
  return Object.entries(fields)
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:10px 14px;border-bottom:1px solid #f2ece0;font-weight:bold;font-size:13px;width:35%;color:#5f5550;background-color:#fbf8f1;">${escapeHtml(label)}</td>
          <td style="padding:10px 14px;border-bottom:1px solid #f2ece0;font-size:13px;color:#241719;">${escapeHtml(String(value ?? "-"))}</td>
        </tr>`
    )
    .join("");
}

function textFields(fields: FormEmailInput["fields"]) {
  return Object.entries(fields)
    .map(([label, value]) => `${label}: ${value ?? "-"}`)
    .join("\n");
}

function orderLines(items: OrderEmailItem[]) {
  return items
    .map(
      (item) =>
        `${item.name} x ${item.quantity} (${item.size || "-"}, ${item.color || "-"}, ${item.variant || "stitched"}) - Rs. ${
          item.unitPrice * item.quantity
        }`
    )
    .join("\n");
}

function htmlOrderSummary(input: OrderEmailInput, title: string) {
  const itemRows = input.items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(item.name)}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;">${item.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(item.size || "-")}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(item.color || "-")}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(item.variant || "stitched")}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">Rs. ${item.unitPrice * item.quantity}</td>
        </tr>`
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;color:#241719;line-height:1.6;">
      <h2>${title}</h2>
      <p><strong>Order ID:</strong> ${escapeHtml(input.orderNumber)}</p>
      <p><strong>Customer:</strong> ${escapeHtml(input.user.name || "-")} (${escapeHtml(input.user.email)})</p>
      <p><strong>Phone:</strong> ${escapeHtml(input.user.number || "-")}</p>
      <p><strong>Ship To:</strong> ${[
        input.address.addressLine1,
        input.address.addressLine2,
        input.address.city,
        input.address.state,
        input.address.pincode,
      ]
        .filter(Boolean)
        .map(value => escapeHtml(value!))
        .join(", ")}</p>
      <table style="border-collapse:collapse;width:100%;margin-top:16px;">
        <thead>
          <tr>
            <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Item</th>
            <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Qty</th>
            <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Size</th>
            <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Color</th>
            <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Variant</th>
            <th style="text-align:right;padding:8px;border-bottom:1px solid #ddd;">Amount</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <p><strong>Subtotal:</strong> Rs. ${input.subtotalAmount}</p>
      <p><strong>Delivery:</strong> Rs. ${input.deliveryCharge}</p>
      ${input.giftWrap ? `<p><strong>Gift wrapping:</strong> Rs. ${input.giftWrapCharge ?? 0}</p>${input.giftWrapNote ? `<p><strong>Handwritten gift note:</strong><br><span style="white-space:pre-wrap;">${escapeHtml(input.giftWrapNote)}</span></p>` : ""}` : ""}
      <p><strong>Discount:</strong> Rs. ${input.discountAmount}${input.couponCode ? ` (${input.couponCode})` : ""}</p>
      ${input.loyaltyPointsRedeemed ? `<p><strong>Loyalty points used:</strong> ${input.loyaltyPointsRedeemed}</p>` : ""}
      ${input.giftCardAmount ? `<p><strong>Gift card •••• ${escapeHtml(input.giftCardSuffix || "")}:</strong> Rs. ${input.giftCardAmount}</p><p><strong>Paid via Razorpay:</strong> Rs. ${input.cashAmount ?? 0}</p>` : ""}
      ${input.circle?.normalPoints ? `<p><strong>Pending Circle Points:</strong> ${input.circle.normalPoints}. Available five days after delivery; valid for 24 months from then.</p>` : ""}
      <h3>Total: Rs. ${input.totalAmountPaid}</h3>
    </div>
  `;
}

function textOrderSummary(input: OrderEmailInput, title: string) {
  return `${title}

Order ID: ${input.orderNumber}
Customer: ${input.user.name || "-"} (${input.user.email})
Phone: ${input.user.number || "-"}
Ship To: ${[
    input.address.addressLine1,
    input.address.addressLine2,
    input.address.city,
    input.address.state,
    input.address.pincode,
  ]
    .filter(Boolean)
    .join(", ")}

Items:
${orderLines(input.items)}

Subtotal: Rs. ${input.subtotalAmount}
Delivery: Rs. ${input.deliveryCharge}
${input.giftWrap ? `Gift wrapping: Rs. ${input.giftWrapCharge ?? 0}\n${input.giftWrapNote ? `Handwritten gift note: ${input.giftWrapNote}\n` : ""}` : ""}Discount: Rs. ${input.discountAmount}${input.couponCode ? ` (${input.couponCode})` : ""}
${input.loyaltyPointsRedeemed ? `Loyalty points used: ${input.loyaltyPointsRedeemed}\n` : ""}${input.giftCardAmount ? `Gift card ending ${input.giftCardSuffix}: Rs. ${input.giftCardAmount}\nPaid via Razorpay: Rs. ${input.cashAmount ?? 0}\n` : ""}Total: Rs. ${input.totalAmountPaid}${input.circle?.normalPoints ? `\nPending Circle Points: ${input.circle.normalPoints}. Available five days after delivery; valid for 24 months from then.` : ""}`;
}

async function sendOrderEmail({ to, subject, text, html }: BasicEmailContent) {
  await sesClient({ maxRetries: 0, httpOptions: { connectTimeout: 1000, timeout: 2000 } })
    .sendEmail({
      Source: FROM_EMAIL,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: text, Charset: "UTF-8" },
          Html: { Data: html, Charset: "UTF-8" },
        },
      },
    })
    .promise();
}

async function sendBasicEmail(input: BasicEmailContent) {
  await sesClient()
    .sendEmail({
      Source: FROM_EMAIL,
      Destination: { ToAddresses: [input.to] },
      Message: {
        Subject: { Data: input.subject },
        Body: {
          Text: { Data: input.text },
          Html: { Data: input.html },
        },
      },
    })
    .promise();
}

export async function sendOrderConfirmationEmail(input: OrderEmailInput, recipient: "customer" | "admin") {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY) {
    throw new Error("SES credentials are missing. Order email must be retried.");
  }
  if (recipient === "customer") {
    await sendOrderEmail({
      to: input.user.email,
      subject: `Haus of Privae order confirmed - ${input.orderNumber}`,
      ...renderCustomerOrderConfirmation(input),
    });
    return;
  }

  const title = "New paid order received";
  await sendOrderEmail({
    to: ADMIN_EMAIL,
    subject: `New paid order - ${input.orderNumber}`,
    text: textOrderSummary(input, title),
    html: htmlOrderSummary(input, title),
  });
}

export async function sendFormNotificationEmails(input: FormEmailInput) {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY) {
    if (input.requireDelivery) throw new Error("Form email delivery is not configured.");
    console.warn("SES credentials are missing. Skipping form email.");
    return;
  }

  const adminHtml = `
    <div style="margin:0;padding:0;background-color:#f7f2ea;font-family:Arial,sans-serif;color:#241719;">
      <div style="max-width:640px;margin:0 auto;padding:32px 16px;">
        <div style="background-color:#8b6f3d;color:#fff;padding:24px 28px;text-align:center;">
          <p style="margin:0 0 6px;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#fff;">Atelier Notification</p>
          <h1 style="margin:0;font-family:Georgia,serif;font-size:24px;font-weight:400;line-height:1.2;">New Form Submission</h1>
        </div>

        <div style="background-color:#fff;padding:32px 28px;border:1px solid #eadfce;border-top:0;">
          <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">A new <strong>${escapeHtml(input.type)}</strong> request has been submitted. See the details below:</p>

          <table style="border-collapse:collapse;width:100%;margin-top:16px;border:1px solid #f2ece0;">
            <tbody>
              ${htmlFieldRows(input.fields)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const userHtml = `
    <div style="margin:0;padding:0;background-color:#f7f2ea;font-family:Arial,sans-serif;color:#241719;">
      <div style="max-width:640px;margin:0 auto;padding:32px 16px;">
        <div style="background-color:#282121;color:#fff;padding:28px 28px 22px;text-align:center;">
          <p style="margin:0 0 10px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#c7a968;">Haus of Privae</p>
          <h1 style="margin:0;font-family:Georgia,serif;font-size:26px;font-weight:400;line-height:1.2;">${escapeHtml(input.title)}</h1>
        </div>

        <div style="background-color:#fff;padding:32px 28px;border:1px solid #eadfce;border-top:0;">
          <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">
            ${
              input.type === "newsletter"
                ? "Thank you for subscribing to our newsletter! You have been successfully added to our list and will receive our updates and seasonal edits."
                : `Thank you for submitting your ${escapeHtml(input.type)} request. We have received your details and our team will get back to you shortly.`
            }
          </p>

          <p style="margin:24px 0 8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#8b6f3d;font-weight:bold;">Submission Details</p>
          <table style="border-collapse:collapse;width:100%;margin-top:8px;border:1px solid #f2ece0;">
            <tbody>
              ${htmlFieldRows(input.fields)}
            </tbody>
          </table>

          <div style="text-align:center;margin:32px 0 16px;">
            <a href="https://www.hausofprivae.com/product" style="display:inline-block;background-color:#282121;color:#fff;text-decoration:none;padding:13px 24px;font-size:11px;letter-spacing:2.4px;text-transform:uppercase;">Explore Collection</a>
          </div>

          <p style="margin:32px 0 0;font-size:12px;line-height:1.6;color:#6d625e;border-top:1px solid #eadfce;padding-top:16px;text-align:center;">
            Haus of Privae | Conscious Luxury
          </p>
        </div>
      </div>
    </div>
  `;

  const text = `${input.title}\n\nForm: ${input.type}\n${textFields(input.fields)}`;

  const sendEmail = (to: string, subject: string, htmlContent: string) =>
    sesClient()
      .sendEmail({
        Source: FROM_EMAIL,
        Destination: { ToAddresses: [to] },
        Message: {
          Subject: { Data: subject },
          Body: {
            Text: { Data: text },
            Html: { Data: htmlContent },
          },
        },
      })
      .promise();

  const deliveries = [
    sendEmail(
      ADMIN_EMAIL,
      input.adminSubject || `New ${input.type} submission - Haus of Privae`,
      adminHtml
    ),
  ];

  if (input.userEmail) {
    deliveries.push(
      sendEmail(
        input.userEmail,
        input.userSubject || `We received your ${input.type} request`,
        userHtml
      )
    );
  }

  await Promise.all(deliveries);
}

export async function sendNewsletterWelcomeEmail(email: string) {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY) {
    console.warn("SES credentials are missing. Skipping newsletter welcome email.");
    return;
  }

  const safeEmail = escapeHtml(email);
  const subject = "Welcome to The Privae Edit";
  const text = `Welcome to The Privae Edit

You are now on the Haus of Privae list.

Expect atelier stories, early access to new edits, and private notes from the Haus.

Explore the collection: https://www.hausofprivae.com/product

Haus of Privae`;

  const html = `
    <div style="margin:0;padding:0;background:#f7f2ea;font-family:Arial,sans-serif;color:#241719;">
      <div style="max-width:640px;margin:0 auto;padding:32px 16px;">
        <div style="background:#282121;color:#fff;padding:28px 28px 22px;text-align:center;">
          <p style="margin:0 0 10px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#c7a968;">The Privae Edit</p>
          <h1 style="margin:0;font-family:Georgia,serif;font-size:30px;font-weight:400;line-height:1.2;">Welcome to the Haus</h1>
        </div>

        <div style="background:#fff;padding:32px 28px;border:1px solid #eadfce;border-top:0;">
          <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">Thank you for joining Haus of Privae.</p>
          <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">You will receive atelier stories, early access to new edits, and private notes from the Haus. Thoughtful, occasional, never noisy.</p>

          <div style="text-align:center;margin:32px 0 16px;">
            <a href="https://www.hausofprivae.com/product" style="display:inline-block;background:#282121;color:#fff;text-decoration:none;padding:13px 24px;font-size:11px;letter-spacing:2.4px;text-transform:uppercase;">Explore Collection</a>
          </div>

          <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#6d625e;">This email was sent to ${safeEmail} because you subscribed on hausofprivae.com.</p>
        </div>
      </div>
    </div>
  `;

  await sendBasicEmail({
    to: email,
    subject,
    text,
    html,
  });
}

export async function sendOrderStatusEmail(input: CustomerOrderStatus & { email: string }) {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY) {
    throw new Error("SES credentials are missing. Order status email must be retried.");
  }
  const label = statusLabel(input.status);
  const subject = `Your Haus of Privae order is ${label.toLowerCase()} - ${input.orderNumber}`;
  const { html, text } = renderCustomerOrderStatus(input);
  try {
    await sesClient({ maxRetries: 2, httpOptions: { connectTimeout: 5000, timeout: 10000 } }).sendEmail({
      Source: FROM_EMAIL,
      Destination: { ToAddresses: [input.email] },
      Message: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: {
          Text: { Charset: "UTF-8", Data: text },
          Html: { Charset: "UTF-8", Data: html },
        },
      },
    }).promise();
  } catch (err) {
    console.error("SES sendOrderStatusEmail error:", err);
    throw err;
  }
}

export async function sendGiftCardEmail(input: {
  to: string; purchaser: boolean; senderName: string; recipientName: string;
  amountPaise: number; message: string; code: string;
}) {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY)
    throw new Error("SES credentials are missing. Gift card delivery must be retried.");
  const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(input.amountPaise / 100);
  const title = input.purchaser ? "Your Privae gift card is ready" : `${input.senderName} has sent you a Privae gift card`;
  const accountUrl = `${process.env.NEXT_PUBLIC_BASE_URL || "https://www.hausofprivae.com"}/profile#gift-cards`;
  const message = input.message ? `<p style="white-space:pre-wrap">${escapeHtml(input.message)}</p>` : "";
  await sendBasicEmail({
    to: input.to, subject: title,
    text: `${title}\nFor ${input.recipientName}\nValue: ${amount}\n${input.message}\nGift card code: ${input.code}\nClaim your card in your account: ${accountUrl}\nSign in and enter this code in Gift Cards or at checkout. The remaining balance stays on the card for future orders. Keep this code private; the first account to claim it owns the card.`,
    html: `<div style="background:#f8f5ef;padding:36px;font-family:Georgia,serif;color:#39292b"><p style="letter-spacing:4px;font-size:12px">HAUS OF PRIVAE</p><h1>${escapeHtml(title)}</h1><p>For ${escapeHtml(input.recipientName)}, from ${escapeHtml(input.senderName)}</p><h2 style="font-size:40px">${amount}</h2>${message}<p>Your gift card code</p><p style="font-family:monospace;font-size:18px;padding:18px;background:white">${escapeHtml(input.code)}</p><p><a href="${escapeHtml(accountUrl)}">Claim your gift card in your account</a></p><p>Sign in and enter the code in Gift Cards or at checkout. Any remaining balance stays on your card for future orders.</p><p>Keep the code private. The first account to claim it owns the card.</p></div>`,
  });
}

export async function sendBackInStockEmail(input: { email: string; productName: string; href: string; size: string }) {
  if (!process.env.NEXT_PUBLIC_S3_ACCESS_KEY || !process.env.NEXT_S3_SECRET_KEY) throw new Error("Stock alert delivery is not configured");
  await sendBasicEmail({ to: input.email, subject: `${input.productName} is back at Haus of Privae`, text: `The piece you were waiting for is available again: ${input.productName}${input.size ? ` · Size ${input.size}` : ''}. Explore it here: ${input.href}`, html: `<div style="font-family:Georgia,serif;color:#39292b;padding:32px;background:#f8f5ef"><p>HAUS OF PRIVAE</p><h1>Your piece is back</h1><p>${escapeHtml(input.productName)}${input.size ? ` · Size ${escapeHtml(input.size)}` : ''} is available again.</p><p><a href="${escapeHtml(input.href)}">Explore this piece</a></p><p>You received this message because you requested a back-in-stock alert.</p></div>` });
}
