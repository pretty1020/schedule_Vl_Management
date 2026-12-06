import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { proxyRedirect } from "@/lib/auth/permissions";

export const proxy = auth((request) => {
  const role = request.auth?.user?.role;
  const status = request.auth?.user?.status;
  const redirectTo = proxyRedirect({
    pathname: request.nextUrl.pathname,
    loggedIn: !!role && status === "ACTIVE",
    role,
  });
  if (!redirectTo) return NextResponse.next();
  return NextResponse.redirect(new URL(redirectTo, request.nextUrl));
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
