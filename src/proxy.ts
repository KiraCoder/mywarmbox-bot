import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, SESSION_COOKIE } from "./lib/auth";

/** Everything except webhooks, cron, login, privacy page and static files needs a login. */
export async function proxy(req: NextRequest) {
  if (await isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!api/webhooks|api/cron|api/poll|login|privacy|manifest.webmanifest|icons|apple-touch-icon.png|icon.png|favicon.ico|sw.js|_next/static|_next/image).*)",
  ],
};
