import { publicDemoEnabled } from "@/lib/public-demo";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectGoogle } from "@/lib/gmail";
export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ step: string }> }) {
  if (publicDemoEnabled()) return new Response("This public demo runs in your browser.", { status: 404 });
  const { step } = await context.params;
  const base = process.env.APP_URL;
  if (!base || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return new Response("Gmail OAuth is not configured.", { status: 503 });
  const callback = new URL("/api/gmail/callback", base).href;
  if (step === "connect") {
    const state = randomBytes(32).toString("hex");
    const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    google.search = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: callback, response_type: "code",
      scope: "openid email https://www.googleapis.com/auth/gmail.send", access_type: "offline", prompt: "consent", state
    }).toString();
    const response = NextResponse.redirect(google);
    response.cookies.set("trade_oauth", state, { httpOnly: true, sameSite: "lax", secure: callback.startsWith("https:"), maxAge: 600, path: "/api/gmail" });
    return response;
  }
  if (step !== "callback") return new Response("Unknown OAuth step.", { status: 404 });
  const redirect = new URL("/?view=Outreach&mode=live", base);
  const saved = request.cookies.get("trade_oauth")?.value || "";
  const state = request.nextUrl.searchParams.get("state") || "";
  const code = request.nextUrl.searchParams.get("code");
  try {
    if (!code || !saved || state.length !== saved.length || !timingSafeEqual(Buffer.from(saved), Buffer.from(state))) throw new Error("Gmail authorization expired or was declined.");
    await connectGoogle(code, callback);
    redirect.searchParams.set("gmail", "connected");
  } catch (error) { redirect.searchParams.set("gmail", error instanceof Error ? error.message : "Gmail connection failed."); }
  const response = NextResponse.redirect(redirect);
  response.cookies.set("trade_oauth", "", { maxAge: 0, path: "/api/gmail" });
  return response;
}
