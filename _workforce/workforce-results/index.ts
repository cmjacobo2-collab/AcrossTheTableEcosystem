// ===== workforce-results — emails a visitor the results they asked for =====
// Called by acrossthetable.biz/workforce/ right after submit_workforce_results()
// saves the request. The page sends only the one-time token that function
// returned; everything in the email is read back from the database, so this
// function can't be used to send anything else, to anyone else, or twice.
//
// Deployed with "Verify JWT" OFF (the token is the check).
// Secrets used (already set for poc / assessment-notify): RESEND_API_KEY, EMAIL_FROM.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const env = (k: string, d = "") => (Deno.env.get(k) || d).trim();

const ORIGINS = ["https://acrossthetable.biz", "https://www.acrossthetable.biz"];
const SUBSTACK = "https://acrossthetablebiz.substack.com";
const SITE = "https://acrossthetable.biz";

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}
const json = (req: Request, b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]);
const p = (s: string) => `<p style="margin:0 0 13px;font-size:16px;line-height:1.6">${s}</p>`;
const btn = (label: string, href: string, gold = true) =>
  `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 10px 0;background:${gold ? "#E0A03A" : "#FFFFFF"};color:${gold ? "#1B1405" : "#083A66"};border:2px solid ${gold ? "#E0A03A" : "#083A66"};text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:10px;font-size:15px;font-family:Arial,Helvetica,sans-serif">${esc(label)}</a>`;

function shell(kicker: string, heading: string, body: string, footer: string) {
  return `<div style="margin:0;padding:24px 12px;background:#F3F5F8;font-family:Georgia,'Times New Roman',serif;color:#1C2633">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border-radius:14px;overflow:hidden">
<tr><td style="background:#083A66;padding:20px 28px;color:#FFFFFF;font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:bold;letter-spacing:.02em">Across the Table
<div style="font-size:12px;font-weight:normal;color:#E0A03A;letter-spacing:.12em;text-transform:uppercase;margin-top:4px">${esc(kicker)}</div></td></tr>
<tr><td style="padding:26px 28px 10px"><h1 style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.3;color:#083A66">${heading}</h1>${body}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #E6EAF0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.55;color:#6B7785">
Across the Table Business Consulting &middot; 101 N First Ave, Suite 2325-1495, Phoenix, AZ 85003 &middot; 480-582-4716<br>${footer}</td></tr>
</table></div>`;
}

type Section = { title: string; lines: string[] };

function resultsHtml(sections: Section[]) {
  return sections.map((s) =>
    `<h2 style="margin:18px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:17px;color:#137B8A">${esc(s.title)}</h2>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:15px">` +
    s.lines.map((l) => {
      const i = l.indexOf(": ");
      return i > 0 && i < 90
        ? `<tr><td style="padding:6px 8px 6px 0;border-bottom:1px solid #E6EAF0;vertical-align:top">${esc(l.slice(0, i))}</td><td style="padding:6px 0;border-bottom:1px solid #E6EAF0;text-align:right;white-space:nowrap;font-weight:bold;color:#083A66;vertical-align:top">${esc(l.slice(i + 2))}</td></tr>`
        : `<tr><td colspan="2" style="padding:6px 0;border-bottom:1px solid #E6EAF0">${esc(l)}</td></tr>`;
    }).join("") + `</table>`).join("");
}
const resultsText = (sections: Section[]) =>
  sections.map((s) => s.title.toUpperCase() + "\n" + s.lines.join("\n")).join("\n\n");

