"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  AlertCircle,
  Trophy,
  Clock,
  ShieldCheck,
  User,
  Layers
} from "lucide-react";
import io from "socket.io-client";
import { getApiUrl, isServerlessBackend } from "@/lib/apiConfig";

export default function CurrentPositionView({
  role = "admin",
  roleTitle = "Admin",
  themeColor = "#20a88a"
}) {
  const router = useRouter();
  const [runnerPositions, setRunnerPositions] = useState([]);
  const [matchedBets, setMatchedBets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [userSession, setUserSession] = useState(null);

  const getAuthToken = useCallback(() => {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem("user_session");
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed.token;
    } catch {
      return null;
    }
  }, []);

  const getCacheKey = useCallback(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("user_session");
      const parsed = raw ? JSON.parse(raw) : null;
      const uname = String(parsed?.username || "").toLowerCase().trim();
      return uname ? `bpx_current_pos_v1_${role}_${uname}` : null;
    } catch {
      return null;
    }
  }, [role]);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    const token = getAuthToken();
    if (!token) {
      if (!silent) setIsLoading(false);
      return;
    }

    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [resPos, resBets] = await Promise.all([
        fetch(`${getApiUrl()}/api/admin/current-position`, { headers }),
        fetch(`${getApiUrl()}/api/admin/current-position-bets`, { headers })
      ]);

      let nextPos = null;
      let nextBets = null;
      if (resPos.ok) {
        const dataPos = await resPos.json();
        nextPos = Array.isArray(dataPos) ? dataPos : [];
        setRunnerPositions(nextPos);
      }
      if (resBets.ok) {
        const dataBets = await resBets.json();
        nextBets = Array.isArray(dataBets) ? dataBets : [];
        setMatchedBets(nextBets);
      }

      const cKey = getCacheKey();
      if (cKey && (nextPos !== null || nextBets !== null)) {
        try {
          const prev = JSON.parse(sessionStorage.getItem(cKey) || "{}");
          sessionStorage.setItem(cKey, JSON.stringify({
            runnerPositions: nextPos ?? prev.runnerPositions ?? [],
            matchedBets: nextBets ?? prev.matchedBets ?? [],
            updatedAt: Date.now()
          }));
        } catch { }
      }

      setLastUpdated(new Date());
    } catch (err) {
      console.error("[CurrentPosition] Fetch error:", err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [getAuthToken, getCacheKey]);

  // Load session & hydrate instant UI cache from sessionStorage
  useEffect(() => {
    let hasCachedData = false;
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem("user_session");
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          setUserSession(parsed);
          const uname = String(parsed?.username || "").toLowerCase().trim();
          const cKey = uname ? `bpx_current_pos_v1_${role}_${uname}` : null;
          if (cKey) {
            const cachedRaw = sessionStorage.getItem(cKey);
            if (cachedRaw) {
              const cached = JSON.parse(cachedRaw);
              if (Array.isArray(cached?.runnerPositions)) {
                setRunnerPositions(cached.runnerPositions);
                hasCachedData = true;
              }
              if (Array.isArray(cached?.matchedBets)) {
                setMatchedBets(cached.matchedBets);
              }
              if (cached?.updatedAt) {
                setLastUpdated(new Date(cached.updatedAt));
              }
            }
          }
        } catch { }
      }
    }
    if (hasCachedData) {
      setIsLoading(false);
    }
    fetchData(hasCachedData);
    const interval = setInterval(() => fetchData(true), 8000);
    return () => clearInterval(interval);
  }, [fetchData, role]);

  // Socket.IO real-time event listener for live updates
  useEffect(() => {
    if (isServerlessBackend()) return;
    const apiUrl = getApiUrl();

    const socket = io(apiUrl, {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 5
    });

    socket.on("bet_placed", () => fetchData(true));
    socket.on("bet_settled", () => fetchData(true));
    socket.on("match_settled", () => fetchData(true));
    socket.on("wallet_updated", () => fetchData(true));
    socket.on("match_updated", () => fetchData(true));

    return () => {
      socket.disconnect();
    };
  }, [fetchData]);

  // Group runner positions into unique markets
  // Matches layout: {Match Name} / {Market Name}
  const groupedMarkets = useMemo(() => {
    const map = new Map();

    runnerPositions.forEach(item => {
      const mType = item.marketType || "match_odds";
      const key = `${item.matchId || item.matchName}_${mType}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          sport: item.sport || "Cricket",
          matchId: item.matchId,
          matchName: item.matchName || item.name,
          marketType: mType,
          marketTitle: item.marketTitle || `${item.matchName || "Match"} / Match Odds`,
          marketAmount: item.marketAmount != null ? item.marketAmount : null,
          status: item.status || (item.isResulted ? "completed" : "live"),
          isResulted: Boolean(item.isResulted),
          winner: item.winner || null,
          runners: []
        });
      }

      map.get(key).runners.push(item);
    });

    // Calculate final market amount for each market if not directly provided
    const markets = Array.from(map.values()).map(m => {
      let finalAmount = m.marketAmount;
      if (finalAmount == null) {
        const amounts = m.runners.map(r => r.amount || 0);
        if (amounts.length > 0) {
          finalAmount = Math.min(...amounts);
        } else {
          finalAmount = 0;
        }
      }
      return {
        ...m,
        amount: Math.round(finalAmount)
      };
    });

    return markets;
  }, [runnerPositions]);

  // Group markets by sport (e.g. Cricket)
  const sportsGrouped = useMemo(() => {
    const sportsMap = new Map();
    groupedMarkets.forEach(m => {
      const sportName = m.sport || "Cricket";
      if (!sportsMap.has(sportName)) {
        sportsMap.set(sportName, []);
      }
      sportsMap.get(sportName).push(m);
    });

    // Ensure Cricket is always present as a group if markets exist or by default
    if (sportsMap.size === 0) {
      sportsMap.set("Cricket", []);
    }

    return sportsMap;
  }, [groupedMarkets]);

  const handleOpenMarket = (market) => {
    const targetId = market.matchId || market.key;
    const mType = market.marketType || "match_odds";
    router.push(`/${role}/current-position/${encodeURIComponent(targetId)}?market=${encodeURIComponent(mType)}`);
  };

  const formatAmountDisplay = (amount) => {
    if (amount == null || isNaN(amount)) return "0";
    const num = Math.round(amount);
    if (num === 0) return "0";
    if (num < 0) {
      return `-${Math.abs(num).toLocaleString("en-IN")}`;
    }
    return `+${num.toLocaleString("en-IN")}`;
  };

  return (
    <div className="w-full font-sans antialiased bg-[#eef2f6] min-h-screen p-2.5 md:p-5 text-slate-800">
      <div className="max-w-6xl mx-auto flex flex-col gap-3.5">

        {/* ─── Main Market Position Card ─── */}
        <div className="bg-white border border-slate-200 border-t-[3px] border-t-[#0e7490] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">

          {/* ─── Card Header Bar ─── */}
          <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0e7490] ring-4 ring-cyan-50 shrink-0" />
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 min-w-0">
                <h1 className="text-sm md:text-base font-extrabold text-slate-900 tracking-tight truncate">
                  Market Position
                </h1>
                {lastUpdated && (
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums flex items-center gap-1">
                    <span className="hidden sm:inline text-slate-300">•</span>
                    <Clock size={11} className="text-slate-400" />
                    {lastUpdated.toLocaleTimeString()}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                id="market-position-refresh-btn"
                onClick={() => fetchData(false)}
                disabled={isLoading}
                className="bg-[#0e7490] hover:bg-[#155e75] active:scale-95 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* ─── Card Content: Market Position Tables by Sport ─── */}
          <div className="p-3 md:p-4 bg-slate-50/60 flex flex-col gap-3">
            {Array.from(sportsGrouped.entries()).map(([sportName, markets]) => (
              <div
                key={sportName}
                className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <table className="w-full text-left border-collapse table-fixed">
                  {/* Table Header: Column 1 = Sport Name (e.g. Cricket), Column 2 = Amount */}
                  <thead>
                    <tr className="bg-slate-100/90 border-b border-slate-200 text-slate-700">
                      <th className="px-3.5 py-2.5 text-xs md:text-sm font-extrabold uppercase tracking-wider border-r border-slate-200/80 w-auto">
                        <span className="inline-flex items-center gap-1.5">
                          <Layers size={13} className="text-[#0e7490]" />
                          {sportName}
                        </span>
                      </th>
                      <th className="px-3.5 py-2.5 text-xs md:text-sm font-extrabold uppercase tracking-wider text-right w-[115px] sm:w-[145px] md:w-[165px]">
                        Amount
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {markets.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2}
                          className="px-4 py-10 text-center text-slate-400 text-xs font-medium"
                        >
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
                              <AlertCircle size={20} className="text-slate-400" />
                            </div>
                            <span className="font-bold text-slate-600 text-sm">No active market positions</span>
                            <span className="text-[11px] text-slate-400 max-w-sm">
                              Positions will appear when downline bettors place bets on live cricket markets.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      markets.map((market) => {
                        const isNegative = market.amount < 0;
                        const isPositive = market.amount > 0;

                        return (
                          <tr
                            key={market.key}
                            onClick={() => handleOpenMarket(market)}
                            className="transition-colors hover:bg-cyan-50/40 cursor-pointer group"
                          >
                            {/* Left Column: {Match Name} / {Market Name} */}
                            <td className="px-3.5 py-3 border-r border-slate-100 align-middle">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex flex-col gap-1 min-w-0">
                                  <span className="text-[#0f172a] group-hover:text-[#0e7490] font-bold text-xs sm:text-sm leading-snug break-words transition-colors">
                                    {market.marketTitle}
                                  </span>
                                  {market.isResulted && (
                                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                      <span className="bg-[#0e7490] text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wide flex items-center gap-1">
                                        <Trophy size={9} className="text-amber-300" /> Winner: {market.winner || "Declared"}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          router.push(`/${role}/reports?tab=Daily Report`);
                                        }}
                                        className="text-[10px] font-bold text-[#0e7490] hover:underline cursor-pointer"
                                      >
                                        Daily Report →
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          router.push(`/${role}/reports?tab=Final Sheet`);
                                        }}
                                        className="text-[10px] font-bold text-slate-600 hover:underline cursor-pointer"
                                      >
                                        Final Sheet →
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <span className="w-6 h-6 rounded-full bg-slate-100 group-hover:bg-cyan-100 text-slate-400 group-hover:text-[#0e7490] flex items-center justify-center shrink-0 transition-colors">
                                  <ChevronDown size={14} className="-rotate-90" />
                                </span>
                              </div>
                            </td>

                            {/* Right Column: Amount (Red if negative, Emerald-Teal if positive) */}
                            <td className="px-3.5 py-3 text-right font-extrabold text-xs sm:text-sm align-middle select-none tabular-nums">
                              <span
                                className={`inline-flex items-center justify-end px-2 py-0.5 rounded-md ${
                                  isNegative
                                    ? "text-[#dc2626] bg-red-50"
                                    : isPositive
                                      ? "text-[#047857] bg-emerald-50"
                                      : "text-slate-600 bg-slate-100"
                                }`}
                              >
                                {formatAmountDisplay(market.amount)}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

        </div>

      </div>
    </div>
  );
}
