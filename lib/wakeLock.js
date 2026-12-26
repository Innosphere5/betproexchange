/**
 * Cross-browser Mobile Screen Wake Lock Controller
 *
 * Keeps mobile/desktop displays awake while viewing a live match:
 * 1. Primary: Native Screen Wake Lock API (`navigator.wakeLock.request('screen')`)
 *    - Supported on Android Chrome, Edge, Samsung Internet, Firefox, iOS Safari 16.4+.
 * 2. Fallback: Silent muted inline `<video>` driven by a 1fps 2x2 canvas stream
 *    - Covers older iOS Safari & embedded WebViews where `navigator.wakeLock` is unavailable or rejected.
 * 3. Automatically re-acquires on `visibilitychange` (visible), `focus`, and `pageshow`.
 * 4. Properly releases on disable/unmount to avoid battery drain.
 */

export const KEEP_DISPLAY_STORAGE_KEY = "bpx_keep_display_on";

export function readStoredKeepDisplayOn() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEEP_DISPLAY_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeStoredKeepDisplayOn(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEEP_DISPLAY_STORAGE_KEY, enabled ? "true" : "false");
  } catch {}
}

export function createWakeLockController({ onStateChange } = {}) {
  let desired = false;
  let sentinel = null;
  let fallbackVideo = null;
  let fallbackStream = null;
  let fallbackActive = false;
  let listenersAttached = false;
  let gestureUnlockAttached = false;
  let lastStatus = "idle"; // idle | active | pending | unavailable | error
  let activeMode = null; // 'native' | 'video' | null

  const emit = (status, mode = activeMode) => {
    lastStatus = status;
    activeMode = mode;
    if (typeof onStateChange === "function") {
      onStateChange({ active: status === "active", status, mode });
    }
  };

  const handleSentinelRelease = () => {
    sentinel = null;
    if (activeMode === "native") activeMode = null;
    if (!desired) {
      emit("idle", null);
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      // OS briefly dropped the lock — try to re-acquire silently
      void acquire();
    } else {
      emit("pending", null);
    }
  };

  const cleanupFallbackVideo = () => {
    fallbackActive = false;
    if (fallbackVideo) {
      try {
        fallbackVideo.pause();
        fallbackVideo.srcObject = null;
        if (fallbackVideo.parentNode) fallbackVideo.parentNode.removeChild(fallbackVideo);
      } catch {}
      fallbackVideo = null;
    }
    if (fallbackStream) {
      try {
        fallbackStream.getTracks().forEach((t) => t.stop());
      } catch {}
      fallbackStream = null;
    }
  };

  const tryVideoFallback = async () => {
    if (typeof window === "undefined" || typeof document === "undefined") return false;
    if (fallbackActive && fallbackVideo && !fallbackVideo.paused) return true;

    try {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, 2, 2);
      }
      if (typeof canvas.captureStream !== "function") {
        return false;
      }

      const stream = canvas.captureStream(1);
      const video = document.createElement("video");
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");
      video.setAttribute("muted", "");
      video.setAttribute("aria-hidden", "true");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.disableRemotePlayback = true;
      video.srcObject = stream;
      // Keep rendered (not display:none) so mobile Safari does not pause playback
      Object.assign(video.style, {
        position: "fixed",
        width: "1px",
        height: "1px",
        bottom: "0",
        left: "0",
        opacity: "0.001",
        pointerEvents: "none",
        zIndex: "-1",
      });

      document.body.appendChild(video);
      await video.play();

      // If user disabled while play() was resolving, clean up immediately
      if (!desired) {
        try {
          video.pause();
          video.srcObject = null;
          if (video.parentNode) video.parentNode.removeChild(video);
          stream.getTracks().forEach((t) => t.stop());
        } catch {}
        return false;
      }

      fallbackVideo = video;
      fallbackStream = stream;
      fallbackActive = true;
      return true;
    } catch {
      cleanupFallbackVideo();
      return false;
    }
  };

  const detachGestureUnlock = () => {
    if (!gestureUnlockAttached || typeof window === "undefined") return;
    gestureUnlockAttached = false;
    window.removeEventListener("touchstart", handleGestureUnlock, true);
    window.removeEventListener("pointerdown", handleGestureUnlock, true);
    window.removeEventListener("click", handleGestureUnlock, true);
  };

  function handleGestureUnlock() {
    detachGestureUnlock();
    if (desired && lastStatus !== "active") {
      void acquire();
    }
  }

  const attachGestureUnlock = () => {
    if (gestureUnlockAttached || typeof window === "undefined") return;
    gestureUnlockAttached = true;
    window.addEventListener("touchstart", handleGestureUnlock, { capture: true, passive: true, once: true });
    window.addEventListener("pointerdown", handleGestureUnlock, { capture: true, passive: true, once: true });
    window.addEventListener("click", handleGestureUnlock, { capture: true, passive: true, once: true });
  };

  const acquire = async () => {
    if (!desired) return false;
    if (typeof window === "undefined" || typeof document === "undefined") return false;
    if (document.visibilityState === "hidden") {
      emit("pending", null);
      return false;
    }

    // Already locked via native sentinel
    if (sentinel && !sentinel.released) {
      emit("active", "native");
      return true;
    }

    // 1. Primary: Native Screen Wake Lock API
    if (typeof navigator !== "undefined" && navigator.wakeLock && typeof navigator.wakeLock.request === "function") {
      try {
        const nextSentinel = await navigator.wakeLock.request("screen");
        if (!desired) {
          try {
            await nextSentinel.release();
          } catch {}
          return false;
        }
        cleanupFallbackVideo();
        sentinel = nextSentinel;
        sentinel.addEventListener("release", handleSentinelRelease, { once: true });
        detachGestureUnlock();
        emit("active", "native");
        return true;
      } catch (err) {
        // NotAllowedError commonly happens on reload before a user gesture or in Low Power Mode.
        // Fall through to video fallback; if that also requires a gesture, arm the unlock listener.
        const name = String(err?.name || "");
        const fallbackOk = await tryVideoFallback();
        if (fallbackOk) {
          detachGestureUnlock();
          emit("active", "video");
          return true;
        }
        if (name === "NotAllowedError") {
          attachGestureUnlock();
          emit("pending", null);
          return false;
        }
      }
    }

    // 2. Fallback: Muted inline canvas video stream (for older iOS Safari / embedded WebViews)
    const fallbackOk = await tryVideoFallback();
    if (fallbackOk) {
      detachGestureUnlock();
      emit("active", "video");
      return true;
    }

    // Could not activate now — wait for next user tap or report unavailable
    const hasNative = typeof navigator !== "undefined" && Boolean(navigator.wakeLock?.request);
    if (hasNative) {
      attachGestureUnlock();
      emit("pending", null);
    } else {
      emit("unavailable", null);
    }
    return false;
  };

  const releaseAll = async () => {
    detachGestureUnlock();
    if (sentinel) {
      const s = sentinel;
      sentinel = null;
      try {
        s.removeEventListener("release", handleSentinelRelease);
        if (!s.released) await s.release();
      } catch {}
    }
    cleanupFallbackVideo();
    emit("idle", null);
  };

  const handleVisibilityOrFocus = () => {
    if (!desired) return;
    if (document.visibilityState === "visible") {
      void acquire();
    }
  };

  const attachLifecycleListeners = () => {
    if (listenersAttached || typeof window === "undefined" || typeof document === "undefined") return;
    listenersAttached = true;
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("pageshow", handleVisibilityOrFocus);
  };

  const detachLifecycleListeners = () => {
    if (!listenersAttached || typeof window === "undefined" || typeof document === "undefined") return;
    listenersAttached = false;
    document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    window.removeEventListener("focus", handleVisibilityOrFocus);
    window.removeEventListener("pageshow", handleVisibilityOrFocus);
  };

  return {
    enable() {
      desired = true;
      attachLifecycleListeners();
      return acquire();
    },
    disable() {
      desired = false;
      detachLifecycleListeners();
      return releaseAll();
    },
    destroy() {
      desired = false;
      detachLifecycleListeners();
      return releaseAll();
    },
    getState() {
      return { active: lastStatus === "active", status: lastStatus, mode: activeMode };
    },
  };
}
