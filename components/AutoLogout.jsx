"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { logout, getSession, getSessionRemainingMs } from "@/lib/auth";

export default function AutoLogout() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login") return;

    const enforceSessionExpiry = () => {
      const session = getSession();
      if (!session) {
        // Clear any lingering cookie/storage and redirect to /login if user was logged in or session expired
        const hasCookie = typeof document !== "undefined" && document.cookie.includes("user_session=");
        if (hasCookie || localStorage.getItem("user_session")) {
          logout();
        }
        return false;
      }
      const remainingMs = getSessionRemainingMs(session);
      if (remainingMs <= 0) {
        logout();
        return false;
      }
      return true;
    };

    if (!enforceSessionExpiry()) return;

    const session = getSession();
    const remainingMs = getSessionRemainingMs(session);

    // Exact 30-minute timer from login time (works whether user is active or away)
    const timeoutId = setTimeout(() => {
      logout();
    }, remainingMs);

    // Safety interval in case browser throttles long timeouts or system sleeps
    const intervalId = setInterval(() => {
      enforceSessionExpiry();
    }, 5000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible" || document.hasFocus()) {
        enforceSessionExpiry();
      }
    };

    const handleStorageChange = (e) => {
      if (e.key === "user_session" && !e.newValue) {
        logout();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [pathname]);

  return null;
}
