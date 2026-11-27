import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "mwb_session";
const MAX_AGE = 60 * 60 * 24 * 90; // 90 days — stay logged in on the phone

const key = () => new TextEncoder().encode(process.env.SESSION_SECRET ?? "");

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  if (!token || !process.env.SESSION_SECRET) return false;
  try {
    await jwtVerify(token, key());
    return true;
  } catch {
    return false;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
};
