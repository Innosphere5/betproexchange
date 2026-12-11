"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useDashboard } from "../../../components/DashboardLayout";
import CasinoLayout from "../../../components/casino/CasinoLayout";
import AviatorCanvas from "../../../components/aviator/AviatorCanvas";
import AviatorBetPanel from "../../../components/aviator/AviatorBetPanel";
import AviatorSidePanel from "../../../components/aviator/AviatorSidePanel";
import AviatorRules from "../../../components/aviator/AviatorRules";
import { aviatorSoundFX } from "../../../lib/aviatorSoundFX";

const BETTING_DURATION = 5.0;
const CRASH_HOLD_DURATION = 3.0;

const INITIAL_SLOTS = [
  { id: 1, amount: "100", autoCashout: false, autoMult: "2.00", activeBet: null, queuedForNext: false, cashedOutAt: null, winAmount: 0 },
  { id: 2, amount: "100", autoCashout: false, autoMult: "2.00", activeBet: null, queuedForNext: false, cashedOutAt: null, winAmount: 0 },
];

function generateCrashPoint() {
  const r = Math.random();
  if (r < 0.08) return 1.0 + Math.random() * 0.15;
  const raw = 0.96 / (1 - r);
  return Math.min(25, Math.max(1.05, Number(raw.toFixed(2))));
}

function generateRoundId() {
  const num = Math.floor(1000 + Math.random() * 9000);
  const hex = Math.random().toString(16).substring(2, 10).toUpperCase();
  return `${num}.${hex}`;
}

function generateMockLiveBets() {
  const names = ["rahul_77", "vikram_x", "amit_pro", "karan_99", "rohit_bp", "arjun_live", "sagar_k", "dev_07"];
  return names.map((user, i) => ({
    id: `mock-${i}`,
    user,
    amount: [500, 1000, 2000, 5000, 1500, 3000, 2500, 10000][i % 8],
    targetMult: Number((1.25 + (i * 0.45) + Math.random() * 0.8).toFixed(2)),
    cashedOut: false,
    cashoutMult: 0,
  }));
}

