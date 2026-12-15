"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getApiUrl, getAuthToken } from "@/lib/apiConfig";
import { useDashboard } from "../../../components/DashboardLayout";
import CasinoLayout from "../../../components/casino/CasinoLayout";
import AviatorCanvas from "../../../components/aviator/AviatorCanvas";
import AviatorBetPanel from "../../../components/aviator/AviatorBetPanel";
import AviatorSidePanel from "../../../components/aviator/AviatorSidePanel";
import AviatorRules from "../../../components/aviator/AviatorRules";
import { aviatorSoundFX } from "../../../lib/aviatorSoundFX";

const BETTING_DURATION = 5.0;
const GROWTH_RATE = 0.095;

const INITIAL_SLOTS = [
  { id: 1, amount: "100", autoCashout: false, autoMult: "2.00", activeBet: null, queuedForNext: false, cashedOutAt: null, winAmount: 0 },
  { id: 2, amount: "100", autoCashout: false, autoMult: "2.00", activeBet: null, queuedForNext: false, cashedOutAt: null, winAmount: 0 },
];

const getSessionUsername = () => {
  if (typeof window === "undefined") return "";
  try {
    return JSON.parse(localStorage.getItem("user_session") || "{}").username || "";
  } catch {
    return "";
  }
};

function formatRoundDisplayId(id) {
  if (!id) return "—";
  const parts = String(id).split("-");
  return parts.length >= 4 ? `${parts[1].slice(-4)}.${parts[3]}` : String(id);
}

