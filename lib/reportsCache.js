"use client";

import { getApiUrl } from "./apiConfig";
import { getSession } from "./auth";
import { writeCachedDownlineAccounts, writeCachedDownlineBalances } from "./accountsCache";

const REPORT_CACHE_PREFIX = "bpx_reports_cache_v1";
const memoryReportCache = new Map();
const inflightPrefetch = new Map();

function buildReportCacheKey(kind, params = {}) {
  const session = getSession();
  const viewer = String(session?.username || "anon").toLowerCase();
  const reportType = String(params.reportType || (kind === "daily-report" ? "daily" : "all")).toLowerCase();
  const dateKey =
    params.date ||
    params.month ||
    params.year ||
    (params.startDate && params.endDate ? `${params.startDate}_${params.endDate}` : "default");
  return `${REPORT_CACHE_PREFIX}:${viewer}:${kind}:${reportType}:${dateKey}`;
}

export function buildReportQueryParams(reportPeriod, { date, month, year, startDate, endDate } = {}) {
  const params = new URLSearchParams();
  params.set("reportType", reportPeriod || "daily");
  if (reportPeriod === "daily" && date) params.set("date", date);
  else if (reportPeriod === "monthly" && month) params.set("month", month);
  else if (reportPeriod === "yearly" && year) params.set("year", year);
  else if (reportPeriod === "range" && startDate && endDate) {
    params.set("startDate", startDate);
    params.set("endDate", endDate);
  }
  return params;
}

export function readCachedReport(kind, params = {}) {
  const key = buildReportCacheKey(kind, params);
  if (memoryReportCache.has(key)) {
    return memoryReportCache.get(key);
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    memoryReportCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedReport(kind, params = {}, data) {
  if (!data || typeof data !== "object") return;
  const key = buildReportCacheKey(kind, params);
  memoryReportCache.set(key, data);
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function invalidateCachedReports() {
  memoryReportCache.clear();
  if (typeof window === "undefined") return;
  try {
    const prefix = `${REPORT_CACHE_PREFIX}:`;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
}

export function mapFinalSheetToUsersState(data = {}) {
  const accounts = [];
  if (Array.isArray(data.greenEntries)) {
    data.greenEntries.forEach((e) => {
      accounts.push({ name: e.accountName, net: e.amount, role: e.role });
    });
  }
  if (Array.isArray(data.redEntries)) {
    data.redEntries.forEach((e) => {
      accounts.push({ name: e.accountName, net: -e.amount, role: e.role });
    });
  }
  return { ...data, accounts };
}

export function mapDailyReportToUsersState(data = {}) {
  const profit = (data.greenEntries || []).map((e) => ({
    name: e.accountName,
    amount: e.amount,
    role: e.role,
    parent: e.parentName || "None",
    breakdown: e.breakdown,
  }));
  const loss = (data.redEntries || []).map((e) => ({
    name: e.accountName,
    amount: e.amount,
    role: e.role,
    parent: e.parentName || "None",
    breakdown: e.breakdown,
  }));
  return { ...data, profit, loss };
}

/**
 * Prefetch Accounts, Final Sheet, Daily Report, and Commission Report in parallel
 * so switching tabs or visiting Reports renders in 0ms without loading spinners.
 */
export function prefetchAdminWorkspace(token, options = {}) {
  if (!token || typeof window === "undefined") return Promise.resolve();
  const today = options.date || new Date().toISOString().split("T")[0];
  const session = getSession();
  const viewer = String(session?.username || "anon").toLowerCase();
  const dedupKey = `${viewer}:${today}`;

  if (inflightPrefetch.has(dedupKey)) {
    return inflightPrefetch.get(dedupKey);
  }

  const headers = { Authorization: `Bearer ${token}` };
  const baseUrl = getApiUrl();

  const p = Promise.allSettled([
    fetch(`${baseUrl}/api/admin/downline?fast=1`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && !Array.isArray(data)) {
          writeCachedDownlineAccounts(null, {
            users: data.users || [],
            breadcrumbs: data.breadcrumbs || [],
            parentInfo: data.parentInfo || null,
          });
        }
      }),
    fetch(`${baseUrl}/api/admin/downline?includeBalances=1`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && !Array.isArray(data)) {
          writeCachedDownlineBalances(null, {
            users: data.users || [],
            breadcrumbs: data.breadcrumbs || [],
            parentInfo: data.parentInfo || null,
          });
        }
      }),
    fetch(`${baseUrl}/api/admin/final-sheet?reportType=all`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) writeCachedReport("final-sheet", { reportType: "all" }, data);
      }),
    fetch(`${baseUrl}/api/admin/daily-report?reportType=daily&date=${today}`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) writeCachedReport("daily-report", { reportType: "daily", date: today }, data);
      }),
    fetch(`${baseUrl}/api/admin/commission-report`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data)) writeCachedReport("commission-report", { reportType: "commission" }, data);
      }),
  ]).finally(() => {
    setTimeout(() => inflightPrefetch.delete(dedupKey), 5000);
  });

  inflightPrefetch.set(dedupKey, p);
  return p;
}
