// The look shared by every BH Padel email: the blue court with the logo, a white
// card, a short footer. Email apps drop stylesheets and modern layout, so it's
// tables with inline styles, and it still reads well with pictures blocked.

const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** The app's colors (src/client/index.css). */
const COLOR = { canvas: "#f5f6fa", navy: "#0f1d35", ink: "#1c2942", help: "#55607a", line: "#e4e8f1", royal: "#2f5bff", lime: "#d9fb45" };

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export const heading = (text: string): string =>
  `<h1 style="margin:0 0 8px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:800;letter-spacing:-0.5px;color:${COLOR.navy}">${escapeHtml(text)}</h1>`;

export const paragraph = (text: string): string =>
  `<p style="margin:0 0 20px;font-family:${FONT};font-size:16px;line-height:24px;color:${COLOR.ink}">${escapeHtml(text)}</p>`;

export const smallPrint = (text: string): string =>
  `<p style="margin:0;font-family:${FONT};font-size:14px;line-height:21px;color:${COLOR.help}">${escapeHtml(text)}</p>`;

/** The code, as one piece of text so a tap or double click copies all of it. */
export const codeBox = (code: string): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
<td align="center" bgcolor="${COLOR.lime}" style="background-color:${COLOR.lime};border-radius:16px;padding:22px 8px 22px 16px;font-family:${FONT};font-size:42px;line-height:48px;font-weight:800;letter-spacing:8px;color:${COLOR.navy}">${escapeHtml(code)}</td>
</tr></table>`;

/** What a night's email is about, as label and value rows. */
export const factList = (rows: [label: string, value: string][]): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">${rows
    .map(([label, value]) => {
      const cell = `padding:11px 0;border-top:1px solid ${COLOR.line};font-family:${FONT};font-size:15px;line-height:22px`;
      return `<tr><td width="72" valign="top" style="${cell};color:${COLOR.help}">${escapeHtml(label)}</td><td valign="top" style="${cell};font-weight:700;color:${COLOR.navy}">${escapeHtml(value)}</td></tr>`;
    })
    .join("")}</table>`;

export const button = (label: string, href: string): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
<td align="center" bgcolor="${COLOR.royal}" style="background-color:${COLOR.royal};border-radius:14px"><a href="${escapeHtml(href)}" style="display:block;padding:15px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a></td>
</tr></table>`;

/** Everything inside is centered: for a short email with one thing to do. */
export const centered = (html: string): string => `<div style="text-align:center">${html}</div>`;

export interface EmailPage {
  /** The app's public address, for the header picture and links. */
  appUrl: string;
  title: string;
  /** The line inboxes show next to the subject. */
  preview: string;
  /** Built from the pieces above, which escape their text. */
  body: string;
  /** A tall picture with the logo in it (public/), instead of the usual header. Height at 520 wide. */
  picture?: { file: string; height: number };
  /** Why this person got the email. */
  reason: string;
  /** With a link to the page where they choose what they get. */
  choose?: boolean;
}

export function emailPage({ appUrl, title, preview, body, picture, reason, choose }: EmailPage): string {
  const base = escapeHtml(appUrl.replace(/\/+$/, ""));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.canvas}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.canvas}" style="background-color:${COLOR.canvas}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px">
<tr><td bgcolor="${COLOR.royal}" style="background-color:${COLOR.royal};border-radius:20px 20px 0 0;overflow:hidden"><a href="${base}" style="text-decoration:none"><img src="${base}/${picture?.file ?? "email-header.png"}" width="520" alt="BH Padel" style="display:block;width:100%;height:auto;border:0;border-radius:20px 20px 0 0;font-family:${FONT};font-size:28px;line-height:${picture ? 120 : 80}px;font-weight:800;text-align:center;color:#ffffff"></a></td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${COLOR.line};border-top:0;border-radius:0 0 20px 20px;padding:32px 28px">
${body}
</td></tr>
<tr><td align="center" style="padding:20px 24px;font-family:${FONT};font-size:12px;line-height:19px;color:${COLOR.help}">${escapeHtml(reason)}<br><a href="${base}" style="color:${COLOR.help};font-weight:700;text-decoration:none">BH Padel</a> &middot; Miami &middot; <a href="${base}/privacy" style="color:${COLOR.help}">Privacy</a>${choose ? ` &middot; <a href="${base}/app/notifications" style="color:${COLOR.help}">Choose what we send you</a>` : ""}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
