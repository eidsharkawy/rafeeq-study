/* رفيق المذاكرة service worker.
 * - App shell + /_next/static: cache-first (hashed, immutable files).
 * - Page navigations: network-first, fall back to the cached page, then /offline.
 * - Study API GETs: network-first, cached ONLY in a per-user cache (rafeeq-api-<user>), and every
 *   other user's cache is deleted when the signed-in identity changes or on logout.
 * - /api/tts word audio: cache-first (bounded), also cleared on identity change / logout.
 * - Never touched: media streaming (/api/media), auth/OAuth, backups, book files, parent/admin
 *   APIs, Range requests, non-GET (except offline queueing of small progress POSTs — words,
 *   cards, quiz answers, practice, times-tables, KG — replayed only for the same user).
 * - Exam and daily-review-finish submissions are NOT queued: they award stars/XP and are not
 *   idempotent on the server, so replaying after a lost response could double-award.
 * Rules mirror src/lib/offline-sync-core.ts; a vitest drift check keeps them in sync.
 * Bump VERSION on every behaviour change so old shells are dropped on activate.
 */
const VERSION = "v8"; // google-play: precache icon path fix // offline lessons/cards/times-tables + outbox status + background sync // v7: queue exam submits + review finishes (server idempotency keys) // v8: activate drops stale pages + unversioned static cache so devices pick up new builds (app shell) without a manual cache clear
const SHELL_CACHE = `rafeeq-shell-${VERSION}`;
const STATIC_CACHE = "rafeeq-static";
const PAGES_CACHE = "rafeeq-pages";
const TTS_CACHE = "rafeeq-tts";
const API_PREFIX = "rafeeq-api-";
const META_CACHE = "rafeeq-meta";
const TTS_MAX = 300;
const PAGES_MAX = 60;
const API_MAX = 200;
const OUTBOX_MAX_ITEMS = 500;
const OUTBOX_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const OUTBOX_DEDUPE_WINDOW_MS = 10000;

const PRECACHE = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

const CACHEABLE_API = [
  /^\/api\/auth\/parent$/,
  /^\/api\/children$/,
  /^\/api\/practice$/,
  /^\/api\/folders$/,
  /^\/api\/folders\/[^/]+$/,
  /^\/api\/folders\/[^/]+\/summary$/,
  /^\/api\/words$/,
  /^\/api\/cards$/,
  /^\/api\/review$/,
  /^\/api\/plan\/today$/,
  /^\/api\/learn\/daily$/,
  /^\/api\/learn\/mistakes$/,
  /^\/api\/learn\/focus-review$/,
  /^\/api\/learn\/words-of-the-day$/,
  /^\/api\/times-tables$/,
  /^\/api\/quizzes\/mine$/,
  /^\/api\/finals-revision$/,
  /^\/api\/gamification$/,
  /^\/api\/settings$/,
  /^\/api\/kg$/,
  /^\/api\/kg\/[^/]+$/,
];
const QUEUEABLE_POST = [
  /^\/api\/words\/[^/]+\/progress$/,
  /^\/api\/cards\/[^/]+\/progress$/,
  /^\/api\/learn\/answer$/,
  /^\/api\/learn\/daily$/,
  /^\/api\/learn\/daily\/finish$/,
  /^\/api\/learn\/focus-review$/,
  /^\/api\/learn\/exam\/[^/]+$/,
  /^\/api\/practice$/,
  /^\/api\/times-tables$/,
  /^\/api\/kg\/[^/]+\/progress$/,
];
const NEVER = [
  /^\/api\/media/,
  /^\/api\/auth\/google/,
  /^\/api\/backup/,
  /^\/api\/ai\//,
  /^\/api\/pronunciation/,
  /^\/api\/books\//,
  /^\/api\/parent\//,
  /^\/api\/admin\//,
];
const OFFLINE_PAGES = [
  /^\/$/,
  /^\/review$/,
  /^\/daily-review$/,
  /^\/weak-words$/,
  /^\/mistakes$/,
  /^\/focus-review$/,
  /^\/finals-revision$/,
  /^\/levels$/,
  /^\/times-tables$/,
  /^\/times-tables\/[^/]+$/,
  /^\/folder\/[^/]+$/,
  /^\/play\/[^/]+\/[^/]+$/,
  /^\/kg(\/[^/]+)?$/,
];

function maxQueuedBodyBytes(pathname) {
  if (pathname === "/api/times-tables" || /^\/api\/learn\/exam\/[^/]+$/.test(pathname)) return 64000;
  if (pathname === "/api/learn/daily/finish" || pathname === "/api/learn/focus-review") return 16000;
  return 4000;
}

let currentUser = null; // hashed identity, restored from META_CACHE after a restart

