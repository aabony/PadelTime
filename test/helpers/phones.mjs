import { chromium } from "playwright";

// Phones for the end-to-end scripts: each person signed in, with a finished
// profile, in a browser of their own, against a running `wrangler dev`.
export const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
export const run = `${Date.now()}`.slice(-6);

export const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
  if (!pass) process.exitCode = 1;
};

export const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));

/** A phone nobody is signed in on. */
export async function newPhone(name = "guest") {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: "America/New_York" });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  return { ctx, page, api };
}

let phones = 0;
export async function signIn(name, email, level = 3) {
  const phone = await newPhone(name);
  const post = (path, data) => phone.ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
  await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { value } = await (await phone.ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
  await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
  const [firstName, lastName] = name.split(" ");
  const saved = await phone.api("PUT", "/me/profile", { firstName, lastName, phone: `+1512${run}${phones++}`, dob: "1990-05-04", gender: phones % 2 ? "woman" : "man", level });
  if (saved.status !== 200) throw new Error(`profile ${name}: ${JSON.stringify(saved.body)}`);
  return phone;
}
