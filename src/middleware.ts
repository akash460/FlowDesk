import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { getGlobalSecurityHeaders } from "@/lib/security/headers";
import { isDevAuthStubEnabled, isDevelopmentEnv } from "@/lib/env";

const isPublicRoute = createRouteMatcher([
  "/",
  "/login(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/s/(.*)",
  "/api/public/status(.*)",
  "/api/health",
  "/api/ready",
  "/api/auth/dev-accounts",
  "/api/auth/dev-login",
  "/api/auth/dev-logout",
]);

function attachSecurityHeaders(response: NextResponse): NextResponse {
  const isDev = isDevelopmentEnv();
  for (const header of getGlobalSecurityHeaders({ isDev })) {
    response.headers.set(header.key, header.value);
  }
  return response;
}

const clerkHandler = clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    const { userId } = await auth();
    if (!userId) {
      if (request.nextUrl.pathname.startsWith("/api/")) {
        return attachSecurityHeaders(
          NextResponse.json(
            {
              error: {
                code: "UNAUTHENTICATED",
                message: "Authentication required.",
              },
            },
            { status: 401 },
          ),
        );
      }
      const loginUrl = new URL("/login", request.url);
      return attachSecurityHeaders(NextResponse.redirect(loginUrl));
    }
  }
  return attachSecurityHeaders(NextResponse.next());
});

export default function middleware(request: NextRequest, event: unknown) {
  // Strictly dev-only path: env.ts throws at startup if DEV_AUTH_STUB=true outside development.
  // Route handlers & Server Components STILL enforce DB-backed requireStaff()/requireRole().
  let stubActive = false;
  try {
    stubActive = isDevAuthStubEnabled();
  } catch {
    stubActive = false;
  }

  if (stubActive) {
    return attachSecurityHeaders(NextResponse.next());
  }

  return clerkHandler(request, event as never);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
