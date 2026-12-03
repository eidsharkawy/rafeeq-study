"use client";

/** Messages to the service worker (no-op when it isn't installed). */
export function postToServiceWorker(message: Record<string, unknown>) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((reg) => reg.active?.postMessage(message))
    .catch(() => {});
}

export function isOfflineResponse(res: Response): boolean {
  return res.headers.get("x-rafeeq-offline") === "1";
}
