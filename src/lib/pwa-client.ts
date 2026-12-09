"use client";

/** Messages to the service worker (no-op when it isn't installed). */
export function postToServiceWorker(message: Record<string, unknown>) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((reg) => reg.active?.postMessage(message))
    .catch(() => {});
}

/**
 * Ask the browser to wake the service worker when connectivity returns
 * (Background Sync), so queued offline results sync even if the tab is closed.
 * Unsupported browsers silently fall back to the page's online/flush messages.
 */
export function registerOutboxSync() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((reg) => {
      const sync = (reg as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync;
      return sync?.register("rafeeq-outbox");
    })
    .catch(() => {});
}

export function isOfflineResponse(res: Response): boolean {
  return res.headers.get("x-rafeeq-offline") === "1";
}