export default function AviatorPage() {
  const { walletBalance, updateWalletBalance } = useDashboard();

  const [isReady, setIsReady] = useState(false);
  const [activeTab, setActiveTab] = useState("game"); // "game" | "results" | "rules"
  const [isMuted, setIsMuted] = useState(false);

  const [status, setStatus] = useState("BETTING"); // "BETTING" | "FLYING" | "CRASHED"
  const [multiplier, setMultiplier] = useState(1.0);
  const [countdown, setCountdown] = useState(BETTING_DURATION);
  const [roundId, setRoundId] = useState("9022.6B1B9A10");
  const [playerCount, setPlayerCount] = useState(199);

  const [history, setHistory] = useState([2.15, 1.39, 1.52, 1.11, 1.50, 1.00, 4.82, 1.76, 3.12, 1.24]);
  const [slots, setSlots] = useState(INITIAL_SLOTS);
  const [myBets, setMyBets] = useState([]);
  const [liveBets, setLiveBets] = useState(generateMockLiveBets);
  const [toast, setToast] = useState(null);

  const crashPointRef = useRef(generateCrashPoint());
  const roundStartRef = useRef(Date.now());
  const phaseRef = useRef("BETTING");
  const slotsRef = useRef(slots);
  const walletRef = useRef(walletBalance);

  useEffect(() => {
    slotsRef.current = slots;
  }, [slots]);

  useEffect(() => {
    walletRef.current = Number(walletBalance) || 0;
  }, [walletBalance]);

  useEffect(() => {
    aviatorSoundFX.setMuted(isMuted);
  }, [isMuted]);

  const showToast = useCallback((msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const cashoutSlot = useCallback(
    (slotIdx, currentMult) => {
      const target = slotsRef.current[slotIdx];
      if (!target?.activeBet || target.cashedOutAt) return;

      const stake = Number(target.activeBet.amount);
      const payout = Math.round(stake * currentMult);
      const profit = payout - stake;

      aviatorSoundFX.playCashout();
      updateWalletBalance(walletRef.current + payout);

      setSlots((prev) =>
        prev.map((s, idx) =>
          idx === slotIdx
            ? { ...s, activeBet: null, cashedOutAt: currentMult, winAmount: profit }
            : s
        )
      );

      setMyBets((prev) => [
        {
          id: `${roundId}-${slotIdx}-${Date.now()}`,
          roundId,
          amount: stake,
          status: "WON",
          cashoutMult: currentMult,
          payout,
        },
        ...prev.slice(0, 19),
      ]);

      showToast(`Cashed out @ ${currentMult.toFixed(2)}x (+₹${payout.toLocaleString("en-IN")})`, "win");
    },
    [roundId, showToast, updateWalletBalance]
  );

  // Main flight loop once player clicks Ready to Start
  useEffect(() => {
    if (!isReady) return;

    roundStartRef.current = Date.now();
    phaseRef.current = "BETTING";
    setStatus("BETTING");
    setCountdown(BETTING_DURATION);
    setMultiplier(1.0);

    const interval = setInterval(() => {
      const now = Date.now();
      const elapsedSec = (now - roundStartRef.current) / 1000;

      if (phaseRef.current === "BETTING") {
        const rem = Math.max(0, BETTING_DURATION - elapsedSec);
        setCountdown(rem);

        if (rem <= 0) {
          phaseRef.current = "FLYING";
          roundStartRef.current = now;
          crashPointRef.current = generateCrashPoint();
          setStatus("FLYING");
          setMultiplier(1.0);
          aviatorSoundFX.playTakeoff();
        }
      } else if (phaseRef.current === "FLYING") {
        // Exponential multiplier growth curve
        const currentMult = Number(Math.pow(Math.E, 0.095 * elapsedSec).toFixed(2));
        const crashAt = crashPointRef.current;

        if (currentMult >= crashAt) {
          // Crashed / Flew Away
          phaseRef.current = "CRASHED";
          roundStartRef.current = now;
          setStatus("CRASHED");
          setMultiplier(crashAt);
          aviatorSoundFX.playCrash();

          setHistory((prev) => [crashAt, ...prev.slice(0, 29)]);

          // Mark uncashed active bets as OUT
          const lostEntries = [];
          slotsRef.current.forEach((s, idx) => {
            if (s.activeBet && !s.cashedOutAt) {
              lostEntries.push({
                id: `${roundId}-${idx}-${now}`,
                roundId,
                amount: Number(s.activeBet.amount),
                status: "LOST",
                crashMult: crashAt,
              });
            }
          });
          if (lostEntries.length > 0) {
            setMyBets((prev) => [...lostEntries, ...prev].slice(0, 20));
          }
        } else {
          setMultiplier(currentMult);

          // Update mock live players cashing out
          setLiveBets((prev) =>
            prev.map((p) =>
              !p.cashedOut && currentMult >= p.targetMult
                ? { ...p, cashedOut: true, cashoutMult: currentMult }
                : p
            )
          );

          // Check Auto Cashout on active slots
          slotsRef.current.forEach((s, idx) => {
            if (s.activeBet && !s.cashedOutAt && s.autoCashout) {
              const target = parseFloat(s.autoMult);
              if (Number.isFinite(target) && target >= 1.05 && currentMult >= target) {
                cashoutSlot(idx, currentMult);
              }
            }
          });
        }
      } else if (phaseRef.current === "CRASHED") {
        if (elapsedSec >= CRASH_HOLD_DURATION) {
          // Start next betting round
          phaseRef.current = "BETTING";
          roundStartRef.current = now;
          const nextId = generateRoundId();
          setRoundId(nextId);
          setStatus("BETTING");
          setCountdown(BETTING_DURATION);
          setMultiplier(1.0);
          setPlayerCount(170 + Math.floor(Math.random() * 65));
          setLiveBets(generateMockLiveBets());

          // Promote queued bets into active bets for the new round
          setSlots((prev) =>
            prev.map((s) => {
              if (s.queuedForNext) {
                const stake = Number(s.amount) || 0;
                if (stake >= 10 && walletRef.current >= stake) {
                  updateWalletBalance(walletRef.current - stake);
                  return {
                    ...s,
                    queuedForNext: false,
                    activeBet: { amount: stake },
                    cashedOutAt: null,
                    winAmount: 0,
                  };
                }
              }
              return {
                ...s,
                queuedForNext: false,
                activeBet: null,
                cashedOutAt: null,
                winAmount: 0,
              };
            })
          );
        }
      }
    }, 60);

    return () => clearInterval(interval);
  }, [isReady, cashoutSlot, roundId, updateWalletBalance]);

  const handleUpdateSlot = (idx, patch) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleSlotAction = (idx) => {
    if (!isReady) return;
    const slot = slots[idx];
    const stake = parseFloat(slot.amount);

    if (status === "BETTING") {
      if (slot.activeBet) {
        // Cancel bet & refund
        aviatorSoundFX.playClick();
        updateWalletBalance(walletRef.current + Number(slot.activeBet.amount));
        handleUpdateSlot(idx, { activeBet: null });
        return;
      }
      if (!Number.isFinite(stake) || stake < 10) {
        showToast("Minimum bet is ₹10", "error");
        return;
      }
      if (walletRef.current < stake) {
        showToast("Insufficient balance", "error");
        return;
      }
      aviatorSoundFX.playClick();
      updateWalletBalance(walletRef.current - stake);
      handleUpdateSlot(idx, { activeBet: { amount: stake }, cashedOutAt: null, winAmount: 0 });
    } else if (status === "FLYING") {
      if (slot.activeBet && !slot.cashedOutAt) {
        cashoutSlot(idx, multiplier);
      } else if (slot.queuedForNext) {
        aviatorSoundFX.playClick();
        handleUpdateSlot(idx, { queuedForNext: false });
      } else {
        if (!Number.isFinite(stake) || stake < 10) {
          showToast("Minimum bet is ₹10", "error");
          return;
        }
        aviatorSoundFX.playClick();
        handleUpdateSlot(idx, { queuedForNext: true });
      }
    } else if (status === "CRASHED" && slot.queuedForNext) {
      aviatorSoundFX.playClick();
      handleUpdateSlot(idx, { queuedForNext: false });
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
                  onLeave={() => {
                    aviatorSoundFX.playClick();
                    setIsReady(false);
                  }}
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
                      onClick={() => {
                        aviatorSoundFX.playClick();
                        setIsReady(true);
                      }}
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