async function hashKey(raw) {
  const data = new TextEncoder().encode(`rafeeq:${raw}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function loadUser() {
  if (currentUser !== null) return currentUser;
  try {
    const meta = await caches.open(META_CACHE);
    const res = await meta.match("/__rafeeq_user");
    currentUser = res ? await res.text() : "";
  } catch {
    currentUser = "";
  }
  return currentUser;
}

async function setUser(hashed) {
  const prev = await loadUser();
  currentUser = hashed;
  const meta = await caches.open(META_CACHE);
  await meta.put("/__rafeeq_user", new Response(hashed));
  if (prev !== hashed) {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => (k.startsWith(API_PREFIX) && k !== API_PREFIX + hashed) || (prev && k === TTS_CACHE) || (prev && k === PAGES_CACHE))
        .map((k) => caches.delete(k))
    );
    if (prev) await clearOutbox(prev, true);
  }
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("rafeeq-shell-") && k !== SHELL_CACHE).map((k) => caches.delete(k))
      );
      // v8: also drop cached pages and the unversioned static cache on
      // activation. Both can keep a device rendering an older build's
      // shell after a deploy (hashed assets simply refetch, and pages
      // re-cache on the next online visit), so a new SW version must
      // not inherit them.
      await Promise.all([caches.delete(PAGES_CACHE), caches.delete(STATIC_CACHE)]);
      // Pages/TTS are only cached for a signed-in user; if nobody is signed in
      // (e.g. leftovers from an older SW version), drop them.
      if (!(await loadUser())) {
        await Promise.all([caches.delete(PAGES_CACHE), caches.delete(TTS_CACHE)]);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "identity") {
    event.waitUntil(
      (async () => {
        const hashed = msg.key ? await hashKey(String(msg.key)) : "";
        await setUser(hashed);
        if (hashed) await flushOutbox(hashed);
      })()
    );
  } else if (msg.type === "logout") {
    event.waitUntil(setUser(""));
  } else if (msg.type === "flush") {
    event.waitUntil(loadUser().then((u) => (u ? flushOutbox(u) : undefined)));
  } else if (msg.type === "outbox-status") {
    const source = event.source;
    event.waitUntil(
      loadUser()
        .then((u) => (u ? outboxPending(u) : 0))
        .then((pending) => source && source.postMessage({ type: "outbox", pending }))
        .catch(() => {})
    );
  }
});

/* Background Sync (where supported): replay the outbox as soon as the browser is back online,
 * even if the app tab was closed. Browsers without it rely on the page's online/flush messages. */
self.addEventListener("sync", (event) => {
  if (event.tag === "rafeeq-outbox") {
    event.waitUntil(loadUser().then((u) => (u ? flushOutbox(u) : undefined)));
  }
});

function offlineJson(body, status = 503) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Rafeeq-Offline": "1" },
  });
}

function markOffline(res) {
  const headers = new Headers(res.headers);
  headers.set("X-Rafeeq-Offline", "1");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.headers.has("range")) return;
  if (NEVER.some((re) => re.test(url.pathname))) return;

  if (req.method === "POST" && QUEUEABLE_POST.some((re) => re.test(url.pathname))) {
    event.respondWith(postWithOutbox(req));
    return;
  }
  if (req.method !== "GET") return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req, STATIC_CACHE));
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(cacheFirst(req, SHELL_CACHE));
    return;
  }
  if (url.pathname === "/api/tts") {
    event.respondWith(ttsCacheFirst(req));
    return;
  }
  if (CACHEABLE_API.some((re) => re.test(url.pathname))) {
    event.respondWith(apiNetworkFirst(req));
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(navigationHandler(req, url));
  }
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") cache.put(req, res.clone());
  return res;
}

async function ttsCacheFirst(req) {
  const user = await loadUser();
  const cache = await caches.open(TTS_CACHE);
  const hit = user ? await cache.match(req) : undefined;
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (user && res.ok && (res.headers.get("content-type") || "").startsWith("audio/")) {
      await cache.put(req, res.clone());
      trim(TTS_CACHE, TTS_MAX);
    }
    return res;
  } catch {
    return offlineJson({ error: "offline" });
  }
}

async function apiNetworkFirst(req) {
  const user = await loadUser();
  try {
    const res = await fetch(req);
    if (user && res.ok && res.status === 200) {
      const cache = await caches.open(API_PREFIX + user);
      await cache.put(req, res.clone());
      trim(API_PREFIX + user, API_MAX);
    }
    return res;
  } catch {
    if (user) {
      const cache = await caches.open(API_PREFIX + user);
      const hit = await cache.match(req);
      if (hit) return markOffline(hit);
    }
    return offlineJson({ error: "أنت غير متصل بالإنترنت" });
  }
}

async function navigationHandler(req, url) {
  const user = await loadUser();
  const offlineAllowed = Boolean(user) && OFFLINE_PAGES.some((re) => re.test(url.pathname));
  try {
    const res = await fetch(req);
    if (offlineAllowed && res.ok && res.type === "basic") {
      const cache = await caches.open(PAGES_CACHE);
      await cache.put(url.pathname, res.clone());
      trim(PAGES_CACHE, PAGES_MAX);
    }
    return res;
  } catch {
    if (offlineAllowed) {
      const cache = await caches.open(PAGES_CACHE);
      const hit = await cache.match(url.pathname);
      if (hit) return hit;
    }
    const shell = await caches.open(SHELL_CACHE);
    return (await shell.match("/offline")) || new Response("Offline", { status: 503 });
  }
}

/* ---------- Offline outbox (IndexedDB) for progress / practice POSTs ---------- */
function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("rafeeq-outbox", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("q", { keyPath: "id", autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("q", mode);
    const out = fn(tx.objectStore("q"));
    tx.oncomplete = () => resolve(out && "result" in out ? out.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

async function outboxPending(user) {
  const items = (await withStore("readonly", (s) => s.getAll())) || [];
  return items.filter((it) => it.user === user && Date.now() - it.at <= OUTBOX_MAX_AGE_MS).length;
}

async function notifyOutbox(user) {
  try {
    const pending = await outboxPending(user);
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "outbox", pending });
  } catch {
    /* status banner is best-effort */
  }
}

async function postWithOutbox(req) {
  const pathname = new URL(req.url).pathname;
  const body = await req.clone().text();
  try {
    return await fetch(req);
  } catch {
    const user = await loadUser();
    if (!user || body.length > maxQueuedBodyBytes(pathname)) {
      return offlineJson({ error: "أنت غير متصل بالإنترنت" });
    }
    const items = ((await withStore("readonly", (s) => s.getAll())) || []).filter((it) => it.user === user);
    const now = Date.now();
    const duplicate = items.some(
      (it) => it.url === pathname && it.body === body && now - it.at <= OUTBOX_DEDUPE_WINDOW_MS
    );
    if (!duplicate && items.length < OUTBOX_MAX_ITEMS) {
      await withStore("readwrite", (s) => s.add({ user, url: pathname, body, at: now, attempts: 0 }));
    }
    // Even a duplicate/full queue answers 202: the answer is recorded (or already was),
    // and the banner shows how many results are still waiting to sync.
    notifyOutbox(user);
    return offlineJson({ queued: true, stars_earned: 0, offline: true }, 202);
  }
}

async function clearOutbox(user, onlyThatUser) {
  const items = (await withStore("readonly", (s) => s.getAll())) || [];
  await withStore("readwrite", (s) => {
    for (const it of items) if (!onlyThatUser || it.user === user) s.delete(it.id);
  });
}

let flushing = false;
async function flushOutbox(user) {
  if (flushing) return;
  flushing = true;
  try {
    const items = ((await withStore("readonly", (s) => s.getAll())) || []).sort(
      (a, b) => a.at - b.at || a.id - b.id
    );
    for (const it of items) {
      // Drop stale entries (older than 7 days) and entries that belong to someone else.
      if (it.user !== user || Date.now() - it.at > OUTBOX_MAX_AGE_MS) {
        await withStore("readwrite", (s) => s.delete(it.id));
        continue;
      }
      try {
        const res = await fetch(it.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: it.body,
          credentials: "same-origin",
        });
        if (res.status >= 200 && res.status < 300) {
          await withStore("readwrite", (s) => s.delete(it.id));
        } else if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
          // Session expired / rate limited / server trouble: keep this and the rest for later.
          await withStore("readwrite", (s) => s.put({ ...it, attempts: (it.attempts || 0) + 1 }));
          break;
        } else {
          // Other 4xx (gone/invalid): replaying will never succeed.
          await withStore("readwrite", (s) => s.delete(it.id));
        }
      } catch {
        break; // still offline
      }
    }
  } finally {
    flushing = false;
    notifyOutbox(user);
  }
}

/* Phase 5: local daily reminder — clicking it opens today's review. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/daily-review";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});

/* Web Push: daily review reminder + parent alerts (payload {title, body, url}). */
self.addEventListener("push", (event) => {
  let data = { title: "رفيق المذاكرة", body: "مراجعة النهارده جاهزة 📚", url: "/" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch (e) {
    try { data.body = event.data.text() || data.body; } catch (e2) {}
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      dir: "rtl",
      lang: "ar",
      data: { url: data.url || "/" },
    })
  );
});