export default function AviatorPage() {
  const { socket, walletBalance, fetchWallet, updateWalletBalance } = useDashboard();

  const [isReady, setIsReady] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [activeTab, setActiveTab] = useState("game"); // "game" | "results" | "rules"
  const [isMuted, setIsMuted] = useState(false);

  const [status, setStatus] = useState("BETTING"); // "BETTING" | "FLYING" | "CRASHED"
  const [multiplier, setMultiplier] = useState(1.0);
  const [countdown, setCountdown] = useState(BETTING_DURATION);
  const [roundId, setRoundId] = useState("—");
  const [playerCount, setPlayerCount] = useState(1);

  const [history, setHistory] = useState([]);
  const [slots, setSlots] = useState(INITIAL_SLOTS);
  const [myBets, setMyBets] = useState([]);
  const [liveBets, setLiveBets] = useState([]);
  const [toast, setToast] = useState(null);

  const readyRef = useRef(false);
  const statusRef = useRef("BETTING");
  const roundIdRef = useRef(null);
  const flightAnchorRef = useRef({ active: false, startLocalMs: 0, growthRate: GROWTH_RATE });
  const inFlightSlotRef = useRef(new Set());

  useEffect(() => {
    aviatorSoundFX.setMuted(isMuted);
  }, [isMuted]);

  const showToast = useCallback((msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const syncWallet = useCallback(
    (newBal) => {
      if (typeof newBal === "number" && Number.isFinite(newBal)) {
        updateWalletBalance(newBal);
      }
      fetchWallet();
    },
    [fetchWallet, updateWalletBalance]
  );

  const applyServerState = useCallback((state) => {
    if (!state) return;

    if (state.roundId && roundIdRef.current !== state.roundId) {
      const prevId = roundIdRef.current;
      roundIdRef.current = state.roundId;
      setRoundId(formatRoundDisplayId(state.roundId));
      if (prevId && state.status === "BETTING") {
        setSlots((prev) =>
          prev.map((s) => ({
            ...s,
            activeBet: null,
            cashedOutAt: null,
            winAmount: 0,
          }))
        );
      }
    }

    if (Array.isArray(state.history)) {
      setHistory(state.history);
    }
    if (Array.isArray(state.liveBets)) {
      setLiveBets(state.liveBets);
    }
    if (typeof state.playerCount === "number") {
      setPlayerCount(Math.max(1, state.playerCount));
    }

    if (state.status && state.status !== "IDLE") {
      const prevStatus = statusRef.current;
      statusRef.current = state.status;
      setStatus(state.status);

      if (state.status === "BETTING") {
        flightAnchorRef.current.active = false;
        setMultiplier(1.0);
        if (typeof state.countdown === "number") setCountdown(state.countdown);
      } else if (state.status === "FLYING") {
        if (prevStatus !== "FLYING") {
          aviatorSoundFX.playTakeoff();
        }
        const elapsedMs = Number(state.elapsedMs) || 0;
        flightAnchorRef.current = {
          active: true,
          startLocalMs: performance.now() - elapsedMs,
          growthRate: state.growthRate || GROWTH_RATE,
        };
        if (typeof state.multiplier === "number") setMultiplier(state.multiplier);
      } else if (state.status === "CRASHED") {
        flightAnchorRef.current.active = false;
        if (prevStatus !== "CRASHED") {
          aviatorSoundFX.playCrash();
        }
        if (typeof state.multiplier === "number") setMultiplier(state.multiplier);
        else if (typeof state.crashPoint === "number") setMultiplier(state.crashPoint);
      }
    }
  }, []);

  const fetchActiveBets = useCallback(async () => {
    const token = getAuthToken();
    if (!token) return;
    try {
      const res = await fetch(`${getApiUrl()}/api/aviator/active-bets`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.recentBets)) {
        setMyBets(
          data.recentBets.map((b) => ({
            ...b,
            roundId: formatRoundDisplayId(b.roundId),
          }))
        );
      }
      setSlots((prev) =>
        prev.map((slot, idx) => {
          const active = (data.activeBets || []).find((b) => Number(b.slotIndex) === idx);
          const queued = (data.queuedBets || []).find((q) => Number(q.slotIndex) === idx);
          if (active) {
            return {
              ...slot,
              amount: String(active.amount),
              autoCashout: Boolean(active.autoCashout),
              autoMult: active.autoMult ? Number(active.autoMult).toFixed(2) : slot.autoMult,
              activeBet: active.status === "ACTIVE" ? { id: active.id, amount: active.amount } : null,
              queuedForNext: Boolean(queued),
              cashedOutAt: active.status === "CASHED_OUT" ? active.cashoutMult : null,
              winAmount: active.status === "CASHED_OUT" ? active.netProfit : 0,
            };
          }
          if (queued) {
            return {
              ...slot,
              amount: String(queued.amount),
              autoCashout: Boolean(queued.autoCashout),
              autoMult: queued.autoMult ? Number(queued.autoMult).toFixed(2) : slot.autoMult,
              activeBet: null,
              queuedForNext: true,
              cashedOutAt: null,
              winAmount: 0,
            };
          }
          return { ...slot, activeBet: null, queuedForNext: false, cashedOutAt: null, winAmount: 0 };
        })
      );
    } catch {}
  }, []);

  const fetchGameState = useCallback(async () => {
    try {
      const res = await fetch(`${getApiUrl()}/api/aviator/state`);
      if (res.ok) {
        const data = await res.json();
        applyServerState(data);
      }
    } catch {}
  }, [applyServerState]);

  useEffect(() => {
    fetchGameState();
    fetchActiveBets();
  }, [fetchGameState, fetchActiveBets]);

  // Smooth 60fps local multiplier extrapolation synchronized to authoritative server ticks
  useEffect(() => {
    if (!isReady) return;
    let frameId;
    const step = () => {
      const anchor = flightAnchorRef.current;
      if (anchor.active && statusRef.current === "FLYING") {
        const sec = Math.max(0, (performance.now() - anchor.startLocalMs) / 1000);
        const smoothMult = Number(Math.exp(anchor.growthRate * sec).toFixed(2));
        setMultiplier((prev) => (smoothMult >= prev ? smoothMult : prev));
      }
      frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [isReady]);

  // Socket.IO subscriptions for room 'aviator'
  useEffect(() => {
    if (!socket || !isReady) return;

    const userId = getSessionUsername();
    if (socket.connected) {
      socket.emit("join_aviator");
      socket.emit("aviator_ready", { userId });
    }

    const handleConnect = () => {
      if (readyRef.current) {
        socket.emit("join_aviator");
        socket.emit("aviator_ready", { userId: getSessionUsername() });
      }
    };

    const onState = (state) => {
      applyServerState(state);
    };

    const onRoundStart = (state) => {
      flightAnchorRef.current.active = false;
      setSlots((prev) =>
        prev.map((s) => ({
          ...s,
          activeBet: null,
          cashedOutAt: null,
          winAmount: 0,
        }))
      );
      applyServerState(state);
    };

    const onTakeoff = (data) => {
      statusRef.current = "FLYING";
      setStatus("FLYING");
      setMultiplier(1.0);
      flightAnchorRef.current = {
        active: true,
        startLocalMs: performance.now(),
        growthRate: data?.growthRate || GROWTH_RATE,
      };
      if (Array.isArray(data?.liveBets)) setLiveBets(data.liveBets);
      aviatorSoundFX.playTakeoff();
    };

    const onTick = (data) => {
      if (!data) return;
      if (statusRef.current !== "FLYING") {
        statusRef.current = "FLYING";
        setStatus("FLYING");
      }
      if (typeof data.elapsedMs === "number") {
        flightAnchorRef.current = {
          active: true,
          startLocalMs: performance.now() - data.elapsedMs,
          growthRate: GROWTH_RATE,
        };
      }
      if (typeof data.multiplier === "number") setMultiplier(data.multiplier);
      if (Array.isArray(data.liveBets)) setLiveBets(data.liveBets);
      if (typeof data.playerCount === "number") setPlayerCount(Math.max(1, data.playerCount));
    };

    const onCrash = (data) => {
      if (!data) return;
      flightAnchorRef.current.active = false;
      statusRef.current = "CRASHED";
      setStatus("CRASHED");
      const cp = Number(data.crashPoint || data.multiplier || 1.0);
      setMultiplier(cp);
      aviatorSoundFX.playCrash();

      if (Array.isArray(data.history)) setHistory(data.history);
      if (Array.isArray(data.liveBets)) setLiveBets(data.liveBets);
    };

    const onBetPlaced = (data) => {
      if (Array.isArray(data?.liveBets)) setLiveBets(data.liveBets);
    };

    const onBetCancelled = (data) => {
      if (Array.isArray(data?.liveBets)) setLiveBets(data.liveBets);
    };

    const onCashoutRoom = (data) => {
      if (!data) return;
      setLiveBets((prev) =>
        prev.map((p) =>
          p.id === data.id
            ? { ...p, cashedOut: true, cashoutMult: data.cashoutMult, payout: data.payout, status: "CASHED_OUT" }
            : p
        )
      );
    };

    const onWalletPayout = (data) => {
      if (!data) return;
      aviatorSoundFX.playCashout();
      syncWallet(data.balance);
      const slotIdx = Number(data.slotIndex);
      setSlots((prev) =>
        prev.map((s, idx) =>
          idx === slotIdx
            ? { ...s, activeBet: null, cashedOutAt: data.cashoutMult, winAmount: data.netProfit }
            : s
        )
      );
      setMyBets((prev) => {
        if (prev.some((b) => b.id === data.betId)) return prev;
        return [
          {
            id: data.betId,
            roundId: formatRoundDisplayId(data.roundId),
            amount: data.amount,
            status: "WON",
            cashoutMult: data.cashoutMult,
            payout: data.payout,
          },
          ...prev.slice(0, 19),
        ];
      });
      showToast(
        `${data.isAuto ? "Auto Cashout" : "Cashed out"} @ ${Number(data.cashoutMult).toFixed(2)}x (+₹${Number(data.payout).toLocaleString("en-IN")})`,
        "win"
      );
    };

    const onRoundLost = (data) => {
      if (!data?.bets?.length) return;
      setMyBets((prev) => {
        const additions = data.bets
          .filter((b) => !prev.some((existing) => existing.id === b.betId))
          .map((b) => ({
            id: b.betId,
            roundId: formatRoundDisplayId(b.roundId),
            amount: b.amount,
            status: "LOST",
            crashMult: b.crashPoint,
          }));
        return [...additions, ...prev].slice(0, 20);
      });
    };

    const onQueueResult = (data) => {
      if (!data) return;
      const slotIdx = Number(data.slotIndex);
      if (data.success && data.bet) {
        syncWallet(data.balance);
        setSlots((prev) =>
          prev.map((s, idx) =>
            idx === slotIdx
              ? { ...s, queuedForNext: false, activeBet: { id: data.bet.id, amount: data.bet.amount }, cashedOutAt: null, winAmount: 0 }
              : s
          )
        );
      } else {
        setSlots((prev) => prev.map((s, idx) => (idx === slotIdx ? { ...s, queuedForNext: false } : s)));
        if (data.error) showToast(data.error, "error");
      }
    };

    socket.on("connect", handleConnect);
    socket.on("aviator_state", onState);
    socket.on("aviator_round_start", onRoundStart);
    socket.on("aviator_takeoff", onTakeoff);
    socket.on("aviator_tick", onTick);
    socket.on("aviator_crash", onCrash);
    socket.on("aviator_bet_placed", onBetPlaced);
    socket.on("aviator_bet_cancelled", onBetCancelled);
    socket.on("aviator_cashout", onCashoutRoom);
    socket.on("aviator_wallet_payout", onWalletPayout);
    socket.on("aviator_round_lost", onRoundLost);
    socket.on("aviator_queue_result", onQueueResult);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("aviator_state", onState);
      socket.off("aviator_round_start", onRoundStart);
      socket.off("aviator_takeoff", onTakeoff);
      socket.off("aviator_tick", onTick);
      socket.off("aviator_crash", onCrash);
      socket.off("aviator_bet_placed", onBetPlaced);
      socket.off("aviator_bet_cancelled", onBetCancelled);
      socket.off("aviator_cashout", onCashoutRoom);
      socket.off("aviator_wallet_payout", onWalletPayout);
      socket.off("aviator_round_lost", onRoundLost);
      socket.off("aviator_queue_result", onQueueResult);
    };
  }, [socket, isReady, applyServerState, syncWallet, showToast]);

  // Fallback REST polling only when Socket.IO is disconnected
  useEffect(() => {
    if (!isReady) return;
    const pollId = setInterval(() => {
      if (!socket || !socket.connected) {
        fetchGameState();
      }
    }, 1000);
    return () => clearInterval(pollId);
  }, [isReady, socket, fetchGameState]);

  // Leave notification on unmount
  useEffect(() => {
    return () => {
      if (readyRef.current) {
        const userId = getSessionUsername();
        const token = getAuthToken();
        if (socket?.connected) {
          socket.emit("leave_aviator", { userId });
        }
        if (token) {
          fetch(`${getApiUrl()}/api/aviator/leave`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            keepalive: true,
          }).catch(() => {});
        }
      }
    };
  }, [socket]);

  const handleReadyToStart = async () => {
    if (isStarting) return;
    setIsStarting(true);
    aviatorSoundFX.playClick();
    readyRef.current = true;
    setIsReady(true);

    const userId = getSessionUsername();
    const token = getAuthToken();

    if (socket?.connected) {
      socket.emit("join_aviator");
      socket.emit("aviator_ready", { userId });
    }

    if (token) {
      try {
        const res = await fetch(`${getApiUrl()}/api/aviator/ready`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.state) applyServerState(data.state);
        }
      } catch {}
    }

    fetchActiveBets();
    setIsStarting(false);
  };

  const handleLeaveTable = async () => {
    aviatorSoundFX.playClick();
    readyRef.current = false;
    setIsReady(false);

    const userId = getSessionUsername();
    const token = getAuthToken();

    if (socket?.connected) {
      socket.emit("leave_aviator", { userId });
    }
    if (token) {
      fetch(`${getApiUrl()}/api/aviator/leave`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleUpdateSlot = (idx, patch) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleSlotAction = async (idx) => {
    if (!isReady) return;
    if (inFlightSlotRef.current.has(idx)) return;

    const token = getAuthToken();
    if (!token) {
      showToast("Please log in to place a bet", "error");
      return;
    }

    const slot = slots[idx];
    const stake = parseFloat(slot.amount);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };

    inFlightSlotRef.current.add(idx);
    try {
      if (status === "BETTING") {
        if (slot.activeBet) {
          const res = await fetch(`${getApiUrl()}/api/aviator/cancel`, {
            method: "POST",
            headers,
            body: JSON.stringify({ slotIndex: idx }),
          });
          const data = await res.json();
          if (!res.ok) {
            showToast(data.error || "Could not cancel bet", "error");
          } else {
            aviatorSoundFX.playClick();
            handleUpdateSlot(idx, { activeBet: null });
            syncWallet(data.balance);
          }
          return;
        }

        if (!Number.isFinite(stake) || stake < 10) {
          showToast("Minimum bet is ₹10", "error");
          return;
        }
        if (Number(walletBalance) < stake) {
          showToast("Insufficient balance", "error");
          return;
        }

        const res = await fetch(`${getApiUrl()}/api/aviator/bet`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            slotIndex: idx,
            amount: stake,
            autoCashout: Boolean(slot.autoCashout),
            autoMult: slot.autoCashout ? parseFloat(slot.autoMult) : null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || "Bet placement failed", "error");
        } else {
          aviatorSoundFX.playClick();
          handleUpdateSlot(idx, {
            activeBet: { id: data.bet.id, amount: stake },
            cashedOutAt: null,
            winAmount: 0,
          });
          syncWallet(data.balance);
        }
      } else if (status === "FLYING") {
        if (slot.activeBet && !slot.cashedOutAt) {
          const res = await fetch(`${getApiUrl()}/api/aviator/cashout`, {
            method: "POST",
            headers,
            body: JSON.stringify({ slotIndex: idx }),
          });
          const data = await res.json();
          if (!res.ok) {
            showToast(data.error || "Cashout failed", "error");
          } else {
            aviatorSoundFX.playCashout();
            handleUpdateSlot(idx, {
              activeBet: null,
              cashedOutAt: data.cashoutMult,
              winAmount: data.netProfit,
            });
            syncWallet(data.balance);
            setMyBets((prev) => {
              if (prev.some((b) => b.id === data.betId)) return prev;
              return [
                {
                  id: data.betId,
                  roundId: formatRoundDisplayId(data.roundId),
                  amount: stake,
                  status: "WON",
                  cashoutMult: data.cashoutMult,
                  payout: data.payout,
                },
                ...prev.slice(0, 19),
              ];
            });
            showToast(
              `Cashed out @ ${Number(data.cashoutMult).toFixed(2)}x (+₹${Number(data.payout).toLocaleString("en-IN")})`,
              "win"
            );
          }
        } else if (slot.queuedForNext) {
          const res = await fetch(`${getApiUrl()}/api/aviator/cancel-queue`, {
            method: "POST",
            headers,
            body: JSON.stringify({ slotIndex: idx }),
          });
          if (res.ok) {
            aviatorSoundFX.playClick();
            handleUpdateSlot(idx, { queuedForNext: false });
          }
        } else {
          if (!Number.isFinite(stake) || stake < 10) {
            showToast("Minimum bet is ₹10", "error");
            return;
          }
          const res = await fetch(`${getApiUrl()}/api/aviator/queue`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              slotIndex: idx,
              amount: stake,
              autoCashout: Boolean(slot.autoCashout),
              autoMult: slot.autoCashout ? parseFloat(slot.autoMult) : null,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            showToast(data.error || "Could not queue bet", "error");
          } else {
            aviatorSoundFX.playClick();
            handleUpdateSlot(idx, { queuedForNext: true });
          }
        }
      } else if (status === "CRASHED" && slot.queuedForNext) {
        const res = await fetch(`${getApiUrl()}/api/aviator/cancel-queue`, {
          method: "POST",
          headers,
          body: JSON.stringify({ slotIndex: idx }),
        });
        if (res.ok) {
          aviatorSoundFX.playClick();
          handleUpdateSlot(idx, { queuedForNext: false });
        }
      }
    } catch {
      showToast("Network error — please try again", "error");
    } finally {
      inFlightSlotRef.current.delete(idx);
    }
  };

  return (
    <div className="relative w-full min-h-full bg-[#070d16] text-white font-sans select-none">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-xl text-xs font-black shadow-2xl border ${
            toast.type === "win"
              ? "bg-emerald-950 border-emerald-400/70 text-emerald-300"
              : toast.type === "error"
              ? "bg-rose-950 border-rose-500/70 text-rose-200"
              : "bg-slate-900 border-white/20 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      <CasinoLayout
        leftContent={
          <div className="relative flex flex-col flex-1">
            {/* Top Utility Bar (AVIATOR + Game / Results / Rules tabs) */}
            <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 bg-[#0b1322] border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-[#00c766] animate-pulse" />
                <h1 className="text-sm sm:text-base font-black tracking-wider uppercase text-white">
                  AVIATOR
                </h1>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-[#00c766]/15 border border-[#00c766]/40 text-[#00c766] text-[10px] font-black uppercase">
                  Dynamic City
                </span>
              </div>

              <div className="flex items-center bg-[#060b12] p-0.5 rounded-lg border border-white/10">
                {[
                  { id: "game", label: "Game" },
                  { id: "results", label: "Results" },
                  { id: "rules", label: "Rules" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-black transition cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-[#00c766] text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {activeTab === "rules" ? (
              <AviatorRules />
            ) : activeTab === "results" ? (
              <div className="p-4 sm:p-6 space-y-4 bg-[#0a131f] flex-1">
                <h3 className="text-base font-black uppercase tracking-wider text-white">
                  Recent Flight Multipliers
                </h3>
                <div className="flex flex-wrap gap-2">
                  {history.map((mult, idx) => (
                    <span
                      key={idx}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-black border ${
                        mult >= 5
                          ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                          : mult >= 2
                          ? "bg-emerald-500/15 border-emerald-500/40 text-[#00c766]"
                          : "bg-slate-800 border-white/10 text-slate-300"
                      }`}
                    >
                      {mult.toFixed(2)}x
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Dynamic City Flight Arena */}
                <AviatorCanvas
                  status={status}
                  multiplier={multiplier}
                  countdown={countdown}
                  maxCountdown={BETTING_DURATION}
                  playerCount={playerCount}
                  isMuted={isMuted}
                  setIsMuted={setIsMuted}
                  isReady={isReady}
                  onLeave={handleLeaveTable}
                />

                {/* Recent Multipliers Strip + Round ID */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#060b12] border-b border-white/10">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {history.slice(0, 8).map((mult, idx) => (
                      <span
                        key={idx}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-black shrink-0 border ${
                          mult >= 5
                            ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                            : mult >= 2
                            ? "bg-emerald-500/15 border-emerald-500/40 text-[#00c766]"
                            : "bg-slate-800/90 border-white/15 text-slate-200"
                        }`}
                      >
                        {mult.toFixed(2)}
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 shrink-0 text-right leading-tight">
                    <span className="text-slate-500 mr-1">Round ID:</span>
                    <span className="text-slate-200 font-bold">{roundId}</span>
                  </div>
                </div>

                {/* Dual Bet Controls */}
                <AviatorBetPanel
                  slots={slots}
                  status={status}
                  multiplier={multiplier}
                  isReady={isReady}
                  onUpdateSlot={handleUpdateSlot}
                  onSlotAction={handleSlotAction}
                />
              </>
            )}

            {/* Ready to Start Gate Overlay (matching Casino Gameplay style) */}
            {!isReady && (
              <div className="absolute inset-0 z-40 bg-[#050911]/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
                <div className="w-full max-w-md bg-[#0b1322] border border-amber-500/40 rounded-3xl overflow-hidden shadow-[0_0_55px_rgba(245,158,11,0.25)]">
                  {/* Realistic Aviator City Flight Hero Artwork */}
                  <div className="relative w-full h-44 sm:h-52 overflow-hidden bg-[#071324]">
                    <img
                      src="/images/aviator_gameplay.jpg"
                      alt="Aviator Gameplay"
                      className="w-full h-full object-cover object-center"
                    />

                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b1322] via-[#0b1322]/25 to-transparent" />
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-emerald-400/50 text-emerald-300 text-[10px] font-black uppercase tracking-widest backdrop-blur-md">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      Live Flight Ready
                    </div>
                  </div>

                  {/* Body & Ready CTA */}
                  <div className="p-5 sm:p-6 pt-3 text-center space-y-4">
                    <div className="space-y-1.5">
                      <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase italic">
                        Aviator Gameplay
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        Dynamic city flight • Dual bet panels • Cashout before <strong className="text-amber-400">Fly-Away</strong>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleReadyToStart}
                      className="w-full py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-green-400 to-teal-400 text-slate-950 font-black text-sm uppercase tracking-[0.18em] shadow-[0_10px_30px_-5px_rgba(16,185,129,0.55)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2 touch-manipulation"
                    >
                      <span>▶</span>
                      <span>Ready to Start</span>
                    </button>

                    {history.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-center gap-1.5 flex-wrap">
                        <span className="text-[10px] text-slate-500 font-bold uppercase mr-1">Recent:</span>
                        {history.slice(0, 6).map((mult, i) => (
                          <span
                            key={i}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black border ${
                              mult >= 2
                                ? "bg-emerald-500/15 text-[#00c766] border-emerald-500/30"
                                : "bg-slate-800 text-slate-300 border-white/10"
                            }`}
                          >
                            {mult.toFixed(2)}x
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        }
        rightContent={
          <AviatorSidePanel
            history={history}
            myBets={myBets}
            liveBets={liveBets}
          />
        }
      />
    </div>
  );
}
