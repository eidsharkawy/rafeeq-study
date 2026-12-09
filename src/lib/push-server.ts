import crypto from "node:crypto";
import { getSetting, setSetting } from "./db";

/**
 * Real Web Push (RFC 8030/8291/8292) with no extra dependency.
 * VAPID keys are generated once on the server and stored in app_settings;
 * the private key is never returned by any API or printed.
 */

const b64u = (buf: Buffer) => buf.toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");

export interface VapidKeys { publicKey: string; privateJwk: crypto.JsonWebKey }

export function getOrCreateVapidKeys(): VapidKeys {
  const existing = getSetting("push_vapid_v1");
  if (existing) {
    try {
      const parsed = JSON.parse(existing) as VapidKeys;
      if (parsed.publicKey && parsed.privateJwk?.d) return parsed;
    } catch { /* regenerate below */ }
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }) as crypto.JsonWebKey;
  const raw = Buffer.concat([Buffer.from([4]), fromB64u(jwk.x!), fromB64u(jwk.y!)]);
  const keys: VapidKeys = {
    publicKey: b64u(raw),
    privateJwk: privateKey.export({ format: "jwk" }) as crypto.JsonWebKey,
  };
  setSetting("push_vapid_v1", JSON.stringify(keys));
  return keys;
}

function vapidJwt(endpoint: string, keys: VapidKeys): string {
  const aud = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64u(Buffer.from(JSON.stringify({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:parent@rafeeq.local",
  })));
  const signingInput = `${header}.${payload}`;
  const key = crypto.createPrivateKey({ key: keys.privateJwk, format: "jwk" });
  const sig = crypto.sign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
  return `${signingInput}.${b64u(sig)}`;
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const out: Buffer[] = []; let t = Buffer.alloc(0); let counter = 1;
  while (Buffer.concat(out).length < length) {
    t = crypto.createHmac("sha256", prk).update(Buffer.concat([t, info, Buffer.from([counter++])])).digest();
    out.push(t);
  }
  return Buffer.concat(out).subarray(0, length);
}
const hkdfExtract = (salt: Buffer, ikm: Buffer) =>
  crypto.createHmac("sha256", salt).update(ikm).digest();

/** RFC 8291 aes128gcm payload encryption. Exported for tests. */
export function encryptPushPayload(payload: string, p256dhB64u: string, authB64u: string): Buffer {
  const uaPublic = fromB64u(p256dhB64u);
  const authSecret = fromB64u(authB64u);
  const ecdh = crypto.createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const prk = hkdfExtract(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = hkdfExpand(prk, keyInfo, 32);
  const salt = crypto.randomBytes(16);
  const prk2 = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk2, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdfExpand(prk2, Buffer.from("Content-Encoding: nonce\0"), 12);
  const plaintext = Buffer.concat([Buffer.from(payload, "utf8"), Buffer.from([2])]);
  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  const header = Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic]);
  return Buffer.concat([header, ciphertext]);
}

export interface PushSubscriptionRow { endpoint: string; p256dh: string; auth: string }

export async function sendWebPush(
  sub: PushSubscriptionRow,
  payload: { title: string; body: string; url: string },
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number; gone: boolean }> {
  const keys = getOrCreateVapidKeys();
  const body = encryptPushPayload(JSON.stringify(payload), sub.p256dh, sub.auth);
  const res = await fetchImpl(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${vapidJwt(sub.endpoint, keys)}, k=${keys.publicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "normal",
    },
    body: new Uint8Array(body),
  });
  return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}