async function send(KEY: string, idem: string, msg: Record<string, unknown>) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + KEY, "Content-Type": "application/json", "Idempotency-Key": idem.slice(0, 250) },
    body: JSON.stringify(msg),
  });
  if (r.ok) return "";
  const detail = await r.text().catch(() => "");
  console.error("resend", r.status, detail.slice(0, 300));
  return `Resend ${r.status}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { ok: false, error: "POST only" }, 405);

  let token = "";
  try { token = String((await req.json()).token || ""); } catch { /* fall through */ }
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json(req, { ok: false, error: "Bad request" }, 400);

  // claim the request: only a fresh, unsent one, and only once
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: rows, error } = await db.from("workforce_leads")
    .update({ email_status: "sending" })
    .eq("token", token).eq("email_status", "pending").gte("created_at", since)
    .select("*");
  if (error) { console.error("claim", error.message); return json(req, { ok: false, error: "Try again" }, 500); }
  const x = rows && rows[0];
  if (!x) return json(req, { ok: false, error: "This request has already been sent or has expired." }, 404);

  const KEY = env("RESEND_API_KEY"), FROM = env("EMAIL_FROM");
  if (!KEY || !FROM) {
    await db.from("workforce_leads").update({ email_status: "failed", email_error: "Email is not set up" }).eq("id", x.id);
    return json(req, { ok: false, sent: false, ref: x.ref });
  }

  const sections: Section[] = (Array.isArray(x.results) ? x.results : []).map((s: Section) => ({
    title: String(s.title || ""), lines: Array.isArray(s.lines) ? s.lines.map(String) : [],
  }));
  const first = String(x.name || "").trim().split(/\s+/)[0];
  const newsletterUrl = `${SUBSTACK}/subscribe?email=${encodeURIComponent(x.email)}&utm_source=acrossthetable.biz&utm_medium=email&utm_campaign=workforce-results`;

  // 1. the visitor's results
  const vBody =
    p(`${first ? "Hi " + esc(first) + "," : "Hi,"} here are the results you asked for from the free Workforce Learning Center.`) +
    resultsHtml(sections) +
    `<p style="margin:16px 0 13px;font-size:13px;line-height:1.55;color:#6B7785">These are estimates to help you think, based on the numbers you typed in. They are not financial, legal or tax advice.</p>` +
    (x.wants_newsletter
      ? p(`<b>One more step for The Scaling Edge.</b> Our newsletter is run by Substack, so press the button below to finish joining — nothing is sent until you do.`) +
        btn("Finish joining The Scaling Edge", newsletterUrl)
      : "") +
    (x.wants_call
      ? p(`You asked Connie to get in touch about your results. She'll reach out${x.phone ? " at " + esc(x.phone) : ""} within two business days.`)
      : p(`Want a second set of eyes on these numbers? Just reply to this email, or call Connie at 480-582-4716.`)) +
    `<div style="margin:6px 0 4px">${btn("Back to the free tools", SITE + "/workforce/", !x.wants_newsletter)}${btn("Try JuntosHR Pro free for 14 days", SITE + "/pricing/juntoshr/", false)}</div>`;

  const vErr = await send(KEY, "wfr:" + x.ref + ":visitor", {
    from: `Connie at Across the Table <${FROM}>`,
    to: [x.email],
    reply_to: "info@acrossthetable.biz",
    subject: "Your workforce results from Across the Table",
    html: shell("Workforce Learning Center · Your results", "Your results", vBody,
      `You got this because you asked for your results at acrossthetable.biz/workforce/ (reference ${esc(x.ref)}). We won't email you again unless you join the newsletter or asked Connie to contact you. <a href="${SITE}/legal/privacy.html" style="color:#137B8A">Privacy policy</a>`),
    text: `Here are the results you asked for from the free Workforce Learning Center.\n\n${resultsText(sections)}\n\n` +
      "These are estimates based on the numbers you typed in, not financial, legal or tax advice.\n\n" +
      (x.wants_newsletter ? `Finish joining The Scaling Edge (run by Substack): ${newsletterUrl}\n\n` : "") +
      (x.wants_call ? "Connie will reach out within two business days.\n\n" : "Questions? Reply to this email or call 480-582-4716.\n\n") +
      `Free tools: ${SITE}/workforce/\nAcross the Table · 101 N First Ave, Suite 2325-1495, Phoenix, AZ 85003\nReference ${x.ref}`,
  });

  // 2. a note to Connie (same inbox the Proof of Concept and AI Assessment use)
  const { data: s } = await db.from("poc_settings").select("owner_email").eq("id", 1).maybeSingle();
  const owner = (s?.owner_email || "info@acrossthetable.biz").trim();
  const who = [x.name, x.business].filter(Boolean).join(" · ") || x.email;
  const flags = [x.wants_call ? "WANTS A CALL" : "", x.wants_newsletter ? "newsletter" : ""].filter(Boolean);
  const oBody =
    p(`<b>${esc(who)}</b> emailed themselves their Workforce Learning Center results.`) +
    p(`<b>Email:</b> <a href="mailto:${esc(x.email)}" style="color:#137B8A">${esc(x.email)}</a>` +
      (x.phone ? ` &nbsp;&middot;&nbsp; <b>Phone:</b> <a href="tel:${esc(x.phone.replace(/[^0-9+]/g, ""))}" style="color:#137B8A">${esc(x.phone)}</a>` : "")) +
    (x.wants_call ? p(`<b style="color:#A8323E">They asked you to contact them.</b> (Their email says you'll reach out within two business days.)`) : "") +
    (x.wants_newsletter ? p(`They ticked the newsletter box and got a link to finish joining on Substack.`) : "") +
    (vErr ? p(`<b style="color:#A8323E">Their copy did not send (${esc(vErr)}).</b> Reply to them by hand.`) : "") +
    resultsHtml(sections) +
    `<div style="margin:16px 0 4px">${btn("Open My Business Hub", SITE + "/#hub")}</div>`;
  const oErr = await send(KEY, "wfr:" + x.ref + ":owner", {
    from: `Across the Table <${FROM}>`,
    to: [owner],
    reply_to: x.email,
    subject: `Workforce results: ${who}${flags.length ? " (" + flags.join(", ") + ")" : ""}`,
    html: shell("Workforce Learning Center · New request", "Someone emailed their results", oBody,
      `Reference ${esc(x.ref)}. It's also in My Business Hub → Workforce results.`),
    text: `${who} emailed themselves their results.\nEmail: ${x.email}${x.phone ? "\nPhone: " + x.phone : ""}\n` +
      (x.wants_call ? "THEY ASKED YOU TO CONTACT THEM.\n" : "") + (vErr ? `Their copy did not send (${vErr}).\n` : "") +
      `\n${resultsText(sections)}\n\nReference ${x.ref}`,
  });
  if (oErr) console.error("owner note failed", x.ref, oErr);

  await db.from("workforce_leads").update({
    email_status: vErr ? "failed" : "sent", email_error: vErr || null,
  }).eq("id", x.id);
  return json(req, { ok: !vErr, sent: !vErr, ref: x.ref });
});
