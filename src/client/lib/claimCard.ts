import type { ClaimPlayer } from "../../shared/claim";

// The share card for the claim list, drawn in the browser: the leaders with their points.
// Chat apps show it about 330px wide, so nothing on it is smaller than 30px.

export const CARD_W = 1200;
export const CARD_H = 630;
const BLUE = "#2f5bff";
const NAVY = "#0f1d35";
const LIME = "#d9fb45";
const ROWS = 6;

const image = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${src}`));
    img.src = src;
  });

function fit(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && c.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export async function drawClaimCard(canvas: HTMLCanvasElement, players: ClaimPlayer[]): Promise<void> {
  await Promise.all(["900 90px Inter", "800 36px Inter", "600 34px Inter"].map((f) => document.fonts.load(f)));
  const icon = await image("/icon.svg");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const c = canvas.getContext("2d")!;
  const text = (t: string, x: number, y: number, font: string, color: string, spacing = 0, align: CanvasTextAlign = "left") => {
    c.font = `${font} Inter`;
    c.letterSpacing = `${spacing}px`;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    c.fillText(t, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
  };

  c.fillStyle = BLUE;
  c.fillRect(0, 0, CARD_W, CARD_H);

  // Logo
  box(56, 52, 347, 86, 43, "#fff");
  c.save();
  c.beginPath();
  c.roundRect(72, 64, 62, 62, 14);
  c.clip();
  c.drawImage(icon, 72, 64, 62, 62);
  c.restore();
  text("BH", 148, 110, "900 42px", NAVY, -1.3);
  c.save();
  c.translate(213, 76);
  c.scale(0.38, 0.38);
  c.lineWidth = 10;
  c.strokeStyle = BLUE;
  c.stroke(new Path2D("M50 10L84.64 70L15.36 70ZM50 90L15.36 30L84.64 30Z"));
  c.restore();
  text("Padel", 258, 110, "900 42px", BLUE, -1.3);

  text("Claim", 54, 300, "900 104px", "#fff", -4);
  text("your", 54, 402, "900 104px", "#fff", -4);
  text("profile", 54, 504, "900 104px", "#fff", -4);
  text("Your points are here", 58, 570, "600 36px", "#fff");

  // The board
  const x = 470;
  const w = CARD_W - x - 48;
  box(x, 52, w, CARD_H, 30, "#fff");
  const top = players.slice(0, ROWS);
  const rowH = 76;
  top.forEach((p, i) => {
    const y = 74 + i * rowH;
    const mid = y + rowH / 2;
    if (i === 0) box(x + 16, y + 4, w - 32, rowH - 8, 18, LIME);
    text(String(i + 1), x + 58, mid + 14, "900 38px", i === 0 ? NAVY : BLUE, 0, "center");
    c.font = "800 40px Inter";
    c.letterSpacing = "-1px";
    text(fit(c, p.name, 360), x + 98, mid + 14, "800 40px", NAVY, -1);
    text(String(p.points), x + w - 40, mid + 14, "900 42px", NAVY, -1, "right");
  });
  const more = players.length - top.length;
  if (more > 0) {
    text(`+${more} more player${more === 1 ? "" : "s"}`, x + w / 2, 74 + ROWS * rowH + 50, "800 38px", BLUE, -0.8, "center");
  }
}
