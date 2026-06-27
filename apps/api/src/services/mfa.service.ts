import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { env } from "../config/env.js";
import { createOpaqueToken } from "./token.service.js";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function key() {
  return createHash("sha256").update(env.JWT_ACCESS_SECRET).digest();
}

export function base32Secret(length = 32) {
  const bytes = randomBytes(length);
  let output = "";
  for (const byte of bytes) output += alphabet[byte % alphabet.length];
  return output;
}

export function encryptSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: encrypted.toString("base64url")
  });
}

export function decryptSecret(payload: string) {
  const parsed = JSON.parse(payload) as { iv: string; tag: string; ciphertext: string };
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(parsed.iv, "base64url"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(parsed.ciphertext, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

function decodeBase32(secret: string) {
  let bits = "";
  for (const char of secret.replace(/=+$/g, "").toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value < 0) continue;
    bits += value.toString(2).padStart(5, "0");
  }

  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

export function totp(secret: string, timestamp = Date.now()) {
  const counter = Math.floor(timestamp / 1000 / 30);
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buffer.writeUInt32BE(counter & 0xffffffff, 4);
  const digest = createHmac("sha1", decodeBase32(secret)).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0xf;
  const code = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotp(secret: string, code: string) {
  const normalized = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;
  return [-1, 0, 1].some((window) => {
    const expected = totp(secret, Date.now() + window * 30_000);
    return timingSafeEqual(Buffer.from(expected), Buffer.from(normalized));
  });
}

export function otpauthUrl(email: string, secret: string) {
  const label = encodeURIComponent(`${env.MFA_ISSUER}:${email}`);
  const issuer = encodeURIComponent(env.MFA_ISSUER);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function qrDataUrl(value: string) {
  return QRCode.toDataURL(value, { margin: 1, width: 220 });
}

export function createRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => createOpaqueToken().slice(0, 12).toUpperCase());
}

export async function hashRecoveryCode(code: string) {
  return bcrypt.hash(code, 12);
}

export async function compareRecoveryCode(code: string, hash: string) {
  return bcrypt.compare(code, hash);
}
