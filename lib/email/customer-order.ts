import {
  statusLabel,
  statusMessages,
  type EditableOrderStatus,
} from "@/lib/orders/status";
import { convertS3ToImageKit } from "@/src/hepler/convertS3toImagekit";
import { escapeHtml } from "./html";
import type { OrderEmailInput } from "./ses";
import type { ShipmentDetails } from "@/lib/orders/shipment";

type OrderItem = OrderEmailInput["items"][number];
type SummaryRow = [label: string, value: string];

export type CustomerOrderStatus = {
  orderId: string;
  orderNumber: string;
  name: string | null;
  status: EditableOrderStatus;
  items?: OrderItem[];
  destination?: string;
  shipment?: ShipmentDetails;
};

const brand = "Haus of Privaé";
const careEmail = "privaecare@hausofprivae.com";
const whatsAppUrl =
  "https://wa.me/917023117408?text=Hello%2C%20Privae%20Concierge!%20I%20would%20like%20assistance%20with%20an%20ensemble.";
const serif =
  "font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif";
const sans = "font-family:Montserrat,Arial,Helvetica,sans-serif";
const beige = "#F5F0E8";
const ivory = "#FFFCF6";
const maroon = "#4A1228";
const gold = "#A98C5F";
const body = "#6E5A4E";
const label = `${sans};font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#80643F`;
const bodyStyle = `${sans};font-size:12px;line-height:1.8;color:${body}`;
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const statusHeadlines: Record<EditableOrderStatus, string> = {
  stitching: "Your pieces are being stitched",
  dispatched: "Your order is on its way",
  delivered: "Your order has been delivered",
  returned: "Your order has been returned",
  cancelled: "Your order has been cancelled",
  processing: "Your order is being prepared",
  shipped: "Your order is on its way",
  out_for_delivery: "Your order is out for delivery",
};

function rule(width: number, padding: string) {
  return `<tr><td align="center" style="padding:${padding};">
    <table ${table} aria-hidden="true"><tr>
      <td width="${width}"><div style="border-top:1px solid ${gold};width:${width}px;"></div></td>
      <td style="padding:0 10px;color:${gold};font-size:10px;">&#9670;</td>
      <td width="${width}"><div style="border-top:1px solid ${gold};width:${width}px;"></div></td>
    </tr></table>
  </td></tr>`;
}

function productImage(source: OrderItem["image"]) {
  if (!source?.trim()) return;
  try {
    const path = convertS3ToImageKit(source.trim());
    const url = new URL(
      path.replace(/^\/(?!\/)/, ""),
      "https://ik.imagekit.io/hop/",
    );
    if (url.protocol !== "https:" || url.username || url.password) return;
    if (url.origin === "https://ik.imagekit.io") {
      const transform = url.searchParams.get("tr");
      url.searchParams.set(
        "tr",
        [transform, "w-240,q-80"].filter(Boolean).join(":"),
      );
    }
    return url.href;
  } catch {
    return;
  }
}

