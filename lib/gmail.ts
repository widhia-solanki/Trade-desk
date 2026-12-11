import { randomUUID } from "node:crypto";
import { getSetting, putSetting } from "./db";

type Account = { email: string; refresh: string };
export async function googleToken(params: Record<string,string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({ ...params, client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "" })
  });
  if (!response.ok) throw new Error("Google OAuth request failed (" + response.status + ").");
  return await response.json() as { access_token: string; refresh_token?: string };
}
export async function connectGoogle(code: string, redirect: string) {
  const token = await googleToken({ code, redirect_uri: redirect, grant_type: "authorization_code" });
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: "Bearer " + token.access_token }, signal: AbortSignal.timeout(12000)
  });
  if (!profile.ok) throw new Error("Could not verify the sending account.");
  const { email, email_verified } = await profile.json();
  const old = getSetting<Account | null>("gmail", null);
  const refresh = token.refresh_token || (old?.email === email ? old?.refresh : "");
  if (!email_verified || !refresh) throw new Error("A verified Gmail account and offline access are required.");
  putSetting("gmail", { email, refresh } satisfies Account);
}
export async function sendingAccount() {
  const account = getSetting<Account | null>("gmail", null);
  if (!account) throw new Error("Connect your Gmail account before sending.");
  const token = await googleToken({ grant_type: "refresh_token", refresh_token: account.refresh });
  return { email: account.email, access: token.access_token };
}

const wrap = (data: Buffer) => (data.toString("base64").match(/.{1,76}/g) || []).join("\r\n");
export async function gmailSend(account: Awaited<ReturnType<typeof sendingAccount>>, to: string, subject: string, body: string, pdf: Buffer, filename: string) {
  const boundary = "trade-desk-" + randomUUID();
  const encodedSubject = Array.from(subject).reduce<string[]>((chunks, char) => {
    const last = chunks.at(-1) || "";
    if (Buffer.byteLength(last + char) > 42 || !chunks.length) chunks.push(char);
    else chunks[chunks.length - 1] += char;
    return chunks;
  }, []).map(chunk => "=?UTF-8?B?" + Buffer.from(chunk).toString("base64") + "?=").join("\r\n ");
  const mime = [
    "From: " + account.email, "To: " + to, "Subject: " + encodedSubject, "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"', "",
    "--" + boundary, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(Buffer.from(body)), "",
    "--" + boundary, "Content-Type: application/pdf", "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="' + filename.replace(/[^a-z0-9_.-]/gi, "_") + '"', "", wrap(pdf), "",
    "--" + boundary + "--", ""
  ].join("\r\n");
  try {
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", headers: { authorization: "Bearer " + account.access, "content-type": "application/json" },
      body: JSON.stringify({ raw: Buffer.from(mime).toString("base64url") }), signal: AbortSignal.timeout(20000)
    });
    if (response.ok) {
      const { id } = await response.json();
      return { result: "Sent", detail: "Accepted by Gmail" + (id ? " · " + id : "") };
    }
    return response.status >= 500 || response.status === 408
      ? { result: "Uncertain", detail: "Acceptance unknown · Gmail HTTP " + response.status }
      : { result: "Failed", detail: "Rejected by Gmail · HTTP " + response.status };
  } catch {
    return { result: "Uncertain", detail: "Connection interrupted. Check Gmail Sent before taking further action." };
  }
}
