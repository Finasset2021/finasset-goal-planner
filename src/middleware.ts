import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

// Keeps every advisor page behind a valid login. Pages also re-check on the server.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/advisor/login") return NextResponse.next();
  const token = req.cookies.get("fgp_session")?.value;
  const secret = process.env.SESSION_SECRET;
  if (token && secret) {
    try {
      await jwtVerify(token, new TextEncoder().encode(secret));
      return NextResponse.next();
    } catch {}
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/advisor/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/advisor/:path*", "/api/advisor/:path*"] };