function itemDetails(item: OrderItem) {
  const variant = item.variant || "stitched";
  return [
    variant[0].toUpperCase() + variant.slice(1),
    item.size && `Size ${item.size.toUpperCase()}`,
    item.color,
    `Qty ${item.quantity}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function itemRow(item: OrderItem) {
  const image = productImage(item.image);
  const name = escapeHtml(item.name);
  return `<tr><td class="inset" style="padding:0 48px 28px;">
    <table ${table} width="100%" style="table-layout:fixed;"><tr>
      ${
        image
          ? `<td class="photo" width="140" valign="top" style="width:140px;">
        <img src="${escapeHtml(image)}" alt="${name}" class="product" width="120" style="display:block;width:120px;height:auto;border:1px solid ${gold};">
      </td>`
          : ""
      }
      <td valign="middle" style="overflow-wrap:anywhere;word-wrap:break-word;">
        <div style="${serif};font-size:18px;line-height:1.3;color:${maroon};">${name}</div>
        <div style="${bodyStyle};font-size:11px;padding-top:8px;">${escapeHtml(itemDetails(item))}</div>
        <div style="${serif};font-size:16px;color:#80643F;padding-top:8px;">${currency.format(item.unitPrice * item.quantity)}</div>
      </td>
    </tr></table>
  </td></tr>`;
}

function renderCustomerOrder(input: {
  orderNumber: string;
  title: string;
  message: string;
  status?: string;
  items?: OrderItem[];
  rows: SummaryRow[];
  action: string;
}) {
  const { orderNumber, title, message, status, items = [], rows, action } = input;
  const siteUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://www.hausofprivae.com"
  ).replace(/\/+$/, "");
  const orderUrl = `${siteUrl}/track/?orderid=${encodeURIComponent(orderNumber)}`;
  const reference = `Order ${orderNumber}${status ? ` · ${status}` : ""}`;
  const intro = "Payment and order details are available on your order page.";
  const ornament = `<span aria-hidden="true" style="font-size:14px;letter-spacing:8px;color:${gold};">&#10022; &#9670; &#10022;</span>`;
  const linkStyle = `color:${maroon};text-decoration:underline;`;
  const summary = rows
    .map(
      ([key, value]) => `
    <tr>
      <th scope="row" align="left" width="42%" style="padding:8px 12px 8px 0;border-bottom:1px solid #E7DCCA;font-weight:400;${label};">${escapeHtml(key)}</th>
      <td align="right" style="padding:8px 0;border-bottom:1px solid #E7DCCA;${serif};font-size:15px;color:${maroon};overflow-wrap:anywhere;word-wrap:break-word;">${escapeHtml(value).replace(/\r?\n/g, "<br>")}</td>
    </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;1,400&amp;family=Montserrat:wght@400;500&amp;display=swap" rel="stylesheet">
  <style>
    @media only screen and (max-width:620px) {
      .inset { padding-left:24px!important; padding-right:24px!important; }
      .headline { font-size:26px!important; }
      .wordmark { font-size:18px!important; letter-spacing:4px!important; }
      .photo { width:88px!important; }
      .product { width:72px!important; }
    }
  </style>
</head><body style="margin:0;padding:0;background-color:${beige};">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(title)}. ${escapeHtml(reference)}.</div>
  <table ${table} width="100%" bgcolor="${beige}"><tr><td align="center" style="padding:32px 12px;">
    <!--[if mso]><table ${table} width="600" align="center"><tr><td><![endif]-->
    <table ${table} width="100%" bgcolor="${ivory}" style="width:100%;max-width:600px;border:1px solid ${gold};">
      <tr><td style="padding:10px;">
        <table ${table} width="100%" style="border:1px solid #D5C2A6;">
          <tr><td align="center" style="padding:30px 0 0;">${ornament}</td></tr>
          <tr><td align="center" style="padding:20px 16px 10px;">
            <div class="wordmark" style="${serif};font-size:22px;letter-spacing:5px;color:${gold};text-transform:uppercase;">${brand}</div>
            <div style="${bodyStyle};font-size:9px;letter-spacing:4px;text-transform:uppercase;padding-top:6px;">Elevated Luxury Wear</div>
          </td></tr>
          ${rule(60, "18px 0 32px")}
          <tr><td align="center" class="inset" style="padding:0 48px;">
            <div style="${label};line-height:1.6;overflow-wrap:anywhere;word-wrap:break-word;">${escapeHtml(reference)}</div>
            <h1 class="headline" style="margin:0;padding:16px 0 18px;${serif};font-size:30px;font-weight:400;font-style:italic;color:${maroon};line-height:1.1;">${escapeHtml(title)}</h1>
            <p style="margin:0;${bodyStyle};overflow-wrap:anywhere;word-wrap:break-word;">${escapeHtml(message)}</p>
          </td></tr>
          ${rule(40, "36px 0 32px")}
          ${items.map(itemRow).join("")}
          <tr><td class="inset" style="padding:0 48px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">${summary}</table>
          </td></tr>
          <tr><td align="center" class="inset" style="padding:36px 48px;">
            <table ${table} align="center"><tr><td align="center" bgcolor="${maroon}">
              <a href="${escapeHtml(orderUrl)}" style="display:inline-block;border:1px solid ${maroon};padding:16px 32px;${sans};font-size:10px;letter-spacing:3px;text-transform:uppercase;color:${ivory};text-decoration:none;">${escapeHtml(action)}</a>
            </td></tr></table>
            <p style="margin:14px 0 0;${bodyStyle};font-size:11px;">${intro}</p>
          </td></tr>
          ${rule(40, "0 0 28px")}
          <tr><td align="center" style="padding:0 16px 24px;">
            <div style="${label};">At your service</div>
            <div style="${serif};font-size:15px;line-height:1.6;color:${maroon};padding-top:8px;">
              <a href="${whatsAppUrl}" style="${linkStyle}display:inline-block;">WhatsApp +91 70231 17408</a> &middot;
              <a href="mailto:${careEmail}" style="${linkStyle}display:inline-block;">${careEmail}</a>
            </div>
          </td></tr>
          <tr><td align="center" style="padding:0 0 30px;">${ornament}</td></tr>
        </table>
      </td></tr>
    </table>
    <table ${table} width="100%" style="width:100%;max-width:600px;"><tr>
      <td align="center" style="padding:24px;${bodyStyle};font-size:10px;">
        The Atelier, Jaipur, Rajasthan, India<br>
        <a href="${escapeHtml(siteUrl)}" style="${linkStyle}">hausofprivae.com</a> &middot;
        <a href="${escapeHtml(siteUrl)}/privacy/" style="${linkStyle}">Privacy</a>
      </td>
    </tr></table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table>
</body></html>`;
  const text = [
    title,
    reference,
    message,
    items
      .map(
        (item) =>
          `${item.name} · ${itemDetails(item)} · ${currency.format(item.unitPrice * item.quantity)}`,
      )
      .join("\n"),
    rows.map(([key, value]) => `${key}: ${value}`).join("\n"),
    `${action}: ${orderUrl}\n${intro}`,
    `At your service\nWhatsApp +91 70231 17408 · ${careEmail}`,
    `${brand} · The Atelier, Jaipur, Rajasthan, India\nPrivacy: ${siteUrl}/privacy/`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { html, text };
}

export function renderCustomerOrderConfirmation(input: OrderEmailInput) {
  const { orderNumber, user, address, items } = input;
  const name = user.name?.trim().split(/\s+/)[0];
  const destination = [
    user.name,
    address.addressLine1,
    address.addressLine2,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter(Boolean)
    .join(", ");
  const rows: SummaryRow[] = [];
  if (input.deliveryCharge || input.discountAmount || input.giftWrap)
    rows.push(["Subtotal", currency.format(input.subtotalAmount)]);
  if (input.deliveryCharge)
    rows.push(["Delivery", currency.format(input.deliveryCharge)]);
  if (input.giftWrap)
    rows.push(["Gift wrapping", currency.format(input.giftWrapCharge ?? 0)]);
  if (input.discountAmount)
    rows.push(["Discount", currency.format(input.discountAmount)]);
  if (input.giftCardAmount)
    rows.push(["Gift card applied", currency.format(input.giftCardAmount)]);
  if (input.giftCardAmount && input.cashAmount)
    rows.push(["Paid via Razorpay", currency.format(input.cashAmount)]);
  rows.push(["Total paid", currency.format(input.totalAmountPaid)]);
  rows.push(["Estimated dispatch", "10–12 business days"]);
  if (destination) rows.push(["Delivering to", destination]);
  if (input.giftWrap && input.giftWrapNote)
    rows.push(["Handwritten gift note", input.giftWrapNote]);

  return renderCustomerOrder({
    orderNumber,
    title: "Your order is confirmed",
    message: `${name ? `Thank you, ${name}.` : "Thank you for your order."} Our Jaipur atelier has received your order and will begin preparing it. We will write again once it is dispatched.`,
    items,
    rows,
    action: "View your order",
  });
}

export function renderCustomerOrderStatus(input: CustomerOrderStatus) {
  const status = statusLabel(input.status);
  const inTransit = ["dispatched", "shipped", "out_for_delivery"].includes(
    input.status,
  );
  const rows: SummaryRow[] = [];
  if (inTransit && input.shipment) {
    rows.push(
      ["Courier", input.shipment.courierName],
      ["Tracking number", input.shipment.trackingNumber],
      ["Expected delivery", new Date(`${input.shipment.expectedDeliveryDate}T00:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" })],
    );
  }
  if (!inTransit) rows.push(["Current status", status]);
  if (inTransit && input.destination)
    rows.push(["Delivering to", input.destination]);

  return renderCustomerOrder({
    orderNumber: input.orderNumber,
    title: statusHeadlines[input.status],
    message: ["dispatched", "shipped"].includes(input.status)
      ? "Your pieces have left our Jaipur atelier and are with our courier partner."
      : `Hello ${input.name?.trim().split(/\s+/)[0] || "there"}. ${statusMessages[input.status]}`,
    status,
    items: inTransit ? input.items : undefined,
    rows,
    action: inTransit ? "Track your order" : "View your order",
  });
}
