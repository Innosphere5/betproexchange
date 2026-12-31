"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { isMatchInInningsBreak, isMatchTrulyCompleted, getInningsPhaseLabel } from "../lib/inningsBreak";
import { resolveMatchHeaderStatus } from "@/lib/headerStatus";
import {
  Menu,
  ArrowLeft,
  RefreshCw,
  Trophy,
  ShieldCheck,
  Lock,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  X,
  BookUser,
  Layout,
  CheckCircle2,
  AlertCircle,
  Info,
  Clock
} from "lucide-react";
import io from "socket.io-client";
import { getApiUrl, isServerlessBackend } from "@/lib/apiConfig";
import { formatTossBannerText } from "@/lib/tossFormat";
import { isTestMatchFormat, getDefaultTiedMatchMarket, deriveComplementaryBookmakerOdds } from "@/lib/matchFormat";
import {
  CALLOUT_TONE_CLASSES,
  BALL_CHALOO_CALLOUT,
  getAudioClipForLabel,
  resolveBallCallout,
  oversToTotalBalls,
  buildDeliverySignature,
  unlockBallAudio,
  attachAutoAudioUnlockListeners,
  speakBallCallout,
} from "@/lib/ballCallout";

export default function MatchDetailAdminView({
  role = "admin",
  roleTitle = "Admin",
  matchId: propMatchId = null
}) {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const matchId = propMatchId || params?.matchId || params?.id;
  const initialMarket = searchParams.get("market") || "ALL";

  const [matchData, setMatchData] = useState(null);
  const [selectedMarketType, setSelectedMarketType] = useState("ALL");
  const [betsData, setBetsData] = useState({
    matchedBets: [],
    openBets: [],
    exposure: {},
    userExposure: {},
    adminExposure: {}
  });
  const [adminExposureData, setAdminExposureData] = useState(null);
  const [currentPositionList, setCurrentPositionList] = useState([]);
  const [currentPositionBets, setCurrentPositionBets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userSession, setUserSession] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);
  const [isBallChaloo, setIsBallChaloo] = useState(false);
  const [adminBallCallout, setAdminBallCallout] = useState({ label: "BALL", speech: "", tone: "emerald", token: "" });
  const adminBallTrackerRef = useRef({ matchId: null, initialized: false, sig: "", innings: 1, runs: 0, wickets: 0, balls: 0, thisOverKey: "" });
  const [isMatchedBetsOpen, setIsMatchedBetsOpen] = useState(true);
  const [isOpenBetsOpen, setIsOpenBetsOpen] = useState(true);
  const [isFullBetListOpen, setIsFullBetListOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState("");
  const [isBetLockOpen, setIsBetLockOpen] = useState(false);
  const [isUserBookOpen, setIsUserBookOpen] = useState(false);
  const [selectedRunnerIdx, setSelectedRunnerIdx] = useState(null);

  // Auto-remove settled toss market from UI (20 minutes after result declaration)
  const TOSS_HIDE_DELAY_MS = 20 * 60 * 1000; // 20 minutes
  const [tossAutoRemoved, setTossAutoRemoved] = useState(false);
  const [tossLiveNotification, setTossLiveNotification] = useState(null); // { winner, secondsLeft }
  const [tossHideCountdown, setTossHideCountdown] = useState(null); // minutes remaining until auto-hide
  const initialTossSettledRef = useRef(null);

  // Ref to track alternate match IDs for socket matching without causing reconnections
  const matchIdAltRef = useRef({ roanuzMatchKey: null, oddsApiEventId: null });

  // ── Retrieve User Session ──────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem("user_session");
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          setUserSession(parsed);
          const uname = String(parsed?.username || "").toLowerCase();
          if (uname && matchId) {
            const cpCached = sessionStorage.getItem(`bpx_cp_detail_${uname}_${matchId}`);
            if (cpCached) {
              const parsedCp = JSON.parse(cpCached);
              if (Array.isArray(parsedCp?.currentPositionList)) {
                setCurrentPositionList(parsedCp.currentPositionList);
              }
              if (Array.isArray(parsedCp?.currentPositionBets)) {
                setCurrentPositionBets(parsedCp.currentPositionBets);
              }
            }
          }
        } catch { }
      }
    }
  }, []);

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

  // ── Fetch Match & Real-Time Parent Share Bets/Exposure ─────────────────────
  const fetchAllData = useCallback(async (silent = false) => {
    if (!matchId) return;
    if (!silent) setIsLoading(true);
    setError(null);

    const token = getAuthToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      const [resMatch, resBets, resExp, resCP, resCPBets] = await Promise.all([
        fetch(`${getApiUrl()}/api/matches/${matchId}`, { headers }).catch(() => null),
        fetch(`${getApiUrl()}/api/matches/${matchId}/bets`, { headers }).catch(() => null),
        fetch(`${getApiUrl()}/api/admin/match-exposure/${matchId}`, { headers }).catch(() => null),
        fetch(`${getApiUrl()}/api/admin/current-position`, { headers }).catch(() => null),
        fetch(`${getApiUrl()}/api/admin/current-position-bets`, { headers }).catch(() => null)
      ]);

      if (resMatch && resMatch.ok) {
        const dataMatch = await resMatch.json();
        setMatchData(dataMatch);
        // Keep ref in sync for socket matchId matching
        matchIdAltRef.current.roanuzMatchKey = dataMatch?.roanuzMatchKey ? String(dataMatch.roanuzMatchKey) : null;
        matchIdAltRef.current.oddsApiEventId = dataMatch?.oddsApiEventId ? String(dataMatch.oddsApiEventId) : null;
      }

      if (resBets && resBets.ok) {
        const dataBets = await resBets.json();
        setBetsData(dataBets);
      }

      if (resExp && resExp.ok) {
        const dataExp = await resExp.json();
        setAdminExposureData(dataExp);
      }

      let nextCPList = null;
      let nextCPBets = null;
      if (resCP && resCP.ok) {
        const dataCP = await resCP.json();
        nextCPList = Array.isArray(dataCP) ? dataCP : [];
        setCurrentPositionList(nextCPList);
      }

      if (resCPBets && resCPBets.ok) {
        const dataCPBets = await resCPBets.json();
        nextCPBets = Array.isArray(dataCPBets) ? dataCPBets : [];
        setCurrentPositionBets(nextCPBets);
      }

      if (typeof window !== "undefined" && (nextCPList || nextCPBets)) {
        try {
          const raw = localStorage.getItem("user_session");
          const uname = raw ? String(JSON.parse(raw)?.username || "").toLowerCase() : "";
          if (uname && matchId) {
            const key = `bpx_cp_detail_${uname}_${matchId}`;
            const prev = JSON.parse(sessionStorage.getItem(key) || "{}");
            sessionStorage.setItem(key, JSON.stringify({
              currentPositionList: nextCPList ?? prev.currentPositionList ?? [],
              currentPositionBets: nextCPBets ?? prev.currentPositionBets ?? [],
            }));
          }
        } catch { }
      }
    } catch (err) {
      console.error("[MatchDetailAdminView] Fetch error:", err);
      if (!silent) setError("Network error loading match details");
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [matchId, getAuthToken]);

  // Initial fetch and auto-polling interval
  useEffect(() => {
    fetchAllData();
    const interval = setInterval(() => fetchAllData(true), 4000);
    return () => clearInterval(interval);
  }, [fetchAllData]);

  // ── Real-Time Socket.IO Updates (Odds, Scores, Fancy, Figure, Even/Odd, Bets) ──
  useEffect(() => {
    if (!matchId) return;
    if (isServerlessBackend()) return;
    const apiUrl = getApiUrl();

    const socket = io(apiUrl, {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 5
    });

    // 1. Live Market Odds Updates
    const handleMarketOddsUpdate = (data) => {
      const incomingId = String(data.matchId ?? data.matchIdNum ?? "");
      if (String(matchId) === incomingId) {
        if (typeof data.ballChaloo === "boolean") {
          setIsBallChaloo(data.ballChaloo);
        }
        if (data.marketStatus && !data.runners) {
          setMatchData((prev) => ({
            ...(prev || {}),
            marketStatus: data.marketStatus,
            bookmakerMarketStatus: data.bookmakerMarketStatus || data.marketStatus
          }));
          return;
        }
        const runnerA = data.runners?.[0];
        const runnerB = data.runners?.[1];
        const bmRunnerA = data.bookmakerRunners?.[0];
        const bmRunnerB = data.bookmakerRunners?.[1];

        setMatchData((prev) => ({
          ...(prev || {}),
          marketStatus: data.marketStatus || prev?.marketStatus || "OPEN",
          backOddsA: runnerA?.back ?? prev?.backOddsA,
          layOddsA: runnerA?.lay ?? prev?.layOddsA,
          backOddsB: runnerB?.back ?? prev?.backOddsB,
          layOddsB: runnerB?.lay ?? prev?.layOddsB,
          depthBackA: runnerA?.depthBack ?? prev?.depthBackA,
          depthLayA: runnerA?.depthLay ?? prev?.depthLayA,
          depthBackB: runnerB?.depthBack ?? prev?.depthBackB,
          depthLayB: runnerB?.depthLay ?? prev?.depthLayB,
          bookmakerBackA: bmRunnerA?.back ?? prev?.bookmakerBackA,
          bookmakerLayA: bmRunnerA?.lay ?? prev?.bookmakerLayA,
          bookmakerBackB: bmRunnerB?.back ?? prev?.bookmakerBackB,
          bookmakerLayB: bmRunnerB?.lay ?? prev?.bookmakerLayB,
          bookmakerDepthBackA: bmRunnerA?.depthBack ?? prev?.bookmakerDepthBackA,
          bookmakerDepthLayA: bmRunnerA?.depthLay ?? prev?.bookmakerDepthLayA,
          bookmakerDepthBackB: bmRunnerB?.depthBack ?? prev?.bookmakerDepthBackB,
          bookmakerDepthLayB: bmRunnerB?.depthLay ?? prev?.bookmakerDepthLayB,
          bookmakerMarketStatus: data.bookmakerMarketStatus || prev?.bookmakerMarketStatus || "OPEN",
          ballChaloo: typeof data.ballChaloo === "boolean" ? data.ballChaloo : prev?.ballChaloo
        }));
      }
    };

    // 2. Direct Odds Updated Event
    const handleOddsUpdated = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          marketStatus: data.marketStatus || prev?.marketStatus || "OPEN",
          backOddsA: data.teamABack ?? prev?.backOddsA,
          layOddsA: data.teamALay ?? prev?.layOddsA,
          backOddsB: data.teamBBack ?? prev?.backOddsB,
          layOddsB: data.teamBLay ?? prev?.layOddsB,
          depthBackA: data.depthBackA ?? prev?.depthBackA,
          depthLayA: data.depthLayA ?? prev?.depthLayA,
          depthBackB: data.depthBackB ?? prev?.depthBackB,
          depthLayB: data.depthLayB ?? prev?.depthLayB,
          bookmakerBackA: data.bookmakerBackA ?? prev?.bookmakerBackA,
          bookmakerLayA: data.bookmakerLayA ?? prev?.bookmakerLayA,
          bookmakerBackB: data.bookmakerBackB ?? prev?.bookmakerBackB,
          bookmakerLayB: data.bookmakerLayB ?? prev?.bookmakerLayB,
          bookmakerMarketStatus: data.bookmakerMarketStatus || prev?.bookmakerMarketStatus || "OPEN",
          ballChaloo: typeof data.ballChaloo === "boolean" ? data.ballChaloo : prev?.ballChaloo
        }));
      }
    };

    // 3. Bookmaker Odds Update
    const handleBookmakerUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          bookmakerBackA: data.bookmakerBackA ?? prev?.bookmakerBackA,
          bookmakerLayA: data.bookmakerLayA ?? prev?.bookmakerLayA,
          bookmakerBackB: data.bookmakerBackB ?? prev?.bookmakerBackB,
          bookmakerLayB: data.bookmakerLayB ?? prev?.bookmakerLayB,
          bookmakerDepthBackA: data.bookmakerDepthBackA ?? prev?.bookmakerDepthBackA,
          bookmakerDepthLayA: data.bookmakerDepthLayA ?? prev?.bookmakerDepthLayA,
          bookmakerDepthBackB: data.bookmakerDepthBackB ?? prev?.bookmakerDepthBackB,
          bookmakerDepthLayB: data.bookmakerDepthLayB ?? prev?.bookmakerDepthLayB,
          bookmakerMarketStatus: data.bookmakerMarketStatus ?? prev?.bookmakerMarketStatus ?? "OPEN"
        }));
      }
    };

    // 4. Toss Odds Update
    const handleTossUpdate = (data) => {
      const incomingId = String(data.matchId ?? "").trim().toLowerCase();
      const currentId = String(matchId ?? "").trim().toLowerCase();
      const isSameMatch = incomingId === currentId || incomingId.replace(/^id/, '') === currentId.replace(/^id/, '');
      if (isSameMatch) {
        const declaredWinner = data.tossWinner;
        const isSettledNow = Boolean(data.tossSettled || declaredWinner);

        if (isSettledNow && !initialTossSettledRef.current && !tossAutoRemoved) {
          setTossLiveNotification({ winner: declaredWinner || 'Winner', secondsLeft: 4 });
        }

        setMatchData((prev) => ({
          ...(prev || {}),
          tossBackA: data.tossBackA !== undefined ? data.tossBackA : prev?.tossBackA,
          tossLayA: data.tossLayA !== undefined ? data.tossLayA : prev?.tossLayA,
          tossBackB: data.tossBackB !== undefined ? data.tossBackB : prev?.tossBackB,
          tossLayB: data.tossLayB !== undefined ? data.tossLayB : prev?.tossLayB,
          tossDepthBackA: data.tossDepthBackA !== undefined ? data.tossDepthBackA : prev?.tossDepthBackA,
          tossDepthLayA: data.tossDepthLayA !== undefined ? data.tossDepthLayA : prev?.tossDepthLayA,
          tossDepthBackB: data.tossDepthBackB !== undefined ? data.tossDepthBackB : prev?.tossDepthBackB,
          tossDepthLayB: data.tossDepthLayB !== undefined ? data.tossDepthLayB : prev?.tossDepthLayB,
          tossMarketStatus: data.tossMarketStatus !== undefined ? data.tossMarketStatus : prev?.tossMarketStatus,
          tossWinner: data.tossWinner !== undefined ? data.tossWinner : prev?.tossWinner,
          tossDecision: data.tossDecision !== undefined ? data.tossDecision : prev?.tossDecision,
          tossSettled: data.tossSettled !== undefined ? data.tossSettled : prev?.tossSettled,
          tossSettledAt: data.tossSettledAt !== undefined ? data.tossSettledAt : (data.tossSettled ? new Date().toISOString() : prev?.tossSettledAt)
        }));
        if (data.tossWinner || data.tossSettled || data.tossMarketStatus === 'CLOSED') {
          fetchAllData(true);
        }
      }
    };

    // 5. Fancy Markets Update
    const handleFancyUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        if (typeof data.ballChaloo === "boolean") {
          setIsBallChaloo(data.ballChaloo);
        }
        setMatchData((prev) => ({
          ...(prev || {}),
          ...(typeof data.ballChaloo === "boolean" ? { ballChaloo: data.ballChaloo } : {}),
          fancyMarkets: data.fancyMarkets ?? prev?.fancyMarkets
        }));
      }
    };

    const handleBallEventUpdate = (data) => {
      if (!isSameMatch(data?.matchId, matchId) && !isSameMatch(data?.altMatchId, matchId)) return;
      const isChaloo = Boolean(data?.ballChaloo === true || String(data?.event || "").toUpperCase().includes("BALL CHALOO"));
      if (isChaloo) {
        setIsBallChaloo(true);
        setMatchData((prev) => ({
          ...(prev || {}),
          ballChaloo: true,
          bookmakerMarketStatus: "SUSPENDED",
        }));
        if (soundEnabledRef.current) {
          speakBallCallout(data?.speakText || BALL_CHALOO_CALLOUT.speech, {
            tone: BALL_CHALOO_CALLOUT.tone,
            enabled: true,
            audioClip: data?.audioClip || BALL_CHALOO_CALLOUT.audioClip,
            apiUrl: getApiUrl(),
          });
        }
      } else if (data?.ballChaloo === false) {
        setIsBallChaloo(false);
        setMatchData((prev) => ({
          ...(prev || {}),
          ballChaloo: false,
          bookmakerMarketStatus: prev?.bookmakerMarketStatus === "SUSPENDED" ? "OPEN" : prev?.bookmakerMarketStatus,
        }));
      }
    };

    // 6. Figure Markets Update
    const handleFigureUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          figureMarkets: data.figureMarkets ?? prev?.figureMarkets
        }));
      }
    };

    // 7. Even/Odd Markets Update
    const handleEvenOddUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          evenOddMarkets: data.evenOddMarkets ?? prev?.evenOddMarkets
        }));
      }
    };

    // 8. Tied Match Market Update
    const handleTiedMatchUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          tiedMatchMarket: data.tiedMatchMarket ?? prev?.tiedMatchMarket
        }));
      }
    };

    // 8b. Betfair Fancy Market Update
    const handleBetfairFancyUpdate = (data) => {
      const incomingId = String(data.matchId ?? "");
      if (String(matchId) === incomingId) {
        setMatchData((prev) => ({
          ...(prev || {}),
          betfairFancyMarkets: data.betfairFancyMarkets ?? prev?.betfairFancyMarkets
        }));
      }
    };

    // 9. Match Record Update
    const handleMatchUpdate = (data) => {
      if (String(data.matchId) === String(matchId)) {
        fetchAllData(true);
      }
    };

    // 10. Live Cricket Score Update
    const isSameMatch = (incomingId, currentId) => {
      if (!incomingId || !currentId) return false;
      const a = String(incomingId).trim();
      const b = String(currentId).trim();
      // Direct match or stripped-prefix match
      if (a === b || a.replace(/^id/, '') === b.replace(/^id/, '')) return true;
      // Also check against roanuzMatchKey and oddsApiEventId via ref (avoids socket reconnection)
      const rzKey = matchIdAltRef.current.roanuzMatchKey;
      const oaId = matchIdAltRef.current.oddsApiEventId;
      if (rzKey && (a === rzKey || a.replace(/^id/, '') === rzKey)) return true;
      if (oaId && (a === oaId || a.replace(/^id/, '') === oaId.replace(/^id/, ''))) return true;
      return false;
    };

    const handleScoreUpdate = (data) => {
      if (isSameMatch(data.matchId, matchId)) {
        setMatchData((prev) => ({
          ...(prev || {}),
          status: data.status || prev?.status || 'live',
          tossWinner: data.tossWinner ?? prev?.tossWinner,
          tossDecision: data.tossDecision ?? prev?.tossDecision,
          tossMarketStatus: (data.tossMarketStatus === 'CLOSED' || data.tossWinner || data.tossDecision) ? 'CLOSED' : prev?.tossMarketStatus,
          tossSettled: (data.tossSettled || data.tossWinner || data.tossMarketStatus === 'CLOSED') ? true : prev?.tossSettled,
          ...(data.tossWinner || data.tossDecision || data.tossMarketStatus === 'CLOSED'
            ? { tossBackA: null, tossLayA: null, tossBackB: null, tossLayB: null }
            : {}),
          score: {
            ...(prev?.score || {}),
            teamA_runs: data.teamA_runs ?? prev?.score?.teamA_runs,
            teamB_runs: data.teamB_runs ?? prev?.score?.teamB_runs,
            teamA_wickets: data.teamA_wickets ?? prev?.score?.teamA_wickets,
            teamB_wickets: data.teamB_wickets ?? prev?.score?.teamB_wickets,
            overs: data.overs ?? prev?.score?.overs,
            wickets: data.wickets ?? prev?.score?.wickets,
            target: data.target ?? prev?.score?.target,
            runRate: data.runRate ?? data.crr ?? prev?.score?.runRate ?? prev?.score?.crr,
            reqRunRate: data.reqRunRate ?? prev?.score?.reqRunRate,
            thisOver: data.thisOver ?? prev?.score?.thisOver,
            remRuns: data.remRuns ?? prev?.score?.remRuns,
            remBalls: data.remBalls ?? prev?.score?.remBalls,
            overRuns: data.overRuns ?? prev?.score?.overRuns,
            battingTeam: data.battingTeam ?? prev?.score?.battingTeam,
            battingTeamName: data.battingTeamName ?? prev?.score?.battingTeamName,
            statusText: data.statusText ?? prev?.score?.statusText,
            playStatus: data.playStatus ?? prev?.score?.playStatus,
            isInningsBreak: typeof data.isInningsBreak === 'boolean' ? data.isInningsBreak : prev?.score?.isInningsBreak,
            batsmen: data.batsmen ?? prev?.score?.batsmen,
            bowler: data.bowler ?? prev?.score?.bowler,
            lastBall: data.lastBall ?? prev?.score?.lastBall,
            periods: data.periods ?? prev?.score?.periods,
            lastUpdated: new Date()
          }
        }));
      }
    };

    socket.on("market_odds_update", handleMarketOddsUpdate);
    socket.on("odds_updated", handleOddsUpdated);
    socket.on("bookmaker_odds_update", handleBookmakerUpdate);
    socket.on("toss_odds_update", handleTossUpdate);
    socket.on("toss_settled", handleTossUpdate);
    socket.on("fancy_market_update", handleFancyUpdate);
    socket.on("figure_market_update", handleFigureUpdate);
    socket.on("even_odd_market_update", handleEvenOddUpdate);
    socket.on("tied_match_market_update", handleTiedMatchUpdate);
    socket.on("betfair_fancy_market_update", handleBetfairFancyUpdate);
    socket.on("live_score_update", handleScoreUpdate);
    socket.on("ball_event_update", handleBallEventUpdate);
    socket.on("match_updated", handleMatchUpdate);
    socket.on("bet_placed", () => fetchAllData(true));
    socket.on("bet_settled", () => fetchAllData(true));
    socket.on("match_settled", () => fetchAllData(true));
    socket.on("wallet_updated", () => fetchAllData(true));

    return () => {
      socket.off("market_odds_update", handleMarketOddsUpdate);
      socket.off("odds_updated", handleOddsUpdated);
      socket.off("bookmaker_odds_update", handleBookmakerUpdate);
      socket.off("toss_odds_update", handleTossUpdate);
      socket.off("toss_settled", handleTossUpdate);
      socket.off("fancy_market_update", handleFancyUpdate);
      socket.off("figure_market_update", handleFigureUpdate);
      socket.off("even_odd_market_update", handleEvenOddUpdate);
      socket.off("tied_match_market_update", handleTiedMatchUpdate);
      socket.off("betfair_fancy_market_update", handleBetfairFancyUpdate);
      socket.off("live_score_update", handleScoreUpdate);
      socket.off("ball_event_update", handleBallEventUpdate);
      socket.off("match_updated", handleMatchUpdate);
      socket.disconnect();
    };
  }, [matchId, fetchAllData]);

  // ── Match Info Helpers ───────────────────────────────────────────────────
  const matchName = useMemo(() => {
    if (matchData?.name) return matchData.name;
    if (matchData?.teamA && matchData?.teamB) return `${matchData.teamA} v ${matchData.teamB}`;
    if (betsData?.matchName) return betsData.matchName;
    const cpMatch = currentPositionList.find(
      (p) => String(p.matchId) === String(matchId) || p.matchName
    );
    if (cpMatch?.matchName) return cpMatch.matchName;
    return "Cricket Match";
  }, [matchData, betsData, currentPositionList, matchId]);

  const teamA = useMemo(() => {
    if (matchData?.teamA) return matchData.teamA;
    if (matchName.includes(" v ")) return matchName.split(" v ")[0]?.trim();
    if (matchName.includes(" vs ")) return matchName.split(" vs ")[0]?.trim();
    return "Team A";
  }, [matchData?.teamA, matchName]);

  const teamB = useMemo(() => {
    if (matchData?.teamB) return matchData.teamB;
    if (matchName.includes(" v ")) return matchName.split(" v ")[1]?.trim();
    if (matchName.includes(" vs ")) return matchName.split(" vs ")[1]?.trim();
    return "Team B";
  }, [matchData?.teamB, matchName]);

  const shortA = useMemo(() => teamA.slice(0, 4).toUpperCase(), [teamA]);
  const shortB = useMemo(() => teamB.slice(0, 4).toUpperCase(), [teamB]);

  // Status computation (universal T10/T20/ODI/Test innings-break protection)
  const isInningsBreak = isMatchInInningsBreak(matchData);
  const isCompleted = isMatchTrulyCompleted(matchData);
  const winner = isInningsBreak ? null : (matchData?.winner || null);
  const isLive = Boolean(isInningsBreak || (matchData && (matchData.status === "live" || matchData.inplay === true))) && !isCompleted;
  const isSuspended = Boolean(matchData?.marketStatus === "SUSPENDED" || matchData?.isSuspended === true || matchData?.status === "suspended");

  const isRunnerWinner = useCallback((runnerName) => {
    if (!isCompleted || !winner || !runnerName) return false;
    const cleanR = runnerName.replace(/\s+bm$/i, '').trim().toLowerCase();
    const cleanW = String(winner).replace(/\s+bm$/i, '').trim().toLowerCase();
    return cleanR === cleanW || cleanR.includes(cleanW) || cleanW.includes(cleanR);
  }, [isCompleted, winner]);

  // Volume format helper
  const formatVol = (val, fallback = "100") => {
    if (!val) return fallback;
    const num = Number(val);
    if (isNaN(num)) return String(val);
    if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
    if (num >= 1000) return (num / 1000).toFixed(1) + "K";
    return String(num);
  };


  // ── Cricket Score Computation ─────────────────────────────────────────────
  const scoreData = useMemo(() => {
    const sc = matchData?.score || {};

    const parseTeam = (rawRuns, fallbackWickets = 0) => {
      const fbW = Number(fallbackWickets) || 0;
      if (!rawRuns || rawRuns === "0/0" || rawRuns === "0-0" || rawRuns === "0") {
        return { runs: 0, wickets: fbW, text: `0-${fbW}` };
      }
      const str = String(rawRuns).trim();
      if (str.includes("/")) {
        const [r, w] = str.split("/");
        return { runs: Number(r) || 0, wickets: Number(w !== undefined && w !== '' ? w : fbW), text: `${r || 0}-${w || fbW}` };
      }
      if (str.includes("-")) {
        const [r, w] = str.split("-");
        return { runs: Number(r) || 0, wickets: Number(w !== undefined && w !== '' ? w : fbW), text: `${r || 0}-${w || fbW}` };
      }
      return { runs: Number(str) || 0, wickets: fbW, text: `${str}-${fbW}` };
    };

    const parsedA = parseTeam(sc.teamA_runs, sc.teamA_wickets ?? (sc.battingTeam === 'teamA' ? sc.wickets : 0));
    const parsedB = parseTeam(sc.teamB_runs, sc.teamB_wickets ?? (sc.battingTeam === 'teamB' ? sc.wickets : 0));

    let target = Number(sc.target) || 0;
    if (!target && parsedB.runs > 0 && parsedA.runs > parsedB.runs) {
      target = parsedA.runs + 1;
    } else if (!target && parsedA.runs > 0 && parsedB.runs > parsedA.runs) {
      target = parsedB.runs + 1;
    }

    const isBattingB = sc.battingTeam === 'teamB' || (target > 0 && parsedA.runs >= parsedB.runs && sc.battingTeam !== 'teamA');
    const isBattingA = sc.battingTeam === 'teamA' || (!isBattingB && parsedA.runs > 0);
    const isChasingA = Boolean(target > 0 && isBattingA);
    const rawOvers = String(sc.overs || "0.0");
    const displayOvers = rawOvers === "0.0" ? "0.0" : rawOvers;
    const crr = sc.runRate || sc.crr || "0.00";

    let remRuns = sc.remRuns;
    let remBalls = sc.remBalls;
    let rrr = sc.reqRunRate || "0.00";

    if (target > 0) {
      if (remRuns === undefined || remRuns === null || remRuns === 0) {
        remRuns = Math.max(0, target - (isChasingA ? parsedA.runs : parsedB.runs));
      }
      if (remBalls === undefined || remBalls === null || remBalls === 0) {
        const parts = displayOvers.split(".");
        const bowled = (parseInt(parts[0], 10) || 0) * 6 + (parseInt(parts[1], 10) || 0);
        remBalls = Math.max(0, 120 - bowled);
      }
      if (remBalls > 0 && (rrr === "0.00" || !rrr)) {
        rrr = (remRuns / (remBalls / 6)).toFixed(2);
      }
    }

    let thisOverList = [];
    if (Array.isArray(sc.thisOver) && sc.thisOver.length > 0) {
      thisOverList = sc.thisOver;
    } else if (typeof sc.thisOver === "string" && sc.thisOver.trim()) {
      if (sc.thisOver.includes(" ")) {
        thisOverList = sc.thisOver.trim().split(/\s+/);
      } else if (sc.thisOver.includes(",")) {
        thisOverList = sc.thisOver.split(",").map((s) => s.trim());
      } else {
        thisOverList = sc.thisOver.trim().split("");
      }
    }
    thisOverList = thisOverList
      .map((b) => String(b ?? "").trim().replace(/^(\d+)B$/i, "$1"))
      .filter(Boolean)
      .slice(-6);

    return {
      parsedA,
      parsedB,
      isChasingA,
      displayOvers,
      crr,
      rrr,
      target,
      remRuns,
      remBalls,
      thisOverList,
      prevOverList: (Array.isArray(sc.prevOver) ? sc.prevOver : []).map((b) => String(b ?? "").trim().replace(/^(\d+)B$/i, "$1")).filter(Boolean),
      lastBall: sc.lastBall || "",
      innings: Number(sc.innings) || 1,
      isBattingA,
      isBattingB,
      periods: sc.periods || null
    };
  }, [matchData?.score]);

  useEffect(() => {
    return attachAutoAudioUnlockListeners();
  }, []);

  useEffect(() => {
    if (!matchData?.score) return;
    const activeScore = scoreData.isBattingB ? scoreData.parsedB : scoreData.parsedA;
    const curRuns = Number(activeScore?.runs) || 0;
    const curWickets = Number(activeScore?.wickets) || 0;
    const curBalls = oversToTotalBalls(scoreData.displayOvers);
    const curThisOverKey = scoreData.thisOverList.join(" ");
    const nextSig = buildDeliverySignature({
      matchId,
      innings: scoreData.innings,
      overs: scoreData.displayOvers,
      runs: curRuns,
      wickets: curWickets,
      thisOverList: scoreData.thisOverList,
    });

    const prev = adminBallTrackerRef.current;
    const isSameTracking = prev.matchId === matchId && prev.initialized;
    const sameInnings = isSameTracking && prev.innings === scoreData.innings;
    const thisOverChanged = sameInnings && curThisOverKey !== prev.thisOverKey;
    const runsDelta = sameInnings ? Math.max(0, curRuns - prev.runs) : 0;
    const wicketsDelta = sameInnings ? Math.max(0, curWickets - prev.wickets) : 0;
    const ballsDelta = sameInnings ? Math.max(0, curBalls - prev.balls) : 0;
    const hasScoreAdvance = sameInnings && (runsDelta > 0 || wicketsDelta > 0 || ballsDelta > 0);

    const resolved = resolveBallCallout({
      thisOverList: scoreData.thisOverList,
      prevOverList: scoreData.prevOverList,
      lastBall: scoreData.lastBall,
      overs: scoreData.displayOvers,
      delta: sameInnings ? { thisOverChanged, hasScoreAdvance, runsDelta, wicketsDelta, ballsDelta } : null,
    });
    setAdminBallCallout(resolved);

    const isNewDelivery = isSameTracking && nextSig !== prev.sig && (thisOverChanged || hasScoreAdvance);
    adminBallTrackerRef.current = {
      matchId,
      initialized: true,
      sig: nextSig,
      innings: scoreData.innings,
      runs: curRuns,
      wickets: curWickets,
      balls: curBalls,
      thisOverKey: curThisOverKey,
    };

    const liveStatus = matchData?.status === "live" || matchData?.inplay === true;
    const completedStatus = matchData?.status === "completed" || Boolean(matchData?.winner);
    if (isNewDelivery && liveStatus && !completedStatus && soundEnabled && resolved?.speech) {
      setIsBallChaloo(false);
      speakBallCallout(resolved.speech, {
        tone: resolved.tone,
        enabled: true,
        audioClip: getAudioClipForLabel(resolved.label),
        apiUrl: getApiUrl(),
      });
    }
  }, [
    matchId,
    matchData?.score,
    matchData?.status,
    matchData?.inplay,
    matchData?.winner,
    soundEnabled,
    scoreData,
  ]);

  // ── Retrieve Runner Net Exposure Strictly Isolated Per Market ─────────────
  const getRunnerExposure = useCallback(
    (runnerName, marketType = null) => {
      if (!runnerName) return 0;
      const norm = runnerName.trim().toLowerCase();
      const resolvedType = marketType || (
        norm.includes('to win the toss')
          ? 'toss'
          : norm.endsWith('_bm')
            ? 'bookmaker'
            : norm.startsWith('tied_')
              ? 'tied_match'
              : null
      );

      // 1. Direct from Current Position (Authoritative Parent Share)
      const cpItems = currentPositionList.filter(
        (p) =>
          String(p.matchId) === String(matchId) ||
          (p.matchName && matchName && p.matchName.toLowerCase() === matchName.toLowerCase())
      );

      for (const item of cpItems) {
        if (resolvedType && item.marketType && item.marketType !== resolvedType) continue;
        const itemNorm = String(item.name || '').trim().toLowerCase();
        if (!itemNorm) continue;
        if (resolvedType === 'toss') {
          if (itemNorm === norm || (item.marketType === 'toss' && norm.startsWith(`${itemNorm} to win the toss`))) {
            return item.amount != null ? item.amount : 0;
          }
          continue;
        }
        if (resolvedType === 'bookmaker') {
          if (itemNorm === norm || `${itemNorm}_bm` === norm) {
            return item.amount != null ? item.amount : 0;
          }
          continue;
        }
        if (resolvedType === 'match_odds') {
          if (itemNorm === norm && !itemNorm.includes('to win the toss') && !itemNorm.endsWith('_bm')) {
            return item.amount != null ? item.amount : 0;
          }
          continue;
        }
        if (itemNorm === norm) {
          return item.amount != null ? item.amount : 0;
        }
      }

      // 2. From exposure endpoints (prefer market-isolated exposureByMarket when present)
      if (resolvedType && betsData?.exposureByMarket?.[resolvedType]) {
        const marketMap = betsData.exposureByMarket[resolvedType];
        if (marketMap[runnerName] !== undefined && marketMap[runnerName] !== null) {
          return marketMap[runnerName];
        }
        for (const [k, v] of Object.entries(marketMap)) {
          if (k.trim().toLowerCase() === norm && v !== undefined && v !== null) return v;
        }
        return 0;
      }

      const sources = [betsData?.adminExposure, betsData?.exposure, adminExposureData?.exposure];
      const testKeys = resolvedType === 'toss'
        ? [runnerName, norm]
        : resolvedType === 'bookmaker'
          ? [runnerName, `${runnerName}_bm`, norm, `${norm}_bm`]
          : resolvedType === 'match_odds'
            ? [runnerName, norm]
            : resolvedType === 'tied_match'
              ? [runnerName, norm, `tied_${norm}`]
              : resolvedType === 'figure'
                ? [runnerName, `digit_${runnerName}`]
                : [runnerName, norm];

      for (const src of sources) {
        if (!src) continue;
        for (const k of testKeys) {
          if (src[k] !== undefined && src[k] !== 0) return src[k];
        }
        for (const [k, v] of Object.entries(src)) {
          const kNorm = k.trim().toLowerCase();
          if (resolvedType === 'match_odds' && (kNorm.includes('to win the toss') || kNorm.endsWith('_bm'))) continue;
          if (resolvedType === 'toss' && !kNorm.includes('to win the toss')) continue;
          if (resolvedType === 'bookmaker' && !kNorm.endsWith('_bm')) continue;
          if ((kNorm === norm || (resolvedType === 'bookmaker' && kNorm === `${norm}_bm`)) && v !== 0) return v;
        }
      }

      return 0;
    },
    [currentPositionList, matchId, matchName, betsData, adminExposureData]
  );

  // ── Render Runner Exposure (Bold Green for Profit, Bold Red for Loss) ────
  const renderRunnerExposure = useCallback(
    (runnerName, marketType = null) => {
      const exp = getRunnerExposure(runnerName, marketType);
      if (exp === null || exp === undefined || isNaN(exp) || exp === 0) return null;

      const isNegative = exp < 0;
      const isPositive = exp > 0;
      const formatted = Math.abs(Math.round(exp)).toLocaleString("en-IN");

      return (
        <div
          className={`text-[12px] sm:text-[13px] font-extrabold mt-0.5 tracking-tight tabular-nums ${
            isNegative ? "text-[#dc2626]" : "text-[#047857]"
          }`}
        >
          {isNegative ? `-${formatted}` : `+${formatted}`}
        </div>
      );
    },
    [getRunnerExposure]
  );

  // ── Render Fancy Exposure ────────────────────────────────────────────────
  const renderFancyExposure = useCallback((marketName) => {
    if (!marketName) return null;
    const norm = marketName.trim().toLowerCase();

    const getExposureVal = (subKey) => {
      const target = `${norm}_${subKey}`;
      const sources = [betsData?.adminExposure, betsData?.exposure, adminExposureData?.exposure];
      for (const src of sources) {
        if (!src) continue;
        for (const [k, v] of Object.entries(src)) {
          if (k.trim().toLowerCase() === target && v !== 0 && !isNaN(v)) return v;
        }
      }
      return undefined;
    };

    const yesVal = getExposureVal('yes');
    const noVal = getExposureVal('no');

    if (yesVal !== undefined && noVal !== undefined && (yesVal !== 0 || noVal !== 0)) {
      return (
        <div className="flex flex-col">
          <div className="text-[12px] font-extrabold mt-0.5 flex items-center gap-1.5 tabular-nums">
            <span className={yesVal >= 0 ? "text-[#047857]" : "text-[#dc2626]"}>
              {yesVal >= 0 ? `+${Math.round(yesVal).toLocaleString("en-IN")}` : `-${Math.abs(Math.round(yesVal)).toLocaleString("en-IN")}`}
            </span>
            <span className="text-slate-400">/</span>
            <span className={noVal >= 0 ? "text-[#047857]" : "text-[#dc2626]"}>
              {noVal >= 0 ? `+${Math.round(noVal).toLocaleString("en-IN")}` : `-${Math.abs(Math.round(noVal)).toLocaleString("en-IN")}`}
            </span>
          </div>
          <span className="text-[10px] font-bold text-[#0e7490] hover:underline cursor-pointer mt-0.5">Book</span>
        </div>
      );
    }

    const singleExp = getRunnerExposure(marketName, 'fancy');
    if (singleExp !== 0 && singleExp !== null && singleExp !== undefined) {
      const isNeg = singleExp < 0;
      return (
        <div className="flex flex-col">
          <div className={`text-[12px] font-extrabold mt-0.5 tabular-nums ${isNeg ? "text-[#dc2626]" : "text-[#047857]"}`}>
            {isNeg ? `-${Math.abs(Math.round(singleExp)).toLocaleString("en-IN")}` : `+${Math.round(singleExp).toLocaleString("en-IN")}`}
          </div>
          <span className="text-[10px] font-bold text-[#0e7490] hover:underline cursor-pointer mt-0.5">Book</span>
        </div>
      );
    }

    return <span className="text-[11px] font-extrabold text-[#0e7490] hover:underline cursor-pointer mt-0.5">Book</span>;
  }, [betsData, adminExposureData, getRunnerExposure]);

  // ── Render Digit Exposure (Figure) ───────────────────────────────────────
  const renderDigitExposure = useCallback((marketName, digit) => {
    const keys = [
      `${marketName} - Digit ${digit}`,
      `${marketName}_${digit}`,
      `digit_${digit}`
    ];
    let exp = 0;
    for (const k of keys) {
      const val = getRunnerExposure(k, 'figure');
      if (val !== 0 && val !== undefined && !isNaN(val)) {
        exp = val;
        break;
      }
    }
    if (exp === 0 || exp === undefined || isNaN(exp)) return null;
    const isNegative = exp < 0;
    const formatted = Math.abs(Math.round(exp)).toLocaleString("en-IN");
    return (
      <div className={`text-[10px] font-extrabold py-0.5 border-t border-slate-200 text-center leading-none tracking-tight tabular-nums ${isNegative ? 'text-[#dc2626] bg-rose-50' : 'text-[#047857] bg-emerald-50'}`}>
        {isNegative ? `-${formatted}` : `+${formatted}`}
      </div>
    );
  }, [getRunnerExposure]);

  // ── Toss & Match Settlement Handlers ─────────────────────────────────────
  const handleDeclareWinner = async (winningTeam) => {
    if (
      !window.confirm(
        `Declare "${winningTeam}" as Match Winner? This will settle downline bets according to parent share.`
      )
    )
      return;
    const token = getAuthToken();
    try {
      const res = await fetch(`${getApiUrl()}/api/admin/declare-match-winner`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ matchId, winningTeam })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        alert(`Match settled successfully: ${winningTeam}`);
        fetchAllData(false);
      } else {
        alert(data.error || "Failed to settle match");
      }
    } catch {
      alert("Error settling match");
    }
  };

  const handleDeclareTossWinner = async (tossWinner) => {
    if (!window.confirm(`Declare "${tossWinner}" as Toss Winner? This will immediately settle all toss bets across hierarchy.`)) return;
    try {
      const token = getAuthToken();
      const res = await fetch(`${getApiUrl()}/api/admin/declare-toss-winner`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ matchId, tossWinner })
      });
      const resData = await res.json();
      if (res.ok && resData.success) {
        setTossLiveNotification({ winner: tossWinner, secondsLeft: 4 });
        fetchAllData(false);
      } else {
        alert(resData.error || "Failed to declare toss winner");
      }
    } catch (e) {
      alert("Error declaring toss winner");
    }
  };

  const handleBackToPositions = () => {
    router.push(`/${role}/current-position`);
  };

  const formatTimeSince = (timestamp) => {
    if (!timestamp) return '';
    const elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000));
    if (elapsedSec < 60) return `${elapsedSec}s ago`;
    const mins = Math.floor(elapsedSec / 60);
    const remSec = elapsedSec % 60;
    return `${mins}m ${remSec}s ago`;
  };

  const handleToggleManualHold = async (marketName, currentIsHeld) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${getApiUrl()}/api/admin/market/${matchData?.matchId || matchId}/manual-hold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ name: marketName, isHeld: !currentIsHeld })
      });
      const data = await res.json();
      if (data.success && data.updatedSections) {
        setMatchData(prev => ({
          ...prev,
          ...data.updatedSections
        }));
      }
    } catch (err) {
      console.error('Failed to toggle manual hold:', err);
    }
  };

  // Header user info stats
  const totalMarketExposure = useMemo(() => {
    const expA = getRunnerExposure(teamA, 'match_odds');
    const expB = getRunnerExposure(teamB, 'match_odds');
    const worstMo = Math.min(expA, expB);
    return worstMo < 0 ? worstMo : 0;
  }, [getRunnerExposure, teamA, teamB]);

  // Combined real matched & open bets
  const allMatchedBets = useMemo(() => {
    const fromBets = (betsData?.matchedBets || []).map((b) => ({ ...b, id: b.id || b._id }));
    const fromExp = (adminExposureData?.matchedBets || []).map((b) => ({ ...b, id: b.id || b._id }));
    const fromCP = currentPositionBets
      .filter((b) => String(b.matchId) === String(matchId))
      .map((b) => ({ ...b, id: b.id || b._id, parentStake: b.shareAmount || b.parentStake }));

    const map = new Map();
    [...fromBets, ...fromExp, ...fromCP].forEach((b) => {
      const k = String(b.id || `${b.runner}_${b.size}_${b.createdAt}`);
      if (!map.has(k)) map.set(k, b);
    });

    return Array.from(map.values());
  }, [betsData?.matchedBets, adminExposureData?.matchedBets, currentPositionBets, matchId]);

  const allOpenBets = useMemo(() => {
    const fromBets = betsData?.openBets || [];
    const fromExp = adminExposureData?.openBets || [];
    const map = new Map();
    [...fromBets, ...fromExp].forEach((b) => {
      const k = String(b.id || `${b.runner}_${b.size}`);
      if (!map.has(k)) map.set(k, b);
    });
    return Array.from(map.values());
  }, [betsData?.openBets, adminExposureData?.openBets]);

  const formatBetRunner = (bet) => {
    if (!bet?.runner) return "--";
    const isBookmaker = (bet.marketType || "").toLowerCase() === "bookmaker";
    const cleanRunner = bet.runner.replace(/\s+BM$/i, "").trim();
    if (isBookmaker) return `${cleanRunner} BM`;
    return bet.runner;
  };

  const displayUsername = userSession?.username || "admin";
  const displayRoleTitle = roleTitle || "Admin";
  const displayBalance = userSession?.balance != null ? Number(userSession.balance).toLocaleString("en-IN") : "0";
  const displayExposure = totalMarketExposure < 0 ? `-${Math.abs(Math.round(totalMarketExposure)).toLocaleString("en-IN")}` : "0";

  const matchDateFormatted = useMemo(() => {
    if (matchData?.startTime) {
      try {
        const d = new Date(matchData.startTime);
        return d.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit"
        });
      } catch { }
    }
    return "Today";
  }, [matchData?.startTime]);

  const elapsedFormatted = useMemo(() => {
    if (!matchData?.startTime) return "00:00:00";
    try {
      const start = new Date(matchData.startTime).getTime();
      const end = matchData?.lastUpdated ? new Date(matchData.lastUpdated).getTime() : Date.now();
      const diffSec = Math.max(0, Math.floor((end - start) / 1000));
      const hours = String(Math.floor(diffSec / 3600)).padStart(2, '0');
      const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
      const secs = String(diffSec % 60).padStart(2, '0');
      return `${hours}:${mins}:${secs}`;
    } catch {
      return "00:00:00";
    }
  }, [matchData?.startTime, matchData?.lastUpdated]);

  // Dynamic Runner Odds for Match Odds (leave empty side blank at BPExch winning stage)
  const formatMoPrice = (val) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? (n >= 100 ? String(Math.round(n)) : n.toFixed(2)) : "";
  };
  const runnerOddsA = useMemo(() => ({
    back: formatMoPrice(matchData?.backOddsA),
    lay: formatMoPrice(matchData?.layOddsA),
    backVol: Number(matchData?.backOddsA) > 0 ? formatVol(matchData?.depthBackA, "100") : "",
    layVol: Number(matchData?.layOddsA) > 0 ? formatVol(matchData?.depthLayA, "100") : ""
  }), [matchData]);

  const runnerOddsB = useMemo(() => ({
    back: formatMoPrice(matchData?.backOddsB),
    lay: formatMoPrice(matchData?.layOddsB),
    backVol: Number(matchData?.backOddsB) > 0 ? formatVol(matchData?.depthBackB, "100") : "",
    layVol: Number(matchData?.layOddsB) > 0 ? formatVol(matchData?.depthLayB, "100") : ""
  }), [matchData]);

  // Bookmaker Odds (preserves 0.5-paisa 3-decimal rates under 1.20 and empty sides at BPExch winning stage)
  const adminFallbackBm = deriveComplementaryBookmakerOdds({
    backOddsA: matchData?.backOddsA,
    layOddsA: matchData?.layOddsA,
    backOddsB: matchData?.backOddsB,
    layOddsB: matchData?.layOddsB,
    backOddsDraw: matchData?.backOddsDraw,
    layOddsDraw: matchData?.layOddsDraw,
    isTestMatch: isTestMatchFormat(matchData),
  });
  const formatBmPrice = (val) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? String(n) : "";
  };
  const hasServerBm = Boolean(
    matchData?.bookmakerMarketStatus !== "SUSPENDED" &&
    (
      (matchData?.bookmakerBackA != null && Number(matchData.bookmakerBackA) > 0) ||
      (matchData?.bookmakerLayA != null && Number(matchData.bookmakerLayA) > 0) ||
      (matchData?.bookmakerBackB != null && Number(matchData.bookmakerBackB) > 0) ||
      (matchData?.bookmakerLayB != null && Number(matchData.bookmakerLayB) > 0)
    )
  );
  const rawBmA = hasServerBm ? Number(matchData?.bookmakerBackA) : Number(adminFallbackBm.bmBackA);
  const rawBmAL = hasServerBm ? Number(matchData?.bookmakerLayA) : Number(adminFallbackBm.bmLayA);
  const rawBmB = hasServerBm ? Number(matchData?.bookmakerBackB) : Number(adminFallbackBm.bmBackB);
  const rawBmBL = hasServerBm ? Number(matchData?.bookmakerLayB) : Number(adminFallbackBm.bmLayB);
  const adminBmInvalid =
    !(rawBmA > 0 && rawBmAL > 0 && rawBmA < rawBmAL) ||
    !(rawBmB > 0 && rawBmBL > 0 && rawBmB < rawBmBL) ||
    Math.min(rawBmA, rawBmB) <= 1.05;
  const bmBackOddsA = adminBmInvalid ? "" : formatBmPrice(rawBmA);
  const bmLayOddsA = adminBmInvalid ? "" : formatBmPrice(rawBmAL);
  const bmBackOddsB = adminBmInvalid ? "" : formatBmPrice(rawBmB);
  const bmLayOddsB = adminBmInvalid ? "" : formatBmPrice(rawBmBL);
  useEffect(() => {
    if (typeof matchData?.ballChaloo === "boolean") {
      setIsBallChaloo(matchData.ballChaloo);
    }
  }, [matchData?.ballChaloo]);

  const effectiveAdminBallChaloo = Boolean(isBallChaloo && (matchData?.status === "live" || matchData?.inplay === true) && !(matchData?.status === "completed" || Boolean(matchData?.winner)));
  const displayedAdminCallout = effectiveAdminBallChaloo ? BALL_CHALOO_CALLOUT : adminBallCallout;
  const isBookmakerSuspended = matchData?.bookmakerMarketStatus === "SUSPENDED" || effectiveAdminBallChaloo || adminBmInvalid || (!hasServerBm && adminFallbackBm.bmStatus === "SUSPENDED");

  // Real cricket logic: if match is live, completed, or toss decided/closed, Toss is closed immediately
  const isUpcomingFutureMatch = matchData?.status === 'upcoming' && matchData?.startTime && new Date(matchData.startTime) > new Date() && !matchData?.tossWinner && !matchData?.tossDecision && matchData?.tossMarketStatus !== 'CLOSED';
  const isMatchLive = isLive || matchData?.status === 'live' || (matchData?.startTime && new Date() >= new Date(matchData.startTime));
  const isTossClosed = !isUpcomingFutureMatch && (isCompleted || isMatchLive || matchData?.tossMarketStatus === 'CLOSED' || Boolean(matchData?.tossWinner) || Boolean(matchData?.tossDecision));
  const isTossSuspended = matchData?.tossMarketStatus === "SUSPENDED";

  // Toss Settled Check: true if winner declared, tossSettled flag true, or match in-play and toss closed
  const isTossSettled = Boolean(
    matchData?.tossSettled || 
    matchData?.tossWinner || 
    (matchData?.tossMarketStatus === 'CLOSED' && (matchData?.status === 'live' || isCompleted || isMatchLive))
  );

  useEffect(() => {
    if (initialTossSettledRef.current === null && matchData) {
      initialTossSettledRef.current = isTossSettled;
    }
  }, [matchData, isTossSettled]);

  // Derive effective settled timestamp
  const effectiveSettledAt = useMemo(() => {
    if (!isTossSettled) return null;

    // In real cricket, the toss happens 30 minutes before the match start time.
    // If the match has a startTime, that is the definitive physical anchor for when the toss took place.
    if (matchData?.startTime) {
      const startMs = new Date(matchData.startTime).getTime();
      const tossScheduledMs = startMs - (30 * 60 * 1000);

      // If tossSettledAt is present and was recorded before start time, use it
      if (matchData?.tossSettledAt) {
        const settledMs = new Date(matchData.tossSettledAt).getTime();
        if (settledMs <= startMs) {
          return settledMs;
        }
      }

      // If match has started or is live, the toss took place at tossScheduledMs (~30m before start)
      if (Date.now() >= startMs || matchData?.status === 'live' || isMatchLive) {
        return tossScheduledMs;
      }
    }

    if (matchData?.tossSettledAt) return new Date(matchData.tossSettledAt).getTime();
    if (matchData?.lastUpdated) return new Date(matchData.lastUpdated).getTime();
    if (matchData?.updatedAt) return new Date(matchData.updatedAt).getTime();
    return null;
  }, [isTossSettled, matchData?.tossSettledAt, matchData?.startTime, matchData?.status, isMatchLive, matchData?.lastUpdated, matchData?.updatedAt]);

  // Is toss already past the 20-minute window? (Synchronous check on render prevents UI flicker)
  // Logic:
  // 1. If match has already started or is live/completed, the toss is ALWAYS >20 minutes old (toss occurs 30m before start).
  // 2. If toss was settled for an upcoming match, it remains visible for exactly 20 minutes from settlement, then auto-hides.
  const isTossExpired = useMemo(() => {
    if (!isTossSettled) return false;

    // Live or completed matches: toss took place before match began (>30m ago), so toss UI must be hidden
    if (matchData?.status === 'live' || isCompleted || isMatchLive) {
      return true;
    }

    if (effectiveSettledAt) {
      return (Date.now() - effectiveSettledAt) >= TOSS_HIDE_DELAY_MS;
    }

    return false;
  }, [isTossSettled, effectiveSettledAt, matchData?.status, isCompleted, isMatchLive]);

  // 20-minute auto-hide timer: After toss result is declared, keep showing for 20 minutes then hide
  useEffect(() => {
    if (!isTossSettled || tossAutoRemoved || isTossExpired) return;

    const settledTime = effectiveSettledAt || Date.now();
    const hideAt = settledTime + TOSS_HIDE_DELAY_MS;
    const now = Date.now();

    // Already past 20 minutes — hide immediately
    if (now >= hideAt) {
      setTossAutoRemoved(true);
      setTossHideCountdown(null);
      if (selectedMarketType === 'Toss') setSelectedMarketType('ALL');
      return;
    }

    // Set initial countdown
    const remainMs = hideAt - now;
    setTossHideCountdown(Math.ceil(remainMs / 60000));

    // Tick every 15 seconds to update the countdown
    const ticker = setInterval(() => {
      const remaining = hideAt - Date.now();
      if (remaining <= 0) {
        setTossAutoRemoved(true);
        setTossHideCountdown(null);
        setSelectedMarketType(prev => prev === 'Toss' ? 'ALL' : prev);
        clearInterval(ticker);
      } else {
        setTossHideCountdown(Math.ceil(remaining / 60000));
      }
    }, 15000);

    // Also set a precise timeout for the exact hide moment
    const hideTimeout = setTimeout(() => {
      setTossAutoRemoved(true);
      setTossHideCountdown(null);
      setSelectedMarketType(prev => prev === 'Toss' ? 'ALL' : prev);
      clearInterval(ticker);
    }, remainMs);

    return () => {
      clearInterval(ticker);
      clearTimeout(hideTimeout);
    };
  }, [isTossSettled, effectiveSettledAt, isTossExpired, tossAutoRemoved, selectedMarketType]);

  // Live countdown to remove toss market from UI when declared in real-time (4s flash notification)
  useEffect(() => {
    if (!tossLiveNotification) return;
    if (tossLiveNotification.secondsLeft <= 0) {
      setTossLiveNotification(null);
      return;
    }
    const timer = setInterval(() => {
      setTossLiveNotification(prev => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) return null;
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [tossLiveNotification]);

  // Toss market visibility:
  // - Before settlement: show (not settled, not auto-removed)
  // - After settlement: show for 20 minutes (isTossSettled=true but tossAutoRemoved=false and !isTossExpired)
  // - After 20 minutes: hide (isTossExpired=true or tossAutoRemoved=true)
  // - Live notification banner always shows during its countdown
  const isTossVisible = (!isTossExpired && !tossAutoRemoved) || Boolean(tossLiveNotification);

  // ── Available Tabs ────────────────────────────────────────────────────────
  const availableTabs = [
    "ALL",
    "Match Odds",
    "Bookmaker",
    "BetFair-Fancy",
    ...(isTossVisible ? ["Toss"] : []),
    "Fancy",
    "Figure",
    "Even-Odd",
    "Others",
    "Score Card"
  ];

  useEffect(() => {
    if (!availableTabs.includes(selectedMarketType)) {
      setSelectedMarketType("ALL");
    }
  }, [availableTabs, selectedMarketType]);

  // Toss Runners
  const tossRunners = [
    {
      name: `${teamA} To Win The Toss`,
      team: teamA,
      back: isTossClosed ? "-" : (matchData?.tossBackA || 1.98),
      backVol: isTossClosed ? "0" : (matchData?.tossDepthBackA || "100"),
      lay: isTossClosed ? "-" : (matchData?.tossLayA || 2.02),
      layVol: isTossClosed ? "0" : (matchData?.tossDepthLayA || "100")
    },
    {
      name: `${teamB} To Win The Toss`,
      team: teamB,
      back: isTossClosed ? "-" : (matchData?.tossBackB || 1.98),
      backVol: isTossClosed ? "0" : (matchData?.tossDepthBackB || "100"),
      lay: isTossClosed ? "-" : (matchData?.tossLayB || 2.02),
      layVol: isTossClosed ? "0" : (matchData?.tossDepthLayB || "100")
    }
  ];

  // Figure Markets
  const figureMarkets = matchData?.figureMarkets && matchData.figureMarkets.length > 0
    ? matchData.figureMarkets
    : [
        {
          name: `${teamA.toUpperCase()} 15 OVER TOTAL LAST FIGURE`,
          maxBet: 100000,
          status: 'SUSPENDED',
          digits: Array.from({ length: 10 }, (_, i) => ({ digit: i, odds: 8.85, status: 'SUSPENDED' }))
        }
      ];

  // Fancy Markets
  const fancyMarkets = matchData?.fancyMarkets && matchData.fancyMarkets.length > 0
    ? matchData.fancyMarkets
    : [
        { name: `10 Over Run ${shortA}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `11 Over Run Only ${shortA}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `20 Over Run ${shortA}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `Fall of 1st Wkt ${shortA}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `Fall of 2nd Wkt ${shortA}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `10 Over Run ${shortB}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' },
        { name: `Fall of 1st Wkt ${shortB}`, backPrice: null, backVol: '100', layPrice: null, layVol: '100', status: 'SUSPENDED' }
      ];

  // Even/Odd Markets
  const evenOddMarkets = matchData?.evenOddMarkets && matchData.evenOddMarkets.length > 0
    ? matchData.evenOddMarkets
    : [
        { name: "1st inn 15 Over Run Odd (Kalli)", backPrice: null, backVol: "100", layPrice: null, layVol: "100", status: "SUSPENDED" },
        { name: "1st inn 20 Over Run Odd (Kalli)", backPrice: null, backVol: "100", layPrice: null, layVol: "100", status: "SUSPENDED" }
      ];

  const isTestMatch = isTestMatchFormat(matchData);
  const tiedMatchMarket = !isTestMatch ? (matchData?.tiedMatchMarket || getDefaultTiedMatchMarket()) : null;
  const betfairFancyMarkets = Array.isArray(matchData?.betfairFancyMarkets) ? matchData.betfairFancyMarkets : [];

  const isShowAll = selectedMarketType === "ALL";

  return (
    <div className="w-full bg-[#eef2f6] min-h-screen text-slate-800 font-sans antialiased pb-12 select-none">
      <div className="max-w-2xl sm:max-w-3xl mx-auto flex flex-col bg-[#eef2f6] min-h-screen">
        
        {/* ─── 1. TOP MOBILE/PARENT HEADER (Reference-Inspired Clean Bar) ─── */}
        <div className="bg-white text-slate-800 border-b border-slate-200 px-3 py-2.5 flex items-center justify-between sticky top-0 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={handleBackToPositions}
              className="flex items-center gap-1 px-2 py-1.5 bg-slate-100 hover:bg-slate-200/80 active:scale-95 rounded-lg text-slate-700 text-xs font-bold cursor-pointer transition-colors shrink-0"
              title="Back to Positions"
            >
              <ArrowLeft size={15} />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-slate-700 min-w-0">
              <span className="font-bold text-slate-900 flex items-center gap-1 truncate">
                <span className="truncate">{displayUsername}</span>
                <span className="text-slate-500 font-medium text-[11px] sm:text-xs">({displayRoleTitle})</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-slate-500 font-sans font-semibold">B:</span>
              <span className="font-extrabold text-slate-900">{displayBalance}</span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-500 font-sans font-semibold">Exp:</span>
              <span className={`font-extrabold ${totalMarketExposure < 0 ? "text-[#dc2626]" : "text-slate-800"}`}>
                {displayExposure}
              </span>
            </div>
            <button
              onClick={() => fetchAllData(false)}
              disabled={isLoading}
              className="p-1.5 text-slate-500 hover:text-[#0e7490] hover:bg-cyan-50 rounded-lg transition-colors cursor-pointer"
              title="Refresh Odds & Bets"
            >
              <RefreshCw size={15} className={isLoading ? "animate-spin text-[#0e7490]" : ""} />
            </button>
          </div>
        </div>

        {/* ─── MATCH HEADER BANNER ─── */}
        <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between gap-2 border-b border-slate-800">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-cyan-300 font-bold uppercase tracking-wider">
              <Clock size={12} strokeWidth={2.5} className="text-cyan-400 shrink-0" />
              <span className="truncate">{isLive ? "LIVE NOW" : "UPCOMING"} • {matchDateFormatted}</span>
            </div>
            <h1 className="text-[15px] sm:text-lg font-extrabold text-white tracking-tight mt-0.5 leading-snug">
              {matchName}
            </h1>
            {!isLive && !isCompleted && !isMatchLive && !(Number(parseFloat(String(scoreData?.displayOvers || '0'))) > 0) && formatTossBannerText(matchData?.tossWinner ?? matchData?.score?.tossWinner, matchData?.tossDecision ?? matchData?.score?.tossDecision) && (
              <div className="text-[11px] font-bold text-emerald-300 uppercase tracking-wide mt-0.5">
                {formatTossBannerText(matchData?.tossWinner ?? matchData?.score?.tossWinner, matchData?.tossDecision ?? matchData?.score?.tossDecision)}
              </div>
            )}
          </div>
          <div className="flex flex-col items-end shrink-0 max-w-[52%] sm:max-w-[55%] text-right">
            {(() => {
              const adminHeaderStatus = resolveMatchHeaderStatus({
                match: matchData,
                isCompleted,
                isInningsBreak,
                isLive,
                isMatchStarted: Boolean(isLive || isCompleted || isMatchLive || (parseFloat(String(scoreData?.displayOvers || '0')) > 0)),
                displayedCallout: displayedAdminCallout,
                effectiveBallChaloo: effectiveAdminBallChaloo,
              });
              const pillBg =
                adminHeaderStatus.kind === "closed"
                  ? "bg-slate-600 text-white"
                  : adminHeaderStatus.kind === "innings_break"
                    ? "bg-emerald-600 text-white animate-pulse"
                    : adminHeaderStatus.kind === "ball_chaloo"
                      ? "bg-[#00a86b] text-white animate-pulse"
                      : adminHeaderStatus.kind === "ball_event"
                        ? adminHeaderStatus.tone === "red"
                          ? "bg-rose-600 text-white"
                          : adminHeaderStatus.tone === "gold" || adminHeaderStatus.tone === "amber"
                            ? "bg-amber-500 text-slate-950"
                            : adminHeaderStatus.tone === "purple"
                              ? "bg-purple-600 text-white"
                              : "bg-[#0e7490] text-white"
                        : adminHeaderStatus.kind === "toss"
                          ? "bg-emerald-700 text-white"
                          : isLive
                            ? "bg-[#0e7490] text-white animate-pulse"
                            : "bg-indigo-600 text-white";
              return (
                <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full leading-tight ${pillBg}`}>
                  {adminHeaderStatus.label}
                </span>
              );
            })()}
          </div>
        </div>

        {/* ─── MARKET SELECTOR TABS ─── */}
        <div className="bg-white px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 sticky top-[51px] z-20 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {availableTabs.map((tab) => {
            const isSelected = selectedMarketType === tab;
            return (
              <button
                key={tab}
                onClick={() => setSelectedMarketType(tab)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-all whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? "bg-[#0e7490] text-white shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* ─── 2. MAIN CONTENT AREA (All requested sections accurately rendered) ─── */}
        <div className="p-2.5 sm:p-3.5 flex flex-col gap-3 bg-[#eef2f6] flex-1">

          {/* ══════════ INNINGS BREAK BANNER ══════════ */}
          {isInningsBreak && (
            <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-3 shadow-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="bg-[#0e7490] text-white text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest animate-pulse shrink-0">
                  INNINGS BREAK
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight">
                  {Number(matchData?.score?.target || 0) > 0
                    ? `Target ${matchData.score.target} runs — Next innings starting soon`
                    : "Innings complete — Next innings starting soon"}
                </span>
              </div>
            </div>
          )}

          {/* ══════════ COMPLETED MATCH RESULT & REPORT REDIRECTION BANNER ══════════ */}
          {isCompleted && (
            <div className="bg-white border border-emerald-200 border-t-[3px] border-t-emerald-600 rounded-xl p-3.5 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Trophy size={18} className="text-amber-300" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                      Match Completed • Winner: {winner || "Result Declared"}
                    </span>
                    <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                      Settled
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    All bets have been settled and profit/loss redirected to your Daily Report and Final Sheet.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => router.push(`/${role}/reports?tab=Daily Report`)}
                  className="bg-[#0e7490] hover:bg-[#155e75] active:scale-95 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span>📊 Daily Report</span>
                </button>
                <button
                  onClick={() => router.push(`/${role}/reports?tab=Final Sheet`)}
                  className="bg-[#0f172a] hover:bg-slate-800 active:scale-95 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span>📑 Final Sheet</span>
                </button>
              </div>
            </div>
          )}

          {/* ══════════ SECTION 1: MATCH ODDS MARKET ══════════ */}
          {(isShowAll || selectedMarketType === "Match Odds") && (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] sm:text-sm font-extrabold text-slate-900 tracking-tight truncate">
                    <span>{matchName} - Match Odds</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-slate-500">
                        CLOSED <Lock size={11} className="text-slate-500" />
                      </span>
                    ) : isSuspended ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-[#dc2626]">
                        SUSPENDED <Lock size={11} className="text-[#dc2626]" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#be185d]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#be185d] animate-pulse" />
                        OPEN
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: 5M <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                {!isCompleted ? (
                  <div className="flex items-center gap-0 shrink-0 w-32 text-[10px] font-extrabold tracking-widest uppercase text-slate-500">
                    <div className="flex-1 text-center py-1 rounded-tl-md bg-sky-50 border-b-2 border-sky-300 text-sky-900">BACK</div>
                    <div className="flex-1 text-center py-1 rounded-tr-md bg-rose-50 border-b-2 border-rose-300 text-rose-900">LAY</div>
                  </div>
                ) : (
                  <span className="text-[10px] font-black tracking-widest uppercase text-slate-500 bg-slate-100 px-2 py-1 rounded-md shrink-0">
                    CLOSED
                  </span>
                )}
              </div>

              {/* Date / Elapsed sub-bar (reference-inspired) */}
              <div className="bg-slate-50 text-slate-600 text-[11px] font-semibold px-3.5 py-1.5 flex items-center justify-between border-b border-slate-200 tabular-nums">
                <span>{matchDateFormatted}</span>
                <span>Elapsed: <span className="font-bold text-slate-800">{elapsedFormatted}</span></span>
              </div>

              {/* Runners List with Net Parent Profit/Loss in Bold Green/Red under each Team */}
              <div className="relative flex flex-col divide-y divide-slate-100">
                {isSuspended && !isCompleted && (
                  <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] z-10 flex items-center justify-center">
                    <div className="bg-[#0f172a] text-white px-5 py-1.5 rounded-full font-black text-[11px] tracking-widest shadow-lg">
                      MARKET SUSPENDED
                    </div>
                  </div>
                )}

                {/* Team A */}
                <div className={`flex items-stretch transition-colors ${isCompleted && isRunnerWinner(teamA) ? 'bg-lime-100 border-l-4 border-l-lime-600' : 'bg-white hover:bg-slate-50/80'}`}>
                  <div className={`flex-1 flex flex-col justify-center px-3.5 py-2.5 min-w-0`}>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-[13px] sm:text-sm leading-tight truncate">{teamA}</span>
                    </div>
                    {renderRunnerExposure(teamA, 'match_odds')}
                  </div>
                  {isCompleted ? (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#e6f1fe] border-r border-white">
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fcedf1]">
                      </div>
                    </div>
                  ) : (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#d8ecfe] border-r border-white">
                        <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runnerOddsA.back}</span>
                        <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runnerOddsA.backVol}</span>
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fce0e7]">
                        <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runnerOddsA.lay}</span>
                        <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runnerOddsA.layVol}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Team B */}
                <div className={`flex items-stretch transition-colors ${isCompleted && isRunnerWinner(teamB) ? 'bg-lime-100 border-l-4 border-l-lime-600' : 'bg-white hover:bg-slate-50/80'}`}>
                  <div className={`flex-1 flex flex-col justify-center px-3.5 py-2.5 min-w-0`}>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-[13px] sm:text-sm leading-tight truncate">{teamB}</span>
                    </div>
                    {renderRunnerExposure(teamB, 'match_odds')}
                  </div>
                  {isCompleted ? (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#e6f1fe] border-r border-white">
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fcedf1]">
                      </div>
                    </div>
                  ) : (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#d8ecfe] border-r border-white">
                        <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runnerOddsB.back}</span>
                        <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runnerOddsB.backVol}</span>
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fce0e7]">
                        <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runnerOddsB.lay}</span>
                        <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runnerOddsB.layVol}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Parent Declare Match Winner Bar */}
              {!isCompleted && (
                <div className="bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200">
                  <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700 uppercase tracking-wide">
                    <Trophy size={13} className="text-amber-500" /> Settle Match Winner
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => handleDeclareWinner(teamA)}
                      className="bg-[#0f172a] hover:bg-slate-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition-colors cursor-pointer"
                    >
                      {teamA}
                    </button>
                    <button
                      onClick={() => handleDeclareWinner(teamB)}
                      className="bg-[#0f172a] hover:bg-slate-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition-colors cursor-pointer"
                    >
                      {teamB}
                    </button>
                    <button
                      onClick={() => handleDeclareWinner("REFUND")}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition-colors cursor-pointer"
                    >
                      Refund
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════════ SECTION 2: BOOKMAKERS MARKET ══════════ */}
          {(isShowAll || selectedMarketType === "Bookmaker") && (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] sm:text-sm font-extrabold text-slate-900 tracking-tight truncate">
                    <span>{matchName} - Bookmaker</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-slate-500">
                        CLOSED <Lock size={11} className="text-slate-500" />
                      </span>
                    ) : isBookmakerSuspended ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-[#dc2626]">
                        SUSPENDED <Lock size={11} className="text-[#dc2626]" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#be185d]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#be185d] animate-pulse" />
                        OPEN
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: 1M <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                {!isCompleted ? (
                  <div className="flex items-center gap-0 shrink-0 w-32 text-[10px] font-extrabold tracking-widest uppercase text-slate-500">
                    <div className="flex-1 text-center py-1 rounded-tl-md bg-sky-50 border-b-2 border-sky-300 text-sky-900">BACK</div>
                    <div className="flex-1 text-center py-1 rounded-tr-md bg-rose-50 border-b-2 border-rose-300 text-rose-900">LAY</div>
                  </div>
                ) : (
                  <span className="text-[10px] font-black tracking-widest uppercase text-slate-500 bg-slate-100 px-2 py-1 rounded-md shrink-0">
                    CLOSED
                  </span>
                )}
              </div>

              {/* Date / Elapsed sub-bar (reference-inspired) */}
              <div className="bg-slate-50 text-slate-600 text-[11px] font-semibold px-3.5 py-1.5 flex items-center justify-between border-b border-slate-200 tabular-nums">
                <span>{matchDateFormatted}</span>
                <span>Elapsed: <span className="font-bold text-slate-800">{elapsedFormatted}</span></span>
              </div>

              <div className="relative flex flex-col divide-y divide-slate-100">
                {isBookmakerSuspended && !isCompleted && (
                  <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] z-10 flex items-center justify-center">
                    <div className="bg-[#0f172a] text-white px-5 py-1.5 rounded-full font-black text-[11px] tracking-widest shadow-lg">
                      MARKET SUSPENDED
                    </div>
                  </div>
                )}

                {/* Team A Bookmaker */}
                <div className={`flex items-stretch transition-colors ${isCompleted && isRunnerWinner(teamA) ? 'bg-lime-100 border-l-4 border-l-lime-600' : 'bg-white hover:bg-slate-50/80'}`}>
                  <div className={`flex-1 flex flex-col justify-center px-3.5 py-2.5 min-w-0`}>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-[13px] sm:text-sm leading-tight truncate">{teamA}</span>
                    </div>
                    {renderRunnerExposure(`${teamA}_bm`, 'bookmaker')}
                  </div>
                  {isCompleted ? (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#e6f1fe] border-r border-white">
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fcedf1]">
                      </div>
                    </div>
                  ) : (
                    <div className="flex w-32 shrink-0">
                      <div className={`flex-1 flex flex-col items-center justify-center py-2.5 border-r border-white ${bmBackOddsA ? 'bg-[#d8ecfe]' : 'bg-[#d8ecfe]/40'}`}>
                        {bmBackOddsA && <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{bmBackOddsA}</span>}
                      </div>
                      <div className={`flex-1 flex flex-col items-center justify-center py-2.5 ${bmLayOddsA ? 'bg-[#fce0e7]' : 'bg-[#fce0e7]/40'}`}>
                        {bmLayOddsA && <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{bmLayOddsA}</span>}
                      </div>
                    </div>
                  )}
                </div>

                {/* Team B Bookmaker */}
                <div className={`flex items-stretch transition-colors ${isCompleted && isRunnerWinner(teamB) ? 'bg-lime-100 border-l-4 border-l-lime-600' : 'bg-white hover:bg-slate-50/80'}`}>
                  <div className={`flex-1 flex flex-col justify-center px-3.5 py-2.5 min-w-0`}>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-[13px] sm:text-sm leading-tight truncate">{teamB}</span>
                    </div>
                    {renderRunnerExposure(`${teamB}_bm`, 'bookmaker')}
                  </div>
                  {isCompleted ? (
                    <div className="flex w-32 shrink-0">
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#e6f1fe] border-r border-white">
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fcedf1]">
                      </div>
                    </div>
                  ) : (
                    <div className="flex w-32 shrink-0">
                      <div className={`flex-1 flex flex-col items-center justify-center py-2.5 border-r border-white ${bmBackOddsB ? 'bg-[#d8ecfe]' : 'bg-[#d8ecfe]/40'}`}>
                        {bmBackOddsB && <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{bmBackOddsB}</span>}
                      </div>
                      <div className={`flex-1 flex flex-col items-center justify-center py-2.5 ${bmLayOddsB ? 'bg-[#fce0e7]' : 'bg-[#fce0e7]/40'}`}>
                        {bmLayOddsB && <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{bmLayOddsB}</span>}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════ SECTION 3: TOSS MARKET (Auto-removed when toss is settled) ══════════ */}
          {isTossVisible && (isShowAll || selectedMarketType === "Toss") && (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden animate-in fade-in duration-300">
              {/* Live Toss Settlement Banner with Auto-Removal Countdown */}
              {tossLiveNotification && (
                <div className="bg-gradient-to-r from-[#0e7490] via-[#155e75] to-[#0f172a] text-white p-3.5 flex items-center justify-between border-b border-cyan-400/30">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                      <Trophy size={17} className="text-amber-300 animate-bounce" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                        <span>Toss Result Declared:</span>
                        <span className="text-amber-300 font-black">{tossLiveNotification.winner}</span>
                      </div>
                      <div className="text-[11px] text-cyan-100 font-medium">
                        Toss settled! Market will auto-hide in {tossHideCountdown || 20} min
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setTossAutoRemoved(true);
                      setTossLiveNotification(null);
                      if (selectedMarketType === 'Toss') setSelectedMarketType('ALL');
                    }}
                    className="bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold uppercase px-2.5 py-1 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    Hide Now
                  </button>
                </div>
              )}
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] sm:text-sm font-extrabold text-slate-900 tracking-tight truncate">
                    {matchName} - Toss Market
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    {isTossClosed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-slate-500">
                        CLOSED <Lock size={11} />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[#be185d]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#be185d] animate-pulse" />
                        OPEN
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: 2M <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                {!isTossClosed ? (
                  <div className="flex items-center gap-0 shrink-0 w-32 text-[10px] font-extrabold tracking-widest uppercase text-slate-500">
                    <div className="flex-1 text-center py-1 rounded-tl-md bg-sky-50 border-b-2 border-sky-300 text-sky-900">BACK</div>
                    <div className="flex-1 text-center py-1 rounded-tr-md bg-rose-50 border-b-2 border-rose-300 text-rose-900">LAY</div>
                  </div>
                ) : (
                  <span className="text-[10px] font-black tracking-widest uppercase text-slate-500 bg-slate-100 px-2 py-1 rounded-md shrink-0">
                    CLOSED
                  </span>
                )}
              </div>

              {/* Admin Quick Declare Toss Winner Bar */}
              {!matchData?.tossWinner && (
                <div className="bg-[#0f172a] text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
                  <span className="flex items-center gap-1.5 text-amber-300 text-[11px] font-bold uppercase tracking-wide">
                    <Trophy size={13} /> Declare Toss Winner
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => handleDeclareTossWinner(teamA)}
                      className="bg-[#0e7490] hover:bg-[#155e75] text-white px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer"
                    >
                      {teamA}
                    </button>
                    <button
                      onClick={() => handleDeclareTossWinner(teamB)}
                      className="bg-[#0e7490] hover:bg-[#155e75] text-white px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer"
                    >
                      {teamB}
                    </button>
                    <button
                      onClick={() => handleDeclareTossWinner('REFUND')}
                      className="bg-slate-600 hover:bg-slate-500 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer"
                    >
                      Refund
                    </button>
                  </div>
                </div>
              )}

              {/* Toss Settled Banner — shows countdown to auto-hide */}
              {matchData?.tossWinner ? (
                <div className="bg-emerald-50 border-b border-emerald-200 px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy size={15} className="text-[#047857]" />
                    <span className="text-xs font-extrabold text-emerald-900 uppercase">
                      Toss Winner: {matchData.tossWinner}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {tossHideCountdown !== null && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        Auto-hide in {tossHideCountdown}m
                      </span>
                    )}
                    <span className="bg-emerald-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase">
                      Settled
                    </span>
                  </div>
                </div>
              ) : isTossClosed ? (
                <div className="bg-slate-50 border-b border-slate-200 px-3.5 py-2 flex items-center justify-between text-slate-700 text-[11px] font-bold">
                  <div className="flex items-center gap-1.5">
                    <Lock size={12} className="text-slate-500" />
                    <span>TOSS COMPLETED (Match in-play, declare winner above)</span>
                  </div>
                  <span className="bg-slate-200 text-slate-700 text-[10px] font-black px-2 py-0.5 rounded-md uppercase">
                    Closed
                  </span>
                </div>
              ) : null}

              <div className="relative flex flex-col divide-y divide-slate-100">
                {isTossSuspended && !isTossClosed && (
                  <div className="absolute inset-0 bg-white/75 backdrop-blur-[1px] z-10 flex items-center justify-center">
                    <div className="bg-[#0f172a] text-white px-5 py-1.5 rounded-full font-black text-[11px] tracking-widest shadow-lg">
                      TOSS MARKET SUSPENDED
                    </div>
                  </div>
                )}
                {tossRunners.map((runner, ridx) => {
                  const isTossWinner = Boolean(
                    matchData?.tossWinner &&
                    matchData.tossWinner !== 'REFUND' &&
                    (
                      (runner.team && (matchData.tossWinner.toLowerCase().includes(runner.team.toLowerCase()) || runner.team.toLowerCase().includes(matchData.tossWinner.toLowerCase()))) ||
                      runner.name.toLowerCase().includes(matchData.tossWinner.toLowerCase())
                    )
                  );
                  return (
                    <div 
                      key={ridx} 
                      className={`flex items-stretch transition-colors ${
                        isTossWinner ? 'bg-lime-100 border-l-4 border-l-lime-600' : 'bg-white hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex-1 flex flex-col justify-center px-3.5 py-2.5 min-w-0">
                        <div className="font-bold text-slate-900 text-[13px] leading-tight flex flex-wrap items-center gap-1.5">
                          <span>{runner.name}</span>
                          {isTossWinner && (
                            <span className="bg-emerald-700 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                              <Trophy size={9} className="text-amber-300" /> Winner
                            </span>
                          )}
                        </div>
                        {renderRunnerExposure(runner.name, 'toss')}
                      </div>
                      {isTossClosed ? (
                        <div className="flex w-32 shrink-0">
                          <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#e6f1fe] border-r border-white min-h-[46px]"></div>
                          <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fcedf1] min-h-[46px]"></div>
                        </div>
                      ) : (
                        <div className="flex w-32 shrink-0">
                          <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#d8ecfe] border-r border-white min-h-[46px]">
                            <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runner.back}</span>
                            <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runner.backVol}</span>
                          </div>
                          <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fce0e7] min-h-[46px]">
                            <span className="text-[15px] font-extrabold leading-none text-slate-900 tabular-nums">{runner.lay}</span>
                            <span className="text-[10px] font-semibold mt-1 text-slate-600 tabular-nums">{runner.layVol}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ══════════ SECTION 4: SCORECARD ══════════ */}
          {(isShowAll || selectedMarketType === "Score Card") && (
            <div className="rounded-xl overflow-hidden border border-slate-200 border-t-[3px] border-t-[#0e7490] shadow-[0_1px_3px_rgba(15,23,42,0.06)] bg-white">
              <div className="bg-[#0e7490] text-white px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-[13px] font-extrabold uppercase tracking-wider">
                    Score Card
                  </span>
                  {isCompleted ? (
                    <span className="bg-slate-900/60 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                      Result Declared
                    </span>
                  ) : isLive ? (
                    <span className="bg-emerald-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase animate-pulse">
                      INPLAY
                    </span>
                  ) : (
                    <span className="bg-white/20 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                      Scheduled
                    </span>
                  )}
                </div>
                <button
                  onClick={() => {
                    unlockBallAudio();
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next && displayedAdminCallout?.speech) {
                      speakBallCallout(displayedAdminCallout.speech, {
                        tone: displayedAdminCallout.tone,
                        enabled: true,
                        audioClip: getAudioClipForLabel(displayedAdminCallout.label),
                        apiUrl: getApiUrl(),
                      });
                    } else if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                      window.speechSynthesis.cancel();
                    }
                  }}
                  className="bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer px-2 py-1 rounded-lg flex items-center gap-1.5"
                  title={soundEnabled ? "Mute commentary" : "Unmute commentary"}
                >
                  <span className={`text-[10px] font-black uppercase tracking-wider ${CALLOUT_TONE_CLASSES[displayedAdminCallout?.tone] || "text-cyan-100"}`}>
                    {displayedAdminCallout?.label || "BALL"}
                  </span>
                  {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
              </div>

              {/* Scorecard Body */}
              <div className="bg-[#0f172a] text-white p-3.5 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  {/* Team A */}
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate max-w-[115px]">
                        {teamA}
                      </span>
                      {isLive && scoreData.isBattingA && (
                        <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-ping" title="Batting" />
                      )}
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums tracking-tight">
                      {scoreData.parsedA.runs}
                      <span className="text-slate-500 text-base font-bold mx-0.5">/</span>
                      {scoreData.parsedA.wickets}
                    </div>
                  </div>

                  {/* Overs */}
                  <div className="flex flex-col items-center px-3 py-1 rounded-lg bg-white/5 border border-white/10">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Overs</span>
                    <span className="text-sm sm:text-base font-extrabold text-cyan-300 font-mono tabular-nums">
                      {scoreData.displayOvers}
                    </span>
                  </div>

                  {/* Team B */}
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-1.5">
                      {isLive && scoreData.isBattingB && (
                        <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-ping" title="Batting" />
                      )}
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate max-w-[115px]">
                        {teamB}
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums tracking-tight">
                      {scoreData.parsedB.runs}
                      <span className="text-slate-500 text-base font-bold mx-0.5">/</span>
                      {scoreData.parsedB.wickets}
                    </div>
                  </div>
                </div>

                {/* Granular Stats Cards: CRR, RRR, Target */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-slate-800/80 p-2 rounded-lg flex flex-col items-center justify-center border border-white/5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">CRR</span>
                    <span className="text-xs sm:text-[13px] font-black text-emerald-400 font-mono tabular-nums">
                      {scoreData.crr || "0.00"}
                    </span>
                  </div>

                  <div className="bg-slate-800/80 p-2 rounded-lg flex flex-col items-center justify-center border border-white/5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">RRR</span>
                    <span className="text-xs sm:text-[13px] font-black text-amber-400 font-mono tabular-nums">
                      {scoreData.rrr || "0.00"}
                    </span>
                  </div>

                  <div className="bg-slate-800/80 p-2 rounded-lg flex flex-col items-center justify-center border border-white/5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Target</span>
                    <span className="text-xs sm:text-[13px] font-black text-cyan-300 font-mono tabular-nums">
                      {scoreData.target || "--"}
                    </span>
                  </div>
                </div>

                {/* This Over & Situation */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400">This Over:</span>
                    <div className="flex items-center gap-1">
                      {scoreData.thisOverList.length > 0 ? (
                        scoreData.thisOverList.map((ball, bidx) => (
                          <span
                            key={bidx}
                            className={`min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full text-[10px] font-black ${
                              (ball === "W" || ball.endsWith("+W"))
                                ? "bg-rose-500 text-white"
                                : ["4", "6"].includes(ball)
                                  ? "bg-emerald-400 text-slate-950"
                                  : ball.includes("Wd") || ball.includes("Nb")
                                    ? "bg-amber-500 text-white"
                                    : ball.includes("Lb") || ball.includes("B")
                                      ? "bg-indigo-500 text-white"
                                      : "bg-slate-700 text-slate-100"
                            }`}
                          >
                            {ball}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Waiting...</span>
                      )}
                    </div>
                  </div>

                  <div className="text-[11px] font-bold text-cyan-300">
                    {isCompleted ? (
                      <span>Match Ended ({winner || "Result Declared"})</span>
                    ) : isInningsBreak ? (
                      <span className="text-cyan-200 uppercase tracking-wider">
                        {Number(scoreData.target) > 0 ? `INNINGS BREAK — Target ${scoreData.target}` : "INNINGS BREAK"}
                      </span>
                    ) : scoreData.remRuns > 0 && scoreData.remBalls > 0 ? (
                      `Need ${scoreData.remRuns} runs in ${scoreData.remBalls} balls`
                    ) : scoreData.target > 0 ? (
                      "Target achieved"
                    ) : isLive ? (
                      getInningsPhaseLabel(matchData)
                    ) : (
                      "Match Scheduled"
                    )}
                  </div>

                  {/* Official Period Scores Breakdown */}
                  {scoreData.periods && Object.keys(scoreData.periods).length > 0 && (
                    <div className="border-t border-white/10 pt-2.5 mt-1 w-full">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Period Breakdown (Official OddsAPI Scores)
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-white/10">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-slate-800 text-slate-300 text-[9px] uppercase font-bold">
                            <tr>
                              <th className="py-1.5 px-2.5">Innings / Period</th>
                              <th className="py-1.5 px-2">{teamA}</th>
                              <th className="py-1.5 px-2">{teamB}</th>
                              <th className="py-1.5 px-2.5 text-right">Updated</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5 font-mono text-white text-[11px]">
                            {Object.entries(scoreData.periods)
                              .sort(([a], [b]) => (a === '0' ? 1 : b === '0' ? -1 : a.localeCompare(b)))
                              .map(([periodKey, pScore]) => (
                                <tr key={periodKey} className={periodKey === '0' ? 'bg-white/5 font-black text-cyan-300' : ''}>
                                  <td className="py-1.5 px-2.5 font-sans font-semibold">
                                    {periodKey === '0' ? 'Overall Match (Total)' : `Innings ${periodKey} (Period ${periodKey})`}
                                  </td>
                                  <td className="py-1.5 px-2 font-black tabular-nums">{pScore?.participant1Score ?? 0}</td>
                                  <td className="py-1.5 px-2 font-black tabular-nums">{pScore?.participant2Score ?? 0}</td>
                                  <td className="py-1.5 px-2.5 text-right text-[9px] text-slate-400 font-sans">
                                    {pScore?.updatedAt ? new Date(pScore.updatedAt).toLocaleTimeString() : '--'}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════ SECTION 4: BETFAIR FANCY MARKETS ══════════ */}
          {(selectedMarketType === "BetFair-Fancy" || (isShowAll && betfairFancyMarkets.length > 0)) && (() => {
            const hasOpenBfFancy = betfairFancyMarkets.some(f => f.status === 'OPEN');
            return (
              <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
                <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] sm:text-sm font-extrabold uppercase tracking-tight truncate">
                      Betfair Fancy
                    </span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide ${hasOpenBfFancy ? 'text-[#be185d]' : 'text-slate-500'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${hasOpenBfFancy ? 'bg-[#be185d] animate-pulse' : 'bg-slate-400'}`} />
                        {hasOpenBfFancy ? 'OPEN' : 'IDLE'}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                        Max: 2M <Info size={10} className="text-slate-400" />
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0 text-[10px] font-extrabold tracking-widest uppercase">
                    <div className="w-16 sm:w-[168px] text-center bg-sky-50 text-sky-900 py-1 rounded-tl-md border-b-2 border-sky-300">BACK</div>
                    <div className="w-16 sm:w-[168px] text-center bg-rose-50 text-rose-900 py-1 rounded-tr-md border-b-2 border-rose-300">LAY</div>
                  </div>
                </div>
                {betfairFancyMarkets.length === 0 ? (
                  <div className="py-5 px-3 text-center text-xs font-semibold text-slate-400">
                    No Betfair Fancy line markets currently active.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {betfairFancyMarkets.map((bf, bfIdx) => {
                      const isSuspended = bf.status === 'SUSPENDED';
                      const backOdds = bf.backOdds || [];
                      const layOdds = bf.layOdds || [];
                      return (
                        <div key={bfIdx} className="relative flex items-stretch justify-between hover:bg-slate-50/80 transition-colors">
                          <div className="flex flex-col justify-center flex-1 min-w-[90px] px-3.5 py-2.5 pr-2">
                            <span className="font-bold text-slate-900 text-[13px] leading-tight">{bf.name}</span>
                            {renderFancyExposure(bf.name)}
                          </div>
                          {isSuspended ? (
                            <div className="flex shrink-0 w-32 sm:w-[336px] items-center justify-center py-2 bg-slate-50">
                              <span className="text-[#dc2626] font-extrabold text-[11px] bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full tracking-wider">SUSPENDED</span>
                            </div>
                          ) : (
                            <div className="flex shrink-0">
                              {Array.from({ length: 3 }).map((_, slotIdx) => {
                                const odd = backOdds[2 - slotIdx];
                                const isMain = slotIdx === 2;
                                const mobileVis = isMain ? 'w-16 sm:w-14 flex' : 'hidden sm:flex sm:w-14';
                                return (
                                  <div key={`adm-bf-b-${slotIdx}`} className={`${mobileVis} flex-col items-center justify-center py-2 border-r border-white ${odd ? (isMain ? 'bg-[#d8ecfe] sm:bg-[#bfe0fd]' : 'bg-[#e9f4fe]') : 'bg-sky-50/50'}`}>
                                    {odd && <><span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{odd.price}</span>{odd.volume && odd.volume !== '0' && <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{odd.volume}</span>}</>}
                                  </div>
                                );
                              })}
                              {Array.from({ length: 3 }).map((_, slotIdx) => {
                                const odd = layOdds[slotIdx];
                                const isMain = slotIdx === 0;
                                const mobileVis = isMain ? 'w-16 sm:w-14 flex' : 'hidden sm:flex sm:w-14';
                                return (
                                  <div key={`adm-bf-l-${slotIdx}`} className={`${mobileVis} flex-col items-center justify-center py-2 border-r border-white last:border-r-0 ${odd ? (isMain ? 'bg-[#fce0e7] sm:bg-[#f9cad7]' : 'bg-[#fdf0f3]') : 'bg-rose-50/50'}`}>
                                    {odd && <><span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{odd.price}</span>{odd.volume && odd.volume !== '0' && <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{odd.volume}</span>}</>}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ══════════ SECTION 5: FIGURE MARKET (0-9 Digits Grid — universal rate 8.85, never suspended) ══════════ */}
          {(isShowAll || selectedMarketType === "Figure") && (
            figureMarkets.map((figureMarket, fmIdx) => {
              return (
              <div key={fmIdx} className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
                <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] sm:text-sm font-extrabold uppercase tracking-tight truncate">
                      {figureMarket.name}
                    </span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-[#be185d]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#be185d] animate-pulse" />
                        OPEN • 8.85
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                        Max: {figureMarket.maxBet >= 1000000 ? `${(figureMarket.maxBet / 1000000).toFixed(0)}M` : `${(figureMarket.maxBet / 1000).toFixed(0)}K`} <Info size={10} className="text-slate-400" />
                      </span>
                    </div>
                  </div>
                  <span className="bg-cyan-50 text-[#0e7490] border border-cyan-200 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0">
                    OPEN • 8.85
                  </span>
                </div>

                <div className="relative p-3.5 bg-slate-50/50">
                  {/* Row 1: Digits 0-4 */}
                  <div className="flex justify-center gap-1.5 mb-1.5">
                    {(figureMarket.digits || []).filter(d => d.digit >= 0 && d.digit <= 4).map((d) => (
                      <div
                        key={d.digit}
                        className="w-12 sm:w-16 border border-slate-300 rounded-lg shadow-2xs overflow-hidden flex flex-col bg-white"
                      >
                        <div className="h-8 bg-[#d8ecfe] border-b border-slate-200 flex items-center justify-center text-[15px] font-black text-slate-900">
                          {d.digit}
                        </div>
                        <div className="h-6 bg-white flex items-center justify-center text-[11px] font-extrabold text-slate-800 tabular-nums">
                          8.85
                        </div>
                        {renderDigitExposure(figureMarket.name, d.digit)}
                      </div>
                    ))}
                  </div>

                  {/* Row 2: Digits 5-9 */}
                  <div className="flex justify-center gap-1.5">
                    {(figureMarket.digits || []).filter(d => d.digit >= 5 && d.digit <= 9).map((d) => (
                      <div
                        key={d.digit}
                        className="w-12 sm:w-16 border border-slate-300 rounded-lg shadow-2xs overflow-hidden flex flex-col bg-white"
                      >
                        <div className="h-8 bg-[#d8ecfe] border-b border-slate-200 flex items-center justify-center text-[15px] font-black text-slate-900">
                          {d.digit}
                        </div>
                        <div className="h-6 bg-white flex items-center justify-center text-[11px] font-extrabold text-slate-800 tabular-nums">
                          8.85
                        </div>
                        {renderDigitExposure(figureMarket.name, d.digit)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              );
            })
          )}

          {/* ══════════ SECTION 6: FANCY 2 MARKETS ══════════ */}
          {(isShowAll || selectedMarketType === "Fancy") && (() => {
            const hasOpenFancy = !effectiveAdminBallChaloo && (fancyMarkets || []).some(f => f.status === 'OPEN');
            return (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] sm:text-sm font-extrabold uppercase tracking-tight truncate">
                    Fancy 2
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide ${hasOpenFancy ? 'text-[#be185d]' : 'text-slate-500'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${hasOpenFancy ? 'bg-[#be185d] animate-pulse' : 'bg-slate-400'}`} />
                      {hasOpenFancy ? 'OPEN' : 'IDLE'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: 2M <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                <div className="flex items-center shrink-0 text-[10px] font-extrabold tracking-widest uppercase">
                  <div className="w-14 sm:w-16 text-center bg-sky-50 text-sky-900 py-1 rounded-tl-md border-b-2 border-sky-300">BACK</div>
                  <div className="w-14 sm:w-16 text-center bg-rose-50 text-rose-900 py-1 rounded-tr-md border-b-2 border-rose-300">LAY</div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {fancyMarkets.map((fancy, fIdx) => {
                  const isSuspended = fancy.status === 'SUSPENDED' || effectiveAdminBallChaloo;
                  const isManuallyHeld = fancy.manualHold || (fancy.reasons && fancy.reasons.includes('MANUAL'));
                  return (
                    <div key={fIdx} className="relative flex items-center justify-between px-3.5 py-2.5 hover:bg-slate-50/80 transition-colors gap-2">
                      <div className="flex flex-col flex-1 min-w-0 pr-1">
                        <span className="font-bold text-slate-900 text-[13px] leading-tight">{fancy.name}</span>
                        {renderFancyExposure(fancy.name)}
                      </div>
                      {isSuspended ? (
                        <div className="flex shrink-0 items-center gap-2 py-1 px-2 bg-slate-50 rounded-lg border border-slate-200/80">
                          <div className="flex flex-col items-end">
                            <div className="flex items-center gap-1">
                              <span className="text-[#dc2626] font-extrabold text-[11px] tracking-wide">SUSPENDED</span>
                              <span className="bg-red-50 text-[#b91c1c] border border-red-200 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase">
                                {effectiveAdminBallChaloo ? 'BALL_CHALOO' : (fancy.topReason || fancy.reasons?.[0] || 'SUSPENDED')}
                              </span>
                            </div>
                            {fancy.statusSince && (
                              <span className="text-[10px] text-slate-500 font-medium">{formatTimeSince(fancy.statusSince)}</span>
                            )}
                          </div>
                          <button
                            onClick={() => handleToggleManualHold(fancy.name, isManuallyHeld)}
                            className={`px-2 py-1 text-[10px] font-bold rounded-lg uppercase tracking-wide transition-all cursor-pointer ${
                              isManuallyHeld ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
                            }`}
                          >
                            {isManuallyHeld ? 'Clear' : 'Hold'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            onClick={() => handleToggleManualHold(fancy.name, false)}
                            title="Trader Manual Suspend Kill Switch"
                            className="px-2 py-1 text-[10px] font-bold rounded-lg uppercase tracking-wide bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-700 transition-all cursor-pointer"
                          >
                            Hold
                          </button>
                          <div className="w-14 sm:w-16 flex flex-col items-center justify-center py-1.5 bg-[#d8ecfe] rounded-l-md border-r border-white">
                            <span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{fancy.backPrice ?? '-'}</span>
                            <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{fancy.backVol || '100'}</span>
                          </div>
                          <div className="w-14 sm:w-16 flex flex-col items-center justify-center py-1.5 bg-[#fce0e7] rounded-r-md">
                            <span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{fancy.layPrice ?? '-'}</span>
                            <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{fancy.layVol || '100'}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })()}

          {/* ══════════ SECTION 7: EVEN / ODD MARKET ══════════ */}
          {(isShowAll || selectedMarketType === "Even-Odd") && (() => {
            const hasOpenEvenOdd = (evenOddMarkets || []).some(eo => eo.status === 'OPEN');
            return (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] sm:text-sm font-extrabold uppercase tracking-tight truncate">
                    Even / Odd
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide ${hasOpenEvenOdd ? 'text-[#be185d]' : 'text-slate-500'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${hasOpenEvenOdd ? 'bg-[#be185d] animate-pulse' : 'bg-slate-400'}`} />
                      {hasOpenEvenOdd ? 'OPEN' : 'IDLE'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: 2M <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                <div className="flex items-center shrink-0 text-[10px] font-extrabold tracking-widest uppercase">
                  <div className="w-14 sm:w-16 text-center bg-sky-50 text-sky-900 py-1 rounded-tl-md border-b-2 border-sky-300">BACK</div>
                  <div className="w-14 sm:w-16 text-center bg-rose-50 text-rose-900 py-1 rounded-tr-md border-b-2 border-rose-300">LAY</div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {evenOddMarkets.map((eoMarket, eoIdx) => {
                  const isSuspended = eoMarket.status === 'SUSPENDED';
                  const isManuallyHeld = eoMarket.manualHold || (eoMarket.reasons && eoMarket.reasons.includes('MANUAL'));
                  return (
                    <div key={eoIdx} className="relative flex items-center justify-between px-3.5 py-2.5 hover:bg-slate-50/80 transition-colors gap-2">
                      <div className="flex flex-col flex-1 min-w-0 pr-1">
                        <span className="font-bold text-slate-900 text-[13px] leading-tight">{eoMarket.name}</span>
                        {renderFancyExposure(eoMarket.name)}
                      </div>
                      {isSuspended ? (
                        <div className="flex shrink-0 items-center gap-2 py-1 px-2 bg-slate-50 rounded-lg border border-slate-200/80">
                          <div className="flex flex-col items-end">
                            <div className="flex items-center gap-1">
                              <span className="text-[#dc2626] font-extrabold text-[11px] tracking-wide">SUSPENDED</span>
                              <span className="bg-red-50 text-[#b91c1c] border border-red-200 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase">
                                {eoMarket.topReason || eoMarket.reasons?.[0] || 'SUSPENDED'}
                              </span>
                            </div>
                            {eoMarket.statusSince && (
                              <span className="text-[10px] text-slate-500 font-medium">{formatTimeSince(eoMarket.statusSince)}</span>
                            )}
                          </div>
                          <button
                            onClick={() => handleToggleManualHold(eoMarket.name, isManuallyHeld)}
                            className={`px-2 py-1 text-[10px] font-bold rounded-lg uppercase tracking-wide transition-all cursor-pointer ${
                              isManuallyHeld ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
                            }`}
                          >
                            {isManuallyHeld ? 'Clear' : 'Hold'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            onClick={() => handleToggleManualHold(eoMarket.name, false)}
                            title="Trader Manual Suspend Kill Switch"
                            className="px-2 py-1 text-[10px] font-bold rounded-lg uppercase tracking-wide bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-700 transition-all cursor-pointer"
                          >
                            Hold
                          </button>
                          <div className="w-14 sm:w-16 flex flex-col items-center justify-center py-1.5 bg-[#d8ecfe] rounded-l-md border-r border-white">
                            <span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{eoMarket.backPrice ?? '-'}</span>
                            <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{eoMarket.backVol || '98'}</span>
                          </div>
                          <div className="w-14 sm:w-16 flex flex-col items-center justify-center py-1.5 bg-[#fce0e7] rounded-r-md">
                            <span className="text-[14px] font-extrabold leading-none text-slate-900 tabular-nums">{eoMarket.layPrice ?? '-'}</span>
                            <span className="text-[9px] font-semibold mt-1 text-slate-600 tabular-nums">{eoMarket.layVol || '102'}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })()}

          {/* ══════════ SECTION 8: TIED MATCH (OTHERS) — Footer for T10 / T20 / ODI ══════════ */}
          {(isShowAll || selectedMarketType === "Others") && !isTestMatch && tiedMatchMarket && (
            <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200 border-t-[3px] border-t-[#0e7490] overflow-hidden">
              <div className="bg-white text-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200">
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] sm:text-sm font-extrabold uppercase tracking-tight truncate">
                    {tiedMatchMarket.name || 'TIED MATCH'}
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-[#be185d]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#be185d] animate-pulse" />
                      OPEN
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                      Max: {tiedMatchMarket.maxBet >= 1000000 ? `${(tiedMatchMarket.maxBet / 1000000).toFixed(0)}M` : `${(tiedMatchMarket.maxBet / 1000).toFixed(0)}K`} <Info size={10} className="text-slate-400" />
                    </span>
                  </div>
                </div>
                <div className="flex items-center shrink-0 w-36 sm:w-40 text-[10px] font-extrabold tracking-widest uppercase">
                  <div className="flex-1 text-center bg-sky-50 text-sky-900 py-1 rounded-tl-md border-b-2 border-sky-300">BACK</div>
                  <div className="flex-1 text-center bg-rose-50 text-rose-900 py-1 rounded-tr-md border-b-2 border-rose-300">LAY</div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {(tiedMatchMarket.runners || []).map((runner, rIdx) => {
                  const backPrice = runner.backOdds?.[0]?.price || '-';
                  const layPrice = runner.layOdds?.[0]?.price || '-';
                  return (
                    <div key={rIdx} className="flex items-stretch hover:bg-slate-50/80 transition-colors">
                      <div className="flex-1 flex flex-col justify-center px-3.5 py-2.5">
                        <span className="font-bold text-slate-900 text-[13px]">{runner.name}</span>
                        {renderRunnerExposure(`tied_${runner.name.toLowerCase()}`, 'tied_match')}
                      </div>
                      <div className="flex w-36 sm:w-40 shrink-0">
                        <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#d8ecfe] border-r border-white">
                          <span className="text-[14px] font-extrabold text-slate-900 tabular-nums">{backPrice}</span>
                        </div>
                        <div className="flex-1 flex flex-col items-center justify-center py-2.5 bg-[#fce0e7]">
                          <span className="text-[14px] font-extrabold text-slate-900 tabular-nums">{layPrice}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ══════════ ACTION BUTTONS: BET LOCK & USER BOOK (Reference Card Style) ══════════ */}
          <div className="bg-white rounded-xl border border-slate-200 border-t-[3px] border-t-[#0e7490] shadow-[0_1px_3px_rgba(15,23,42,0.06)] p-2.5 flex flex-wrap gap-2">
            <button
              onClick={() => setIsBetLockOpen((prev) => !prev)}
              className="bg-[#0e7490] hover:bg-[#155e75] active:scale-95 text-white py-2 px-4 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-bold shadow-xs transition-all cursor-pointer"
            >
              <span>Bet Lock</span>
              <ChevronDown size={14} />
            </button>

            <button
              onClick={() => setIsUserBookOpen((prev) => !prev)}
              className="bg-[#0e7490] hover:bg-[#155e75] active:scale-95 text-white py-2 px-4 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-bold shadow-xs transition-all cursor-pointer"
            >
              <BookUser size={14} />
              <span>User Book</span>
            </button>
          </div>

          {/* Bet Lock Popover */}
          {isBetLockOpen && (
            <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs flex items-center justify-between gap-2 text-slate-700 shadow-xs animate-fadeIn">
              <span className="font-semibold flex items-center gap-1.5">
                <Lock size={13} className="text-[#0e7490]" />
                Lock market bets for downline users?
              </span>
              <button
                onClick={() => {
                  alert("Bet Lock state toggled successfully.");
                  setIsBetLockOpen(false);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer shrink-0"
              >
                Confirm Lock
              </button>
            </div>
          )}

          {/* User Book Popover */}
          {isUserBookOpen && (
            <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs flex flex-col gap-1.5 text-slate-700 shadow-xs animate-fadeIn">
              <div className="flex items-center justify-between font-bold border-b border-slate-100 pb-1.5">
                <span className="text-slate-900">User Book Summary</span>
                <span className="text-slate-500 font-mono text-[10px] bg-slate-100 px-2 py-0.5 rounded-full">Total Bets: {allMatchedBets.length}</span>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="font-semibold text-slate-700">{teamA}</span>
                <span className={`font-mono font-extrabold tabular-nums ${getRunnerExposure(teamA, 'match_odds') < 0 ? 'text-[#dc2626]' : 'text-[#047857]'}`}>
                  {Math.round(getRunnerExposure(teamA, 'match_odds')).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="font-semibold text-slate-700">{teamB}</span>
                <span className={`font-mono font-extrabold tabular-nums ${getRunnerExposure(teamB, 'match_odds') < 0 ? 'text-[#dc2626]' : 'text-[#047857]'}`}>
                  {Math.round(getRunnerExposure(teamB, 'match_odds')).toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          )}

          {/* ══════════ OPEN BETS TABLE ══════════ */}
          <div className="bg-white border border-slate-200 border-t-[3px] border-t-[#0e7490] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
            <div
              onClick={() => setIsOpenBetsOpen((prev) => !prev)}
              className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between cursor-pointer select-none"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Open Bets ({allOpenBets.length})
                </span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${isLive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500 border border-slate-200"}`}>
                  <RefreshCw size={10} className="stroke-[2.2]" />
                  {isLive ? "CONNECTED" : "DISCONNECTED"}
                </span>
              </div>
              <div className="text-slate-500">
                {isOpenBetsOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </div>
            </div>

            {isOpenBetsOpen && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-white text-slate-600 font-bold border-b border-slate-200 text-[11px] uppercase tracking-wide">
                    <tr>
                      <th className="px-3.5 py-2 text-left">Runner</th>
                      <th className="px-2 py-2 text-center w-16">Price</th>
                      <th className="px-3 py-2 text-right w-20">Size</th>
                      <th className="px-3 py-2 text-left w-24">Better</th>
                      <th className="px-3.5 py-2 text-left w-24">Master</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allOpenBets.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-xs text-slate-400 font-medium">
                          No open bets
                        </td>
                      </tr>
                    ) : (
                      allOpenBets.map((bet, bIdx) => {
                        const isBack = (bet.type || "").toLowerCase() === "back";
                        return (
                          <tr
                            key={bet.id || bIdx}
                            className={isBack ? "bg-[#e9f4fe] text-slate-900" : "bg-[#fdf0f3] text-slate-900"}
                          >
                            <td className="px-3.5 py-2 font-bold text-slate-900 text-xs sm:text-[13px] leading-tight text-left">
                              {formatBetRunner(bet)}
                            </td>
                            <td className="px-2 py-2 text-center font-bold text-slate-900 text-xs sm:text-[13px] tabular-nums">
                              <div>{bet.price || bet.odds || "--"}</div>
                              {bet.effectiveOdds && bet.effectiveOdds !== (bet.price || bet.odds) && (
                                <span className="block text-[10px] text-[#047857] font-semibold" title={`Effective rate: ${bet.effectiveOdds}`}>
                                  (Eff: {bet.effectiveOdds})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-extrabold text-slate-900 text-xs sm:text-[13px] tabular-nums">
                              {Number(bet.size || bet.stake || 0).toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2 text-left font-semibold text-slate-700 text-xs sm:text-[13px] truncate">
                              {bet.better || bet.userId || "--"}
                            </td>
                            <td className="px-3.5 py-2 text-left font-semibold text-slate-700 text-xs sm:text-[13px] truncate">
                              {bet.master || "Direct"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ══════════ MATCHED BETS TABLE ══════════ */}
          <div className="bg-white border border-slate-200 border-t-[3px] border-t-[#0e7490] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div
                onClick={() => setIsMatchedBetsOpen((prev) => !prev)}
                className="flex items-center gap-2 cursor-pointer select-none"
              >
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Matched Bets ({allMatchedBets.length})
                </span>
                <div className="text-slate-500">
                  {isMatchedBetsOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </div>
              </div>

              <button
                onClick={() => setIsFullBetListOpen(true)}
                className="bg-[#0e7490] hover:bg-[#155e75] active:scale-95 text-white text-[10px] sm:text-[11px] font-bold px-3 py-1 rounded-lg shadow-xs transition-all cursor-pointer"
              >
                Full Bet List
              </button>
            </div>

            {isMatchedBetsOpen && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-white text-slate-600 font-bold border-b border-slate-200 text-[11px] uppercase tracking-wide">
                    <tr>
                      <th className="px-3.5 py-2 text-left">Runner</th>
                      <th className="px-2 py-2 text-center w-16">Price</th>
                      <th className="px-3 py-2 text-right w-20">Size</th>
                      <th className="px-3 py-2 text-left w-24">Better</th>
                      <th className="px-3.5 py-2 text-left w-24">Master</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white">
                    {allMatchedBets.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-xs text-slate-400 font-medium">
                          No matched bets on this match
                        </td>
                      </tr>
                    ) : (
                      allMatchedBets.map((bet, bIdx) => {
                        const isBack = (bet.type || "").toLowerCase() === "back";
                        const normBetRunner = (bet.runner || "").toLowerCase();
                        const isBetWon =
                          bet.status === "won" ||
                          bet.status === "WIN" ||
                          (isCompleted && winner && normBetRunner.includes(winner.toLowerCase()));

                        return (
                          <tr
                            key={bet.id || bIdx}
                            className={
                              isBack
                                ? "bg-[#e9f4fe] text-slate-900 hover:bg-[#d8ecfe]"
                                : "bg-[#fdf0f3] text-slate-900 hover:bg-[#fce0e7]"
                            }
                          >
                            <td className="px-3.5 py-2 font-bold text-slate-900 text-xs sm:text-[13px] leading-tight text-left">
                              <div className="flex items-center gap-1.5">
                                <span>{formatBetRunner(bet)}</span>
                                {isCompleted && (
                                  <span
                                    className={`text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase ${
                                      isBetWon ? "bg-emerald-700 text-white" : "bg-rose-700 text-white"
                                    }`}
                                  >
                                    {isBetWon ? "WON" : "LOST"}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2 text-center font-bold text-slate-900 text-xs sm:text-[13px] tabular-nums">
                              <div>{bet.price || bet.odds || "--"}</div>
                              {bet.effectiveOdds && bet.effectiveOdds !== (bet.price || bet.odds) && (
                                <span className="block text-[10px] text-[#047857] font-semibold" title={`Effective rate: ${bet.effectiveOdds}`}>
                                  (Eff: {bet.effectiveOdds})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-extrabold text-slate-900 text-xs sm:text-[13px] tabular-nums">
                              {Number(bet.size || bet.stake || 0).toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2 text-left font-semibold text-slate-700 text-xs sm:text-[13px] truncate">
                              {bet.better || bet.userId || "--"}
                            </td>
                            <td className="px-3.5 py-2 text-left font-semibold text-slate-700 text-xs sm:text-[13px] truncate">
                              {bet.master || "Direct"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ══════════ FULL BET LIST MODAL ══════════ */}
          {isFullBetListOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3">
              <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200 border-t-[3px] border-t-[#0e7490]">
                <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={17} className="text-cyan-400" />
                    <h2 className="text-sm md:text-base font-extrabold uppercase tracking-wide">
                      Full Matched Bets List ({allMatchedBets.length})
                    </h2>
                  </div>
                  <button
                    onClick={() => setIsFullBetListOpen(false)}
                    className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Filter Input */}
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    placeholder="Filter by Runner, Better, Master, or Type..."
                    className="w-full text-xs bg-white border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0e7490] focus:ring-2 focus:ring-cyan-100"
                  />
                  {filterSearch && (
                    <button
                      onClick={() => setFilterSearch("")}
                      className="text-xs text-slate-600 hover:text-slate-900 font-bold px-2 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto flex-1 p-2.5">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-800 text-white font-bold sticky top-0 text-[11px] uppercase tracking-wide">
                      <tr>
                        <th className="px-3 py-2 rounded-tl-lg">Runner</th>
                        <th className="px-2 py-2 text-center w-[85px]">Market</th>
                        <th className="px-2 py-2 text-center w-[60px]">Type</th>
                        <th className="px-2 py-2 text-center w-[65px]">Price</th>
                        <th className="px-3 py-2 text-right w-[85px]">Stake</th>
                        <th className="px-2 py-2 text-center w-[70px]">Share %</th>
                        <th className="px-3 py-2 text-right w-[95px]">My Stake</th>
                        <th className="px-3 py-2">Better</th>
                        <th className="px-3 py-2">Master</th>
                        <th className="px-3 py-2 text-right w-[90px] rounded-tr-lg">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {allMatchedBets
                        .filter((b) => {
                          if (!filterSearch) return true;
                          const q = filterSearch.toLowerCase();
                          return (
                            (b.runner || "").toLowerCase().includes(q) ||
                            (b.better || "").toLowerCase().includes(q) ||
                            (b.master || "").toLowerCase().includes(q) ||
                            (b.type || "").toLowerCase().includes(q) ||
                            (b.marketType || "").toLowerCase().includes(q)
                          );
                        })
                        .map((bet, idx) => {
                          const isBack = (bet.type || "").toLowerCase() === "back";
                          return (
                            <tr
                              key={bet.id || idx}
                              className={isBack ? "bg-sky-50/50 hover:bg-sky-50" : "bg-rose-50/50 hover:bg-rose-50"}
                            >
                              <td className="px-3 py-2 font-bold text-slate-900">
                                {formatBetRunner(bet)}
                              </td>
                              <td className="px-2 py-2 text-center">
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                  {bet.marketType || "Match Odds"}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-center">
                                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase ${isBack ? "bg-sky-100 text-sky-800" : "bg-rose-100 text-rose-800"}`}>
                                  {bet.type}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-center font-bold text-slate-800 tabular-nums">
                                {bet.price || bet.odds}
                              </td>
                              <td className="px-3 py-2 text-right font-extrabold text-slate-900 tabular-nums">
                                ₹{Number(bet.size || bet.stake || 0).toLocaleString("en-IN")}
                              </td>
                              <td className="px-2 py-2 text-center font-bold text-slate-600 tabular-nums">
                                {bet.sharePercent != null ? `${bet.sharePercent}%` : "--"}
                              </td>
                              <td className="px-3 py-2 text-right font-extrabold text-[#0e7490] tabular-nums">
                                ₹{Number(bet.parentStake != null ? bet.parentStake : (bet.size || 0) * ((bet.sharePercent || 10) / 100)).toLocaleString("en-IN")}
                              </td>
                              <td className="px-3 py-2 font-bold text-slate-800">
                                {bet.better || bet.userId}
                              </td>
                              <td className="px-3 py-2 font-bold text-slate-800">
                                {bet.master || "Direct"}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-400 font-mono text-[10px] tabular-nums">
                                {bet.createdAt ? new Date(bet.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--"}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
                  <button
                    onClick={() => setIsFullBetListOpen(false)}
                    className="bg-[#0f172a] hover:bg-slate-800 text-white text-xs font-bold px-4 py-1.5 rounded-lg cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
