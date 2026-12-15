"use client";

import { Minus, Plus } from "lucide-react";

const QUICK_STAKES = [100, 500, 2000, 5000];

function SingleBetBox({
  label,
  slot,
  status,
  multiplier,
  isReady,
  onChangeAmount,
  onToggleAutoCashout,
  onChangeAutoMult,
  onAction,
}) {
  const numericAmount = Number(slot.amount) || 0;
  const livePayout = Math.round(numericAmount * multiplier);

  const adjustAmount = (delta) => {
    const next = Math.max(10, numericAmount + delta);
    onChangeAmount(String(next));
  };

  let buttonLabel = `BET ₹${numericAmount.toLocaleString("en-IN")}`;
  let buttonStyle =
    "bg-gradient-to-r from-[#00c766] to-emerald-500 text-slate-950 shadow-[0_6px_22px_-4px_rgba(0,199,102,0.5)] hover:brightness-105";
  let disabled = !isReady;

  if (slot.cashedOutAt) {
    buttonLabel = `CASHED OUT @ ${slot.cashedOutAt.toFixed(2)}x (+₹${slot.winAmount.toLocaleString("en-IN")})`;
    buttonStyle = "bg-emerald-950/90 border border-emerald-500/60 text-emerald-300";
    disabled = true;
  } else if (status === "BETTING") {
    if (slot.activeBet) {
      buttonLabel = "CANCEL BET";
      buttonStyle = "bg-rose-600 hover:bg-rose-500 text-white shadow-[0_6px_20px_-4px_rgba(225,29,72,0.5)]";
    }
  } else if (status === "FLYING") {
    if (slot.activeBet) {
      buttonLabel = `CASHOUT ₹${livePayout.toLocaleString("en-IN")}`;
      buttonStyle =
        "bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 text-slate-950 shadow-[0_6px_25px_-4px_rgba(245,158,11,0.65)] animate-pulse";
    } else if (slot.queuedForNext) {
      buttonLabel = "QUEUED (CANCEL)";
      buttonStyle = "bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-500/40";
    } else {
      buttonLabel = `BET NEXT ROUND`;
      buttonStyle = "bg-[#1a3347] hover:bg-[#24455f] text-white border border-white/15";
    }
  } else if (status === "CRASHED") {
    if (slot.activeBet) {
      buttonLabel = `OUT @ ${multiplier.toFixed(2)}x`;
      buttonStyle = "bg-rose-950/80 border border-rose-500/50 text-rose-300";
      disabled = true;
    } else if (slot.queuedForNext) {
      buttonLabel = "QUEUED FOR NEXT";
      buttonStyle = "bg-slate-800 text-amber-300 border border-amber-500/40";
    } else {
      buttonLabel = "WAIT NEXT ROUND";
      buttonStyle = "bg-slate-800/80 text-slate-400 border border-white/10";
      disabled = true;
    }
  }

  return (
    <div className="bg-[#0b1322] border border-white/10 rounded-2xl p-3 flex flex-col gap-2.5 shadow-lg">
      {/* Header + Auto Cashout */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-bold text-slate-300">
            <input
              type="checkbox"
              checked={slot.autoCashout}
              onChange={(e) => onToggleAutoCashout(e.target.checked)}
              className="accent-[#00c766] w-3.5 h-3.5 rounded cursor-pointer"
            />
            <span>Auto</span>
          </label>
          {slot.autoCashout && (
            <div className="flex items-center bg-[#060b12] border border-white/15 rounded-lg px-1.5 py-0.5">
              <input
                type="number"
                step="0.1"
                min="1.1"
                value={slot.autoMult}
                onChange={(e) => onChangeAutoMult(e.target.value)}
                className="w-12 bg-transparent text-[11px] font-mono font-bold text-amber-400 outline-none text-right"
              />
              <span className="text-[10px] text-slate-400 ml-0.5">x</span>
            </div>
          )}
        </div>
      </div>

      {/* Stepper Input */}
      <div className="flex items-center justify-between bg-[#060b12] border border-white/15 rounded-xl px-2 py-1.5">
        <button
          type="button"
          onClick={() => adjustAmount(-100)}
          disabled={slot.activeBet}
          className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-white transition cursor-pointer"
        >
          <Minus size={15} />
        </button>

        <div className="flex items-center justify-center flex-1 px-2">
          <span className="text-slate-400 font-bold text-sm mr-1">₹</span>
          <input
            type="number"
            min="10"
            disabled={slot.activeBet}
            value={slot.amount}
            onChange={(e) => onChangeAmount(e.target.value)}
            className="w-24 bg-transparent text-center font-mono font-black text-base sm:text-lg text-white outline-none disabled:opacity-70"
          />
        </div>

        <button
          type="button"
          onClick={() => adjustAmount(100)}
          disabled={slot.activeBet}
          className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-white transition cursor-pointer"
        >
          <Plus size={15} />
        </button>
      </div>

      {/* Quick Stake Chips */}
      <div className="grid grid-cols-4 gap-1.5">
        {QUICK_STAKES.map((val) => (
          <button
            key={val}
            type="button"
            disabled={slot.activeBet}
            onClick={() => onChangeAmount(String(val))}
            className={`py-1.5 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer disabled:opacity-40 ${
              numericAmount === val
                ? "bg-[#00c766]/15 border-[#00c766]/60 text-[#00c766]"
                : "bg-[#060b12] border-white/10 text-slate-300 hover:border-white/30"
            }`}
          >
            {val}
          </button>
        ))}
      </div>

      {/* Main Action Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={onAction}
        className={`w-full py-3 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${buttonStyle}`}
      >
        {buttonLabel}
      </button>
    </div>
  );
}

export default function AviatorBetPanel({
  slots,
  status,
  multiplier,
  isReady,
  onUpdateSlot,
  onSlotAction,
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#080f1a]">
      {slots.map((slot, idx) => (
        <SingleBetBox
          key={slot.id}
          label={`Bet ${idx + 1}`}
          slot={slot}
          status={status}
          multiplier={multiplier}
          isReady={isReady}
          onChangeAmount={(amount) => onUpdateSlot(idx, { amount })}
          onToggleAutoCashout={(autoCashout) => onUpdateSlot(idx, { autoCashout })}
          onChangeAutoMult={(autoMult) => onUpdateSlot(idx, { autoMult })}
          onAction={() => onSlotAction(idx)}
        />
      ))}
    </div>
  );
}
