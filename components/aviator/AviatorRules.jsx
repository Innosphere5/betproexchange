"use client";

export default function AviatorRules() {
  const rules = [
    {
      title: "1. Place Your Bets",
      desc: "Flight start hone se pehle Bet 1 ya Bet 2 (dono ek saath bhi) par apna stake select karke BET dabayein. Minimum bet ₹10 hai.",
    },
    {
      title: "2. Dynamic City Flight & Multiplier",
      desc: "Jaise hi plane city ke upar se take off karta hai, multiplier 1.00x se badhna shuru hota hai aur city zones (Neon Metropolis → Emerald Harbor → Golden Downtown → Stratosphere) dynamically change hote hain.",
    },
    {
      title: "3. Cashout Before Fly-Away",
      desc: "Plane ke fly-away (OUT) hone se pehle CASHOUT button dabayein. Aapka payout = Stake × Cashout Multiplier hoga. Auto Cashout bhi set kar sakte hain.",
    },
    {
      title: "4. Fly-Away (Out)",
      desc: "Agar plane cashout karne se pehle fly-away ho jata hai, to us round ka active stake out mana jayega. Agle round ke liye aap flight ke dauran bhi 'BET NEXT ROUND' queue kar sakte hain.",
    },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-3 bg-[#0a131f] flex-1">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <h3 className="text-base sm:text-lg font-black uppercase tracking-wider text-white">
          Aviator Game Rules
        </h3>
        <span className="px-2.5 py-0.5 rounded-full bg-[#00c766]/15 border border-[#00c766]/40 text-[#00c766] text-[10px] font-black uppercase">
          How To Play
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {rules.map((r) => (
          <div
            key={r.title}
            className="bg-[#0b1322] border border-white/10 rounded-2xl p-4 space-y-1.5"
          >
            <h4 className="text-sm font-black text-amber-400">{r.title}</h4>
            <p className="text-xs text-slate-300 leading-relaxed">{r.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
