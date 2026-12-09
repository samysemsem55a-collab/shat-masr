import { Message } from '../types/chat';
import firebaseAppletConfig from '../../firebase-applet-config.json';

const ENC_PREFIX = 'enc:v1:';
const APP_CRYPTO_PEPPER = `${(firebaseAppletConfig as any)?.projectId || 'shatmasr-c7e60'}::${(firebaseAppletConfig as any)?.messagingSenderId || '586338448855'}::rtdb_e2e_v1`;

// In-memory LRU caches so decryption only runs once per (scopeId + ciphertext)
const derivedKeyCache = new Map<string, Promise<CryptoKey | null>>();
const plaintextCache = new Map<string, string>();
const MAX_PLAINTEXT_CACHE = 2500;

function rememberPlaintext(cacheKey: string, value: string): void {
  if (plaintextCache.size >= MAX_PLAINTEXT_CACHE) {
    const oldest = plaintextCache.keys().next().value;
    if (oldest) plaintextCache.delete(oldest);
  }
  plaintextCache.set(cacheKey, value);
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

async function getScopeAesKey(scopeId: string): Promise<CryptoKey | null> {
  const subtle = getSubtleCrypto();
  if (!subtle || !scopeId) return null;

  const existing = derivedKeyCache.get(scopeId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const encoder = new TextEncoder();
      const baseMaterial = await subtle.importKey(
        'raw',
        encoder.encode(`${APP_CRYPTO_PEPPER}::${scopeId}`),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
      );
      return await subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: encoder.encode(`shatmasr_salt:${scopeId}`),
          iterations: 1200,
          hash: 'SHA-256',
        },
        baseMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    } catch {
      return null;
    }
  })();

  derivedKeyCache.set(scopeId, promise);
  return promise;
}

export function isEncryptedPayload(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/**
 * Strips unsafe C0/C1 control characters and bounds string length safely
 * so payloads strictly comply with RTDB (4000) and Firestore (2500) validation rules.
 */
export function sanitizeTextPayload(input: unknown, maxLen: number = 1400): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Allows only safe HTTP(S), relative paths, or safe image/audio/video data URLs.
 * Rejects javascript:, vbscript:, data:text/html, or malformed protocols.
 */
export function sanitizeSafeMediaUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('/') ||
    lower.startsWith('data:image/') ||
    lower.startsWith('data:audio/') ||
    lower.startsWith('data:video/')
  ) {
    return trimmed;
  }
  return undefined;
}

/**
 * Removes sensitive PII fields before mirroring public user data into RTDB nodes.
 */
export function buildSafePublicRtdbProfile(user: Record<string, any>): Record<string, any> {
  const {
    email: _omitEmail,
    phoneNumber: _omitPhone,
    ...rest
  } = user as any;
  delete rest.passwordHash;
  delete rest.fcmTokens;
  return Object.fromEntries(
    Object.entries(rest).filter(([, v]) => v !== undefined)
  );
}

/**
 * Encrypts plaintext into "enc:v1:<iv_b64>:<cipher_b64>" via AES-256-GCM.
 * Bounded so encrypted string stays well within Firestore (2500) & RTDB (4000) rule limits.
 */
export async function encryptChatText(
  plaintext: string,
  scopeId: string
): Promise<string> {
  const cleaned = sanitizeTextPayload(plaintext, 1400);
  if (!cleaned) return '';
  if (isEncryptedPayload(cleaned)) return cleaned;

  const subtle = getSubtleCrypto();
  const key = await getScopeAesKey(scopeId);
  if (!subtle || !key || typeof globalThis.crypto?.getRandomValues !== 'function') {
    return cleaned;
  }

  try {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(cleaned);
    const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    const envelope = `${ENC_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(cipherBuf))}`;
    if (envelope.length > 2450) {
      return cleaned;
    }
    rememberPlaintext(`${scopeId}::${envelope}`, cleaned);
    return envelope;
  } catch {
    return cleaned;
  }
}

export function tryDecryptChatTextSync(
  value: string | undefined | null,
  scopeId: string
): string {
  if (typeof value !== 'string') return '';
  if (!isEncryptedPayload(value)) return value;
  const cached = plaintextCache.get(`${scopeId}::${value}`);
  return cached !== undefined ? cached : '';
}

export async function decryptChatText(
  value: string | undefined | null,
  scopeId: string
): Promise<string> {
  if (typeof value !== 'string') return '';
  if (!isEncryptedPayload(value)) return value;

  const cacheKey = `${scopeId}::${value}`;
  const cached = plaintextCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const subtle = getSubtleCrypto();
  const key = await getScopeAesKey(scopeId);
  if (!subtle || !key) return value;

  try {
    const body = value.slice(ENC_PREFIX.length);
    const sepIdx = body.indexOf(':');
    if (sepIdx <= 0) return value;
    const iv = fromBase64(body.slice(0, sepIdx));
    const cipherBytes = fromBase64(body.slice(sepIdx + 1));
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      new Uint8Array(cipherBytes)
    );
    const plain = new TextDecoder().decode(plainBuf);
    rememberPlaintext(cacheKey, plain);
    return plain;
  } catch {
    return value;
  }
}

export function applyCachedMessageDecryption(msg: Message, scopeId: string): Message {
  let next = msg;
  const rawContent = msg.content || msg.text || '';
  if (isEncryptedPayload(rawContent)) {
    const decoded = tryDecryptChatTextSync(rawContent, scopeId);
    if (decoded) {
      next = { ...next, content: decoded, text: decoded };
    } else {
      next = { ...next, content: '🔒 جاري فك التشفير...', text: '🔒 جاري فك التشفير...' };
    }
  }
  if (msg.replyTo && (isEncryptedPayload(msg.replyTo.content) || isEncryptedPayload(msg.replyTo.text))) {
    const replyRaw = msg.replyTo.content || msg.replyTo.text || '';
    const decodedReply = tryDecryptChatTextSync(replyRaw, scopeId);
    if (decodedReply) {
      next = {
        ...next,
        replyTo: {
          ...msg.replyTo,
          content: decodedReply,
          text: decodedReply,
        },
      };
    }
  }
  return next;
}

export async function decryptMessageList(
  messages: Message[],
  scopeId: string
): Promise<{ messages: Message[]; resolvedAny: boolean }> {
  let resolvedAny = false;
  const out = await Promise.all(
    messages.map(async (msg) => {
      let updated = msg;
      const rawContent = msg.content || msg.text || '';
      if (isEncryptedPayload(rawContent)) {
        const hadCached = plaintextCache.has(`${scopeId}::${rawContent}`);
        const decoded = await decryptChatText(rawContent, scopeId);
        if (decoded !== rawContent) {
          if (!hadCached) resolvedAny = true;
          updated = { ...updated, content: decoded, text: decoded };
        }
      }
      const replyRaw = msg.replyTo?.content || msg.replyTo?.text || '';
      if (msg.replyTo && isEncryptedPayload(replyRaw)) {
        const hadCachedReply = plaintextCache.has(`${scopeId}::${replyRaw}`);
        const decodedReply = await decryptChatText(replyRaw, scopeId);
        if (decodedReply !== replyRaw) {
          if (!hadCachedReply) resolvedAny = true;
          updated = {
            ...updated,
            replyTo: {
              ...msg.replyTo,
              content: decodedReply,
              text: decodedReply,
            },
          };
        }
      }
      return updated;
    })
  );
  return { messages: out, resolvedAny };
}
