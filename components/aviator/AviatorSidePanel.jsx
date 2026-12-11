"use client";

import { Trophy, History, Users } from "lucide-react";

export default function AviatorSidePanel({ history, myBets, liveBets }) {
  return (
    <div className="flex flex-col h-full bg-[#070b13] text-white divide-y divide-white/10">
      {/* My Round Bets */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-300">
            <Trophy size={14} className="text-amber-400" />
            <span>My Bets</span>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            {myBets.length} entries
          </span>
        </div>

        <div className="space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
          {myBets.length > 0 ? (
            myBets.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-[#0b1322] border border-white/10 text-xs"
              >
                <div className="flex flex-col">
                  <span className="font-mono font-bold text-white">
                    ₹{Number(b.amount).toLocaleString("en-IN")}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {b.roundId}
                  </span>
                </div>
                {b.status === "WON" ? (
                  <div className="text-right">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-[#00c766] font-mono font-black text-[11px]">
                      {Number(b.cashoutMult).toFixed(2)}x
                    </span>
                    <div className="text-[11px] font-mono font-bold text-[#00c766] mt-0.5">
                      +₹{Number(b.payout).toLocaleString("en-IN")}
                    </div>
                  </div>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-400 font-bold text-[10px]">
                    OUT @ {Number(b.crashMult).toFixed(2)}x
                  </span>
                )}
              </div>
            ))
          ) : (
            <p className="text-[11px] text-slate-500 text-center py-4 bg-[#0b1322]/50 rounded-xl border border-white/5">
              Place a bet to track your flights
            </p>
          )}
        </div>
      </div>

      {/* Live Players Feed */}
      <div className="p-3.5 flex-1 flex flex-col min-h-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-300">
            <Users size={14} className="text-[#00c766]" />
            <span>Live Table Feed</span>
          </div>
          <span className="text-[10px] font-bold text-[#00c766]">LIVE</span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 no-scrollbar">
          {liveBets.map((p) => (
            <div
              key={p.id}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] border ${
                p.cashedOut
                  ? "bg-emerald-950/35 border-emerald-500/30"
                  : "bg-[#0b1322] border-white/5"
              }`}
            >
              <span className="font-semibold text-slate-300 truncate max-w-[90px]">
                {p.user}
              </span>
              <span className="font-mono text-slate-200">
                ₹{p.amount.toLocaleString("en-IN")}
              </span>
              {p.cashedOut ? (
                <span className="font-mono font-black text-[#00c766]">
                  {p.cashoutMult.toFixed(2)}x
                </span>
              ) : (
                <span className="text-slate-500 font-mono">—</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Recent Crash History */}
      <div className="p-3.5 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-300">
          <History size={14} className="text-sky-400" />
          <span>Recent Flights</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {history.slice(0, 12).map((mult, idx) => (
            <span
              key={idx}
              className={`px-2 py-1 rounded-md text-[11px] font-mono font-black border ${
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
    </div>
  );
}
