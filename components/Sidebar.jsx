"use client";

import { X, ChevronDown, ChevronRight, LogOut } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import Link from "next/link";
import { useDashboard } from "./DashboardLayout"; // Assuming Sidebar is updated to use context
import { isWithinTodayTomorrowOrLive } from "../lib/matchFormat";

// Base Icons
const CricketIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" />
    <line x1="8" y1="16" x2="16" y2="8" strokeWidth="2.5" />
    <line x1="6" y1="18" x2="8" y2="16" strokeWidth="2.5" />
  </svg>
);

const HorseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 20h18" /><path d="M15 13c1.5 0 2-1 2-2.5S16 8 16 8" /><path d="M7 13c-1.5 0-2-1-2-2.5S6 8 6 8" /><path d="M12 5v8" /><path d="M6 13h12" /><path d="M9 13v7" /><path d="M15 13v7" />
  </svg>
);

const CasinoIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
    <circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" />
    <circle cx="8.5" cy="15.5" r="1.5" fill="currentColor" />
    <circle cx="15.5" cy="15.5" r="1.5" fill="currentColor" />
  </svg>
);

const PlaneIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17.8 19.2L16 11l3.5-3.5c.8-.8.8-2 0-2.8s-2-.8-2.8 0L13 8.2 4.8 6.4c-.9-.2-1.9.2-2.4 1s-.3 1.9.4 2.4l7.6 4.5-2.2 2.2-3.6-.8c-.6-.1-1.2.1-1.6.6L2 17.5l3.8 1.8 1.8 3.8 1.2-1.2c.4-.4.6-1 .5-1.6l-.8-3.6 2.2-2.2 4.5 7.6c.5.8 1.6 1 2.4.5s1.2-1.5 1-2.4z" />
  </svg>
);

const RocketIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 16.5c-1.5 1.25-2.5 3.5-2.5 3.5s2.25-1 3.5-2.5" />
    <path d="M12 5c.5-1.5 2.5-3 2.5-3s-1.5 2-3 2.5" />
    <path d="M19 12c-1.5.5-3 2.5-3 2.5s2-1.5 2.5-3" />
    <path d="M9 15l-3-3" />
    <path d="M12.5 8.5C14.5 6.5 18 6 18 6s-.5 3.5-2.5 5.5c-2 2-3.5 2.5-4 2.5s-2-2.5-2.5-3 1.5-2 3.5-2.5z" />
  </svg>
);

const CardsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="14" height="14" rx="2" ry="2" />
    <path d="M6 2h14a2 2 0 0 1 2 2v14" />
  </svg>
);

const navItems = [
  { label: "Casino", icon: <CasinoIcon />, link: "/dashboard/casino" },
  { label: "Teen Patti", icon: <CardsIcon />, link: "/dashboard/teenpatti" },
  { label: "Aviator", icon: <PlaneIcon />, link: "/dashboard/aviator" },
  {
    label: "Cricket",
    icon: <CricketIcon />,
    isActive: true,
    submenu: [
      "All Cricket",
      "Indian Premier League",
      "Bangladesh v New Zealand",
      "Chennai Super Kings v Kolkata Knight Riders",
      "Hyderabad Kingsmen v Rawalpindi United",
      "Karachi Kings v Islamabad United",
      "Mumbai Indians v Punjab Kings",
      "Peshawar Zalmi v Multan Sultans",
      "Royal Challengers Bengaluru v Lucknow Super Giants",
      "Sunrisers Hyderabad v Rajasthan Royals"
    ]
  }
];

