/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/security/session.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * ============================================================================
 * Sesiones Stateless Firmadas con HMAC-SHA256 (`HttpOnly` Cookie)
 * ============================================================================
 * Permite mantener la sesión del panel privado abierta hasta por 7 días
 * (máximo 1 semana) sin consultar ni escribir en D1 (0 lecturas de cuota)
 * y sin exponer `DASHBOARD_API_KEY` a JavaScript del navegador.
 */

export const SESSION_COOKIE_NAME = "umbral_session";
/** Caducidad máxima permitida: 7 días exactos (1 semana) */
export const MAX_SESSION_TTL_SEC = 7 * 24 * 60 * 60;
/** Sesión temporal cuando el usuario desmarca "Recordar 7 días" */
export const EPHEMERAL_SESSION_TTL_SEC = 12 * 60 * 60;

const SESSION_KEY_SALT = "umbral-dashboard-session-v1";
const encoder = new TextEncoder();

interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function importSessionHmacKey(secret: string): Promise<CryptoKey> {
  // Derivar clave dedicada para sesiones con separación de dominio
  const keyMaterial = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`${SESSION_KEY_SALT}:${secret}`)
  );
  return crypto.subtle.importKey(
    "raw",
    keyMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Crea un token firmado `base64url(payload).base64url(hmac)` con TTL acotado a máximo 7 días.
 */
export async function createSessionToken(
  secret: string,
  user: string,
  ttlSec: number = MAX_SESSION_TTL_SEC
): Promise<{ token: string; expiresAt: string; ttlSec: number }> {
  const safeTtl = Math.min(MAX_SESSION_TTL_SEC, Math.max(300, Math.floor(ttlSec)));
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + safeTtl;

  const payload: SessionPayload = {
    sub: user.trim() || "admin",
    iat: nowSec,
    exp: expSec,
  };

  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importSessionHmacKey(secret);
  const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
  const encodedSig = bytesToBase64Url(new Uint8Array(sigBuf));

  return {
    token: `${encodedPayload}.${encodedSig}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
    ttlSec: safeTtl,
  };
}

/**
 * Verifica firma HMAC-SHA256 y expiración (`exp`) en tiempo constante.
 */
export async function verifySessionToken(
  secret: string,
  token: string
): Promise<{ valid: boolean; user?: string; exp?: number }> {
  const parts = token.trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false };
  }

  const [encodedPayload, encodedSig] = parts;
  const sigBytes = base64UrlToBytes(encodedSig);
  if (!sigBytes || sigBytes.byteLength !== 32) {
    return { valid: false };
  }

  try {
    const key = await importSessionHmacKey(secret);
    const sigOk = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      encoder.encode(encodedPayload)
    );
    if (!sigOk) return { valid: false };

    const payloadBytes = base64UrlToBytes(encodedPayload);
    if (!payloadBytes) return { valid: false };

    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<SessionPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== "string" ||
      typeof payload.exp !== "number" ||
      typeof payload.iat !== "number" ||
      payload.exp <= nowSec ||
      payload.exp - payload.iat > MAX_SESSION_TTL_SEC + 60
    ) {
      return { valid: false };
    }

    return { valid: true, user: payload.sub, exp: payload.exp };
  } catch {
    return { valid: false };
  }
}

export function extractCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const target = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      const value = trimmed.slice(target.length).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function buildSessionSetCookieHeader(
  token: string,
  options: { persistentMaxAgeSec?: number; isSecure: boolean }
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (options.isSecure) {
    parts.push("Secure");
  }
  if (typeof options.persistentMaxAgeSec === "number" && options.persistentMaxAgeSec > 0) {
    parts.push(`Max-Age=${Math.min(MAX_SESSION_TTL_SEC, Math.floor(options.persistentMaxAgeSec))}`);
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
  ];
  if (isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}
