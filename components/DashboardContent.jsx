"use client";

import { useState, useEffect, useMemo } from "react";
import { Info, Tv, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDashboard } from "./DashboardLayout";
import MatchDetail from "./MatchDetail";
import RightPanel from "./RightPanel";
import { isTestMatchFormat, isWithinTodayTomorrowOrLive } from "../lib/matchFormat";

// --- Inline SVGs ---
const CricketIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" />
    <line x1="8" y1="16" x2="16" y2="8" strokeWidth="2.5" />
    <line x1="6" y1="18" x2="8" y2="16" strokeWidth="2.5" />
  </svg>
);

const formatScoreDisplay = (runsStr, fallbackWickets = 0) => {
  if (!runsStr || runsStr === "0/0" || runsStr === "0") {
    return Number(fallbackWickets) > 0 ? `0/${fallbackWickets}` : "0/0";
  }
  const s = String(runsStr).trim();
  if (s.includes('/') || s.includes('-')) return s.replace('-', '/');
  return `${s}/${fallbackWickets || 0}`;
};

export default function DashboardContent() {
  const router = useRouter();
  const { currentView, selectedMatchId, handleSelectMatch, handleSelectOutcome, betSelection, clearBetSelection, cricketMatches, completedResults } = useDashboard();
  const [activeCricketFilter, setActiveCricketFilter] = useState("ALL");

  const normalizeMatchKey = (id) => String(id || '').trim().replace(/^id/i, '');

  const validCompletedResults = useMemo(() => {
    const nowMs = Date.now();
    const byId = new Map();
    for (const r of completedResults || []) {
      if (!r) continue;
      const expMs = r.expiresAt
        ? new Date(r.expiresAt).getTime()
        : (r.completedAt ? new Date(r.completedAt).getTime() + 24 * 60 * 60 * 1000 : 0);
      if (expMs <= nowMs) continue;
      const key = normalizeMatchKey(r.matchId || r.id) || String(r.matchId || r.id || '');
      if (!key) continue;
      if (!byId.has(key)) byId.set(key, r);
    }
    return Array.from(byId.values());
  }, [completedResults]);

  const completedKeySet = useMemo(() => {
    const s = new Set();
    for (const r of validCompletedResults) {
      const k = normalizeMatchKey(r.matchId || r.id);
      if (k) s.add(k);
    }
    return s;
  }, [validCompletedResults]);

  const filteredMatches = useMemo(() => {
    if (activeCricketFilter === "RESULTS") {
      return validCompletedResults;
    }
    const seen = new Set();
    const activeOnly = [];
    const now = new Date();
    for (const m of cricketMatches || []) {
      if (!m || m.status === 'completed' || m.status === 'resulted' || m.winner || m.isCompleted) continue;
      if (!isWithinTodayTomorrowOrLive(m, now)) continue;
      const k = normalizeMatchKey(m.matchId || m.id);
      if (!k || completedKeySet.has(k) || seen.has(k)) continue;
      seen.add(k);
      activeOnly.push(m);
    }
    if (activeOnly.length === 0) return [];
    if (activeCricketFilter === "LIVE") {
      return activeOnly.filter(m => m.status === 'live');
    }
    if (activeCricketFilter === "PAK_IND") {
      return activeOnly.filter(m => {
        const tA = (m.teamA || '').toLowerCase();
        const tB = (m.teamB || '').toLowerCase();
        return tA.includes('pakistan') || tB.includes('pakistan') || tA.includes('india') || tB.includes('india');
      });
    }
    if (activeCricketFilter === "TEST") {
      return activeOnly.filter(m => isTestMatchFormat(m));
    }
    if (activeCricketFilter === "ODI") {
      return activeOnly.filter(m => {
        const str = `${m.league || ''} ${m.teamA || ''} ${m.teamB || ''}`.toLowerCase();
        return /\b(odi|one day|one-day|cwc|world cup|champions trophy)\b/i.test(str);
      });
    }
    if (activeCricketFilter === "T20") {
      return activeOnly.filter(m => {
        const str = `${m.league || ''} ${m.teamA || ''} ${m.teamB || ''}`.toLowerCase();
        return !/\b(t10|ten10|t-10)\b/i.test(str) && /\b(t20|t20i|twenty20|big bash|wbbl|ipl|psl|bbl|cpl|hundred|sa20|ilt20|international league|mlc|wpl|blast|smash)\b/i.test(str);
      });
    }
    if (activeCricketFilter === "BBL") {
      return activeOnly.filter(m => {
        const str = `${m.league || ''} ${m.teamA || ''} ${m.teamB || ''}`.toLowerCase();
        return /\b(big bash|bbl|wbbl)\b/i.test(str);
      });
    }
    if (activeCricketFilter === "T10") {
      return activeOnly.filter(m => {
        const str = `${m.league || ''} ${m.teamA || ''} ${m.teamB || ''}`.toLowerCase();
        return /\b(t10|ten10|t-10|10-over|ecs|ecl|max 60|max60)\b/i.test(str);
      });
    }
    if (activeCricketFilter === "INTERNATIONAL") {
      return activeOnly.filter(m => {
        const tA = (m.teamA || '').toLowerCase();
        const tB = (m.teamB || '').toLowerCase();
        const l = (m.league || '').toLowerCase();
        return m.sportKey === 'cricket_international' || /\b(odi|t20|t20i|test|tri series|world cup)\b/i.test(l) || tA.includes('pakistan') || tB.includes('pakistan') || tA.includes('india') || tB.includes('india');
      });
    }
    return activeOnly;
  }, [cricketMatches, activeCricketFilter, validCompletedResults, completedKeySet]);

  const showRecentResults = (activeCricketFilter === "ALL" || activeCricketFilter === "RESULTS") && validCompletedResults.length > 0;
  const matchRows = useMemo(() => {
    const headerRow = {
      id: "cricket-header", sport: "cricket", isHeader: true, label: "Cricket",
      rightCols: ["Matched", "1", "X", "2"]
    };
    const combined = [
      ...(activeCricketFilter === "RESULTS" ? [] : filteredMatches),
      ...(showRecentResults ? validCompletedResults.map(r => ({ ...r, status: 'completed' })) : [])
    ];
    const seenKeys = new Set();
    const deduped = [headerRow];
    for (const row of combined) {
      if (!row) continue;
      const rawKey = String(row.matchId || row.id || '');
      const normKey = normalizeMatchKey(rawKey) || rawKey;
      if (!normKey || seenKeys.has(normKey) || seenKeys.has(rawKey)) continue;
      seenKeys.add(normKey);
      if (rawKey) seenKeys.add(rawKey);
      deduped.push(row);
    }
    return deduped;
  }, [activeCricketFilter, filteredMatches, showRecentResults, validCompletedResults]);

  if (currentView === "match") {
    return (
      <div className="flex flex-col lg:flex-row lg:h-full lg:overflow-hidden">
        <div className="lg:flex-1 lg:overflow-y-auto no-scrollbar">
          <MatchDetail
            matchId={selectedMatchId}
            onSelectOutcome={handleSelectOutcome}
          />
        </div>
        <div className="w-full lg:w-[320px] xl:w-[380px] bg-[#eaedf1] lg:border-l border-gray-300 lg:overflow-y-auto no-scrollbar lg:pb-0">
          <RightPanel
            selection={betSelection}
            clearSelection={clearBetSelection}
            type={betSelection?.type}
            matchId={selectedMatchId}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-20 lg:pb-10 font-sans">

      {/* 🚀 PREMIUM BETTING BANNERS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 md:gap-3 p-2 md:p-4 bg-[#eaedf1]">
        {/* 1. Casino Hero */}
        <div
          onClick={() => router.push("/dashboard/casino")}
          className="relative aspect-square rounded-lg md:rounded-xl overflow-hidden shadow-lg group cursor-pointer border-2 border-amber-500/70 hover:border-amber-400 hover:scale-[1.02] transition-all font-sans"
        >
          <img src="/images/casino_banner.png" className="absolute inset-0 w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700" alt="Casino" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent"></div>

          <div className="absolute top-2 right-2 bg-[#00c766] text-black text-[8px] md:text-[10px] font-black px-2 py-0.5 rounded shadow uppercase tracking-wider animate-pulse">
            LIVE
          </div>

          <div className="absolute bottom-1.5 left-1.5 md:bottom-3 md:left-3">
            <div className="bg-amber-500 text-black text-[7px] md:text-[9px] font-black px-1.5 md:px-2 py-0.5 rounded mb-1 inline-block uppercase tracking-widest font-sans">3-Card Table</div>
            <h2 className="text-white text-xs sm:text-base md:text-xl font-black italic tracking-tighter leading-none uppercase">CASINO</h2>
          </div>
        </div>

        {/* 2. Teen Patti Hero */}
        <div
          onClick={() => router.push("/dashboard/teenpatti")}
          className="relative aspect-square rounded-lg md:rounded-xl overflow-hidden shadow-lg group cursor-pointer border-2 border-amber-500/70 hover:border-amber-400 hover:scale-[1.02] transition-all font-sans"
        >
          <img src="/images/teenpatti_banner.png" className="absolute inset-0 w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700" alt="Teen Patti" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent"></div>

          <div className="absolute top-2 right-2 bg-[#00c766] text-black text-[8px] md:text-[10px] font-black px-2 py-0.5 rounded shadow uppercase tracking-wider animate-pulse">
            LIVE
          </div>

          <div className="absolute bottom-1.5 left-1.5 md:bottom-3 md:left-3">
            <div className="bg-amber-500 text-black text-[7px] md:text-[9px] font-black px-1.5 md:px-2 py-0.5 rounded mb-1 inline-block uppercase tracking-widest font-sans">Exchange + Pair+</div>
            <h2 className="text-white text-xs sm:text-base md:text-xl font-black italic tracking-tighter leading-none uppercase">TEEN PATTI</h2>
          </div>
        </div>

        {/* 3. Aviator Hero */}
        <div
          onClick={() => router.push("/dashboard/aviator")}
          className="relative aspect-square rounded-lg md:rounded-xl overflow-hidden shadow-lg group cursor-pointer border-2 border-amber-500/70 hover:border-amber-400 hover:scale-[1.02] transition-all font-sans"
        >
          <img
            src="/images/aviator_banner.jpg"
            className="absolute inset-0 w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700"
            alt="Aviator"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent"></div>

          <div className="absolute top-2 right-2 bg-[#00c766] text-black text-[8px] md:text-[10px] font-black px-2 py-0.5 rounded shadow uppercase tracking-wider animate-pulse">
            LIVE
          </div>

          <div className="absolute bottom-1.5 left-1.5 md:bottom-3 md:left-3">
            <div className="bg-amber-500 text-black text-[7px] md:text-[9px] font-black px-1.5 md:px-2 py-0.5 rounded mb-1 inline-block uppercase tracking-widest font-sans">City Flight</div>
            <h2 className="text-white text-xs sm:text-base md:text-xl font-black italic tracking-tighter leading-none uppercase">AVIATOR</h2>
          </div>
        </div>

        {/* 5. Cricket Hero (POSITIONED 5TH) */}
        <div
          onClick={() => {
            const el = document.getElementById('cricket-matches-section');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
          className="relative aspect-square rounded-lg md:rounded-xl overflow-hidden shadow-lg group cursor-pointer border-2 border-[#00c766] hover:scale-[1.02] transition-all font-sans ring-2 ring-[#00c766]/30"
        >
          <img src="/images/cricket_banner.png" className="absolute inset-0 w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700" alt="Cricket Betting" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent"></div>
          <div className="absolute top-2 right-2 bg-[#00c766] text-black text-[8px] md:text-[10px] font-black px-2 py-0.5 rounded shadow uppercase tracking-wider animate-pulse">
            ACTIVE
          </div>
          <div className="absolute bottom-1.5 left-1.5 md:bottom-3 md:left-3">
            <div className="bg-[#00c766] text-black text-[7px] md:text-[9px] font-black px-1.5 md:px-2 py-0.5 rounded mb-1 inline-block uppercase tracking-widest font-sans">Sports</div>
            <h2 className="text-white text-xs sm:text-base md:text-xl font-black italic tracking-tighter leading-none uppercase">CRICKET</h2>
          </div>
        </div>
      </div>

      <div className="bg-[#1c3246] px-4 py-2 flex flex-wrap gap-x-6 gap-y-1 border-b-[3px] border-white shadow-sm">
        <div className="text-white text-[13px] font-semibold"><span className="text-gray-400 font-medium mr-1 tracking-wide">Liable:</span>0</div>
        <div className="text-white text-[13px] font-semibold"><span className="text-gray-400 font-medium mr-1 tracking-wide">Active Bets:</span>*</div>
      </div>

      {/* Match List */}
      <div className="bg-[#e2e8f0] flex-1">
        {matchRows.map((row) => (
          <div key={row.matchId || row.id}>
            {row.isHeader ? (
              <div>
                <div id="cricket-matches-section" className="flex items-center px-3 py-2 border-b border-gray-300 bg-[#5d7d9a] text-white">
                  <div className="w-6 flex justify-center mr-2">
                    <CricketIcon />
                  </div>
                  <div className="font-bold text-[14px] flex-1">{row.label || row.league}</div>
                  {row.rightCols && (
                    <div className="flex text-xs font-bold w-48 justify-between text-center pr-2 lg:pr-10">
                      <div className="w-16">{row.rightCols[0]}</div>
                      <div className="w-8">{row.rightCols[1]}</div>
                      <div className="w-8">{row.rightCols[2]}</div>
                      <div className="w-8">{row.rightCols[3]}</div>
                    </div>
                  )}
                </div>

                {/* 🏏 BPExch Category Tabs: All / Test / ODI / T20 / T10 / Live / Pak & Ind */}
                <div className="flex items-center gap-1.5 px-3 py-2 bg-[#1c3246] border-b border-[#3b546b] overflow-x-auto no-scrollbar">
                  {[
                    { id: "ALL", label: "All Matches" },
                    { id: "TEST", label: "🏏 Test Matches" },
                    { id: "ODI", label: "🏏 ODI" },
                    { id: "T20", label: "🏏 T20" },
                    { id: "BBL", label: "🔥 BBL / WBBL" },
                    { id: "T10", label: "⚡ T10 League" },
                    { id: "LIVE", label: "🔴 In-Play (Live)" },
                    { id: "RESULTS", label: `🏆 Results (${validCompletedResults.length})` },
                    { id: "PAK_IND", label: "🇵🇰 Pakistan & 🇮🇳 India" },
                    { id: "INTERNATIONAL", label: "🌍 International" }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveCricketFilter(tab.id);
                      }}
                      className={`px-3 py-1 rounded text-[11px] font-black transition-all whitespace-nowrap uppercase tracking-wider ${activeCricketFilter === tab.id
                        ? "bg-[#bf1212] text-white shadow-md"
                        : "bg-[#243f55] text-gray-300 hover:bg-[#32526e] hover:text-white"
                        }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : row.status === 'live' ? (
              <div
                onClick={() => handleSelectMatch(row.matchId)}
                className="mx-3 my-3 bg-[#1e293b] rounded-xl overflow-hidden shadow-lg border border-gray-700 cursor-pointer hover:border-green-500 transition-all group"
              >
                <div className="bg-[#0f172a] px-4 py-1.5 flex justify-between items-center">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{row.league}</span>
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
                    <span className="text-[10px] font-bold text-red-500 uppercase">LIVE</span>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between">
                  <div className="flex-1">
                    <div className="text-white font-bold text-base mb-1">{row.teamA}</div>
                    <div className="text-2xl font-black text-white">
                      {formatScoreDisplay(row.score?.teamA_runs, row.score?.teamA_wickets ?? (row.score?.battingTeam === 'teamA' ? row.score?.wickets : 0))}
                    </div>
                  </div>

                  <div className="px-6 flex flex-col items-center">
                    <div className="text-gray-500 font-bold text-sm italic">VS</div>
                  </div>

                  <div className="flex-1 text-right">
                    <div className="text-white font-bold text-base mb-1">{row.teamB}</div>
                    <div className="text-2xl font-black text-green-400">
                      {formatScoreDisplay(row.score?.teamB_runs, row.score?.teamB_wickets ?? (row.score?.battingTeam === 'teamB' ? row.score?.wickets : 0))}
                    </div>
                  </div>
                </div>

                <div className="bg-[#0f172a]/50 px-4 py-2 flex justify-between items-center border-t border-gray-800">
                  <span className="text-[10px] text-gray-400 italic">Updated: {row.score?.lastUpdated ? new Date(row.score.lastUpdated).toLocaleTimeString() : new Date(row.lastUpdated).toLocaleTimeString()}</span>
                  <div className="flex gap-4">
                    <Info size={14} className="text-gray-500" />
                    <Tv size={14} className="text-gray-500" />
                    <span className="text-[11px] font-bold text-blue-400 group-hover:underline">VIEW ODDS</span>
                  </div>
                </div>
              </div>
            ) : row.status === 'completed' ? (
              <div
                onClick={() => handleSelectMatch(row.matchId)}
                className="mx-3 my-3 bg-[#0f172a] rounded-xl overflow-hidden shadow-2xl border-2 border-yellow-500/20 cursor-pointer hover:border-yellow-500 transition-all relative group"
              >
                <div className="absolute top-0 right-0 p-2">
                  <div className="bg-yellow-500 text-black text-[9px] font-black px-2 py-0.5 rounded-bl-lg uppercase tracking-tighter shadow-lg">COMPLETED</div>
                </div>

                <div className="bg-[#1e293b]/50 px-4 py-2 flex items-center">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">{row.league}</span>
                </div>

                <div className="p-4 flex items-center justify-between">
                  <div className="flex-1">
                    <div className="text-gray-400 font-bold text-xs mb-1 uppercase opacity-60">{row.teamA}</div>
                    <div className={`text-xl font-black ${row.winner === row.teamA ? 'text-white' : 'text-gray-500'}`}>
                      {formatScoreDisplay(row.score?.teamA_runs, row.score?.teamA_wickets)}
                    </div>
                  </div>

                  <div className="flex flex-col items-center px-4">
                    <div className="text-[10px] font-black text-yellow-500 mb-1 uppercase tracking-tighter">WINNER</div>
                    <div className="h-[1px] w-8 bg-yellow-500/30 mb-1"></div>
                    <div className="text-white font-black text-[11px] italic uppercase truncate max-w-[80px]">{row.winner || "VOID"}</div>
                  </div>

                  <div className="flex-1 text-right">
                    <div className="text-gray-400 font-bold text-xs mb-1 uppercase opacity-60">{row.teamB}</div>
                    <div className={`text-xl font-black ${row.winner === row.teamB ? 'text-white' : 'text-gray-500'}`}>
                      {formatScoreDisplay(row.score?.teamB_runs, row.score?.teamB_wickets)}
                    </div>
                  </div>
                </div>

                <div className="bg-white/5 px-4 py-2 flex justify-between items-center border-t border-white/5">
                  <span className="text-[9px] text-gray-500 font-bold">MATCH ENDED • {row.lastUpdated ? new Date(row.lastUpdated).toLocaleDateString() : 'RECENTLY'}</span>
                  <div className="text-[10px] font-black text-yellow-500 group-hover:underline">VIEW FULL SCORECARD →</div>
                </div>
              </div>
            ) : (
              <div
                onClick={() => handleSelectMatch(row.matchId)}
                className="flex items-center px-4 py-3 border-b border-gray-200 bg-white hover:bg-gray-50 cursor-pointer group transition-colors"
              >
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 mb-0.5">
                      <div className="flex items-center gap-1 px-1.5 py-0.5 bg-[#eb5d08]/5 text-[#eb5d08] border border-[#eb5d08]/20 rounded text-[9px] font-black uppercase tracking-tighter shrink-0">
                        <Clock size={10} strokeWidth={3} />
                        {(() => {
                          const d = new Date(row.startTime);
                          const now = new Date();
                          const isToday = d.toDateString() === now.toDateString();
                          const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
                          const isTomorrow = d.toDateString() === tomorrow.toDateString();
                          const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                          if (isToday) return `Today ${timeStr}`;
                          if (isTomorrow) return `Tomorrow ${timeStr}`;
                          return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${timeStr}`;
                        })()}
                      </div>
                      {row.league && <span className="text-[9px] text-gray-400 font-bold uppercase truncate opacity-70 tracking-tight">{row.league}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[14px] md:text-[15px] text-[#1c3246] truncate leading-tight">
                        {row.label || `${row.teamA} v ${row.teamB}`}
                      </span>
                      <div className="flex gap-2 shrink-0 opacity-40 group-hover:opacity-100 transition-opacity">
                        <Info size={12} className="text-gray-400" />
                        <Tv size={12} className="text-gray-400" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Desktop Odds - Exactly matching columns ["Matched", "1", "X", "2"] */}
                <div className="flex items-center w-48 justify-between shrink-0 text-center pr-2 lg:pr-10">
                  <div className="w-16 text-center font-black text-[12px] text-[#ff6b00] opacity-80">{row.volume || "Matched"}</div>
                  {(() => {
                    const startTime = new Date(row.startTime);
                    const now = new Date();
                    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
                    const isToday = startTime >= todayStart && startTime < todayEnd;
                    const isLive = row.status === 'live';
                    const showOdds = isLive || isToday || row.backOddsA;
                    const isTest = isTestMatchFormat(row);

                    return (
                      <>
                        {/* 1: Team A Back */}
                        <div className={`w-8 h-8 rounded-sm flex items-center justify-center text-[11px] font-black ${showOdds && row.backOddsA ? 'bg-[#bbd9f9] border border-[#bbd9f9]/20 text-[#1c3246]' : 'bg-gray-100 border border-gray-200 text-gray-400'}`}>
                          {showOdds ? (row.backOddsA || "-") : "-"}
                        </div>
                        {/* X: Draw Back (Shown for Test matches, otherwise '-') */}
                        <div className={`w-8 h-8 rounded-sm flex items-center justify-center text-[11px] font-black ${isTest && showOdds && row.backOddsDraw ? 'bg-[#bbd9f9] border border-[#bbd9f9]/20 text-[#1c3246]' : 'bg-gray-100 border border-gray-200 text-gray-400'}`}>
                          {isTest && showOdds ? (row.backOddsDraw || "-") : "-"}
                        </div>
                        {/* 2: Team B Back */}
                        <div className={`w-8 h-8 rounded-sm flex items-center justify-center text-[11px] font-black ${showOdds && row.backOddsB ? 'bg-[#bbd9f9] border border-[#bbd9f9]/20 text-[#1c3246]' : 'bg-gray-100 border border-gray-200 text-gray-400'}`}>
                          {showOdds ? (row.backOddsB || "-") : "-"}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
