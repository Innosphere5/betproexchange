"use client";

import { getSession } from "./auth";

const CACHE_PREFIX = "bpx_accounts_cache_v1";
const memoryAccountsCache = new Map();

function buildKey(targetUsername = null) {
  const session = getSession();
  const viewer = String(session?.username || "anon").toLowerCase();
  const target = String(targetUsername || "root").toLowerCase();
  return `${CACHE_PREFIX}:${viewer}:${target}`;
}

export function readCachedDownlineAccounts(targetUsername = null) {
  const key = buildKey(targetUsername);
  if (memoryAccountsCache.has(key)) {
    return memoryAccountsCache.get(key);
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users)) return null;
    memoryAccountsCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedDownlineAccounts(targetUsername = null, payload = {}) {
  const key = buildKey(targetUsername);
  const sanitizedUsers = (payload.users || []).map((u) => ({
    _id: u._id,
    username: u.username,
    role: u.role,
    status: u.status || "active",
    share: u.share || 0,
    allowSettlement: u.allowSettlement !== false,
    downlineCount: u.downlineCount || 0,
    createdAt: u.createdAt,
  }));
  const safePayload = {
    users: sanitizedUsers,
    breadcrumbs: payload.breadcrumbs || [],
    parentInfo: payload.parentInfo
      ? {
          _id: payload.parentInfo._id,
          username: payload.parentInfo.username,
          role: payload.parentInfo.role,
          share: payload.parentInfo.share || 0,
        }
      : null,
    cachedAt: Date.now(),
  };
  memoryAccountsCache.set(key, safePayload);
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(safePayload));
  } catch {
    // Ignore storage quota errors
  }
}

export function invalidateCachedDownlineAccounts(targetUsername = null) {
  if (targetUsername) {
    memoryAccountsCache.delete(buildKey(targetUsername));
  } else {
    memoryAccountsCache.clear();
  }
  if (typeof window === "undefined") return;
  try {
    if (targetUsername) {
      localStorage.removeItem(buildKey(targetUsername));
    } else {
      const prefix = `${CACHE_PREFIX}:`;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          localStorage.removeItem(k);
        }
      }
    }
  } catch {}
}