export default function Sidebar({ isOpen, setIsOpen, onSelectMatch }) {
  const [expandedItem, setExpandedItem] = useState("Cricket");
  const { cricketMatches } = useDashboard();

  const dynamicNavItems = navItems.map(item => {
    if (item.label === "Cricket") {
      const now = new Date();
      const activeMatches = (cricketMatches || []).filter(m => {
        return m.status !== 'completed' && !m.winner && !m.isCompleted && isWithinTodayTomorrowOrLive(m, now);
      });

      // Prioritize LIVE matches at the top of the sidebar
      const sortedActiveMatches = [...activeMatches].sort((a, b) => {
        const isLiveA = a.status === 'live' ? 1 : 0;
        const isLiveB = b.status === 'live' ? 1 : 0;
        if (isLiveA !== isLiveB) return isLiveB - isLiveA;
        return 0;
      });

      const seenTeams = new Map();
      const matchEntries = sortedActiveMatches.map(m => {
        const teamsKey = `${m.teamA} v ${m.teamB}`;
        const count = (seenTeams.get(teamsKey) || 0) + 1;
        seenTeams.set(teamsKey, count);

        let label = teamsKey;
        if (m.status === 'live') {
          label = `🔴 LIVE: ${teamsKey}`;
        } else if (m.startTime) {
          const d = new Date(m.startTime);
          const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          label = `${teamsKey} (${dateStr})`;
        }

        return {
          id: m.matchId,
          label
        };
      });

      return {
        ...item,
        submenu: [{ id: "all", label: "All Cricket" }, ...matchEntries]
      };
    }
    return item;
  });

  return (
    <aside
      className={`fixed lg:static top-0 left-0 h-full w-[250px] bg-[#243f55] text-white flex flex-col transition-transform duration-300 ease-in-out z-50 shadow-2xl lg:shadow-none
      ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
    >
      {/* Sidebar Header */}
      <div className="flex items-center justify-between h-14 px-4 border-b border-[#3b546b] shrink-0 bg-[#243f55]">
        <div className="relative w-[100px] lg:w-[120px] h-[30px] lg:h-[40px] flex items-center">
          <span className="text-[#00c766] font-black text-xl lg:text-2xl tracking-tighter">BetProExchange</span>
        </div>
        <button
          className="lg:hidden text-white p-1 hover:text-gray-300 transition-colors focus:outline-none"
          onClick={() => setIsOpen(false)}
        >
          <X size={24} />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-0 no-scrollbar">
        <ul className="divide-y divide-[#3b546b]">
          {dynamicNavItems.map((item, idx) => {
            const isSelected = expandedItem === item.label;
            const content = (
              <>
                <div className="text-white opacity-100">{item.icon}</div>
                <span className="text-[13px] font-bold tracking-normal flex-1">{item.label}</span>
                {item.isUnderDev && (
                  <span className="bg-amber-500 text-black text-[9px] font-black px-1.5 py-0.5 rounded tracking-wider uppercase">DEV</span>
                )}
                {item.submenu && (
                  isSelected ? <ChevronDown size={14} className="opacity-60" /> : <ChevronRight size={14} className="opacity-60" />
                )}
              </>
            );

            const itemClass = `flex items-center gap-3 px-4 py-3.5 transition-colors w-full text-left ${isSelected ? "bg-[#bf1212]" : "hover:bg-[#3b546b]"
              }`;

            return (
              <li key={idx} className="flex flex-col">
                {item.link ? (
                  <Link
                    href={item.link}
                    onClick={() => {
                      setIsOpen(false);
                      setExpandedItem(item.label);
                    }}
                    className={itemClass}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    onClick={() => setExpandedItem(isSelected ? null : item.label)}
                    className={itemClass}
                  >
                    {content}
                  </button>
                )}

                {/* Submenu */}
                {item.submenu && isSelected && (
                  <div className="bg-[#454e56] py-1">
                    {item.submenu.map((sub, sIdx) => {
                      // Sub can be an object if updated, or string if fallback content
                      const isObj = typeof sub === 'object';
                      const label = isObj ? sub.label : sub;
                      const onClickParam = isObj && sub.id !== 'all' ? sub.id : label;

                      return (
                        <button
                          key={sIdx}
                          onClick={() => onSelectMatch && onSelectMatch(onClickParam)}
                          className="w-full text-left px-4 py-2 text-[12px] font-medium text-gray-200 hover:text-white hover:bg-white/10 transition-colors border-b border-white/5 last:border-0"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Mobile Logout Button - Sticky Pinned at Bottom */}
      <div className="lg:hidden p-3 border-t border-[#3b546b] bg-[#1d3345] shrink-0 sticky bottom-0 z-10 shadow-lg">
        <button
          onClick={() => {
            localStorage.removeItem("user_session");
            document.cookie = 'user_session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax';
            window.location.replace("/login");
          }}
          className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold rounded-lg transition-all shadow-md cursor-pointer"
        >
          <LogOut size={16} />
          <span className="text-xs uppercase tracking-wider">Logout</span>
        </button>
      </div>
    </aside>
  );
}
