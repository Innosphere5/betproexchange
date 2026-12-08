"use client";

import { useState, useEffect } from "react";
import { Tv, ChevronDown, X } from "lucide-react";
import BetSlip from "./BetSlip";
import { getApiUrl } from "../lib/apiConfig";
import { getSession, logout } from "../lib/auth";

export default function RightPanel({ selection, clearSelection, type, matchId }) {
  const [matchedBets, setMatchedBets] = useState([]);
  const [openBets, setOpenBets] = useState([]);
  const [cancellingBetId, setCancellingBetId] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const [selfUsername, setSelfUsername] = useState("");

  useEffect(() => {
    const s = getSession();
    if (s?.username) setSelfUsername(String(s.username).trim().toLowerCase());
  }, []);

  const handleCancelOpenBet = async (betId) => {
    if (!betId || cancellingBetId) return;
    setCancellingBetId(betId);
    setCancelError(null);
    try {
      const session = getSession();
      const token = session?.token || '';
      if (!token) {
        logout();
        return;
      }
      const res = await fetch(`${getApiUrl()}/api/user/bets/${betId}/cancel`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.status === 401) {
        logout();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setOpenBets(prev => prev.filter(b => (b.id || b._id) !== betId));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('wallet-updated'));
          window.dispatchEvent(new Event('bet-placed'));
        }
      } else {
        setCancelError(data.error || "Unable to cancel open bet");
      }
    } catch (e) {
      setCancelError("Failed to cancel open bet");
    } finally {
      setCancellingBetId(null);
    }
  };

  useEffect(() => {
    if (!matchId) return;

    let inFlight = false;
    const isSameMatchId = (a, b) => {
      if (!a || !b) return false;
      const sa = String(a).trim().toLowerCase().replace(/^id/, '');
      const sb = String(b).trim().toLowerCase().replace(/^id/, '');
      return sa === sb;
    };
    const upsertFormattedBet = (list, item, replaceId = null) => {
      if (!item?.id) return list;
      const cleaned = replaceId ? list.filter(b => String(b.id || b._id) !== String(replaceId)) : list;
      const exists = cleaned.some(b => String(b.id || b._id) === String(item.id));
      if (exists) return cleaned.map(b => (String(b.id || b._id) === String(item.id) ? item : b));
      return [item, ...cleaned];
    };

    const fetchBets = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const raw = localStorage.getItem("user_session");
        const session = raw ? JSON.parse(raw) : {};
        const token = session.token || '';
        if (!token) {
          setMatchedBets([]);
          setOpenBets([]);
          return;
        }
        const res = await fetch(`${getApiUrl()}/api/matches/${matchId}/bets`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const isAdminViewer = ['superadmin', 'admin', 'master', 'supermaster'].includes(session.role);
          const selfName = String(session.username || '').trim().toLowerCase();
          const filterForViewer = (list) => {
            if (!Array.isArray(list)) return [];
            if (isAdminViewer) return list;
            if (!selfName) return [];
            return list.filter(b => String(b?.better || '').trim().toLowerCase() === selfName);
          };
          const serverMatched = filterForViewer(data.matchedBets);
          const serverOpen = filterForViewer(data.openBets);
          setMatchedBets(prev => [...prev.filter(b => b.isOptimistic), ...serverMatched]);
          setOpenBets(prev => [...prev.filter(b => b.isOptimistic), ...serverOpen]);
        }
      } catch (err) {}
      finally {
        inFlight = false;
      }
    };

    fetchBets();
    const interval = setInterval(fetchBets, 4000);
    const handleBetPlaced = (e) => {
      const detail = e?.detail;
      if (detail?.rollbackOptimisticId) {
        const rid = String(detail.rollbackOptimisticId);
        setOpenBets(prev => prev.filter(b => String(b.id || b._id) !== rid));
        setMatchedBets(prev => prev.filter(b => String(b.id || b._id) !== rid));
        return;
      }
      if (detail?.formattedBet && isSameMatchId(detail.matchId, matchId)) {
        const item = detail.formattedBet;
        const replaceId = detail.replaceOptimisticId || null;
        const isOpen = detail.isOpenBet || ['open', 'unmatched', 'pending'].includes(String(item.status || '').toLowerCase());
        if (isOpen) {
          if (replaceId) setMatchedBets(prev => prev.filter(b => String(b.id || b._id) !== String(replaceId)));
          setOpenBets(prev => upsertFormattedBet(prev, item, replaceId));
        } else {
          if (replaceId) setOpenBets(prev => prev.filter(b => String(b.id || b._id) !== String(replaceId)));
          setMatchedBets(prev => upsertFormattedBet(prev, item, replaceId));
        }
        return;
      }
      fetchBets();
    };
    window.addEventListener('bet-placed', handleBetPlaced);

    return () => {
      clearInterval(interval);
      window.removeEventListener('bet-placed', handleBetPlaced);
    };
  }, [matchId]);

  return (
    <div className="flex flex-col gap-3 p-2 font-sans overflow-y-auto no-scrollbar pb-10">
      {/* TV / Match Video Section */}
      {!selection && (
        <div className="bg-[#243f55] rounded-sm overflow-hidden flex flex-col shadow-sm">
          <div className="bg-[#00c766] h-10 flex items-center justify-center text-white font-black uppercase text-[13px] tracking-wider">
            Tv
          </div>
          <div className="aspect-video bg-black flex items-center justify-center text-white font-serif text-2xl italic">
            Match not live
          </div>
        </div>
      )}

      {/* Bet Slip Integration - Desktop Only in Side Panel */}
      {selection && (
        <div className="hidden lg:block">
          <BetSlip
            selection={selection}
            onClose={clearSelection}
            type={type}
          />
        </div>
      )}

      {/* Open Bets Section */}
      <CollapsibleSection title={`Open Bets (${openBets.length})`}>
        {cancelError && (
          <div className="bg-red-50 border-b border-red-200 px-3 py-1.5 text-[11px] font-bold text-red-700 flex items-center justify-between">
            <span>{cancelError}</span>
            <button onClick={() => setCancelError(null)} className="text-red-500 font-black cursor-pointer">×</button>
          </div>
        )}
        <div className="bg-gray-100 flex items-center px-3 py-2 text-[10px] font-black text-gray-500 border-b border-gray-200 uppercase tracking-tight">
          <div className="flex-[2] truncate">Runner</div>
          <div className="w-12 text-center">Price</div>
          <div className="w-14 text-right">Size</div>
          <div className="w-14 text-center">Better</div>
          <div className="w-14 text-right">Master</div>
          <div className="w-8 text-right">Act</div>
        </div>
        {openBets.length === 0 ? (
          <div className="py-4 bg-white text-center text-[11px] text-gray-400 italic">
            No open bets
          </div>
        ) : (
          <div className="max-h-[220px] overflow-y-auto no-scrollbar divide-y divide-gray-100">
            {openBets.map((b, idx) => {
              const betId = b.id || b._id;
              const isOwner = !selfUsername || String(b.better || '').trim().toLowerCase() === selfUsername;
              return (
                <div
                  key={betId || idx}
                  className={`flex items-center px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    b.type === 'lay' ? 'bg-[#f8c9d4]/40 hover:bg-[#f8c9d4]/60' : 'bg-[#bbd9f9]/40 hover:bg-[#bbd9f9]/60'
                  }`}
                >
                  <div className="flex-[2] font-black text-[#1c3246] truncate">{b.runner}</div>
                  <div className="w-12 text-center text-gray-800 font-bold">{b.price}</div>
                  <div className="w-14 text-right text-gray-800 font-bold">{Number(b.size).toLocaleString()}</div>
                  <div className="w-14 text-center text-gray-600 truncate">{b.better}</div>
                  <div className="w-14 text-right text-gray-600 truncate">{b.master}</div>
                  <div className="w-8 flex justify-end">
                    {isOwner && betId && (
                      <button
                        type="button"
                        onClick={() => handleCancelOpenBet(betId)}
                        disabled={cancellingBetId === betId}
                        className="text-red-600 hover:text-white hover:bg-red-600 border border-red-500 rounded p-0.5 font-bold transition-colors cursor-pointer disabled:opacity-50"
                        title="Cancel open bet"
                      >
                        {cancellingBetId === betId ? <span className="text-[9px] px-0.5">...</span> : <X size={12} />}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Matched Bets Section */}
      <CollapsibleSection title={`Matched Bets (${matchedBets.length})`}>
        <div className="bg-gray-100 flex items-center px-3 py-2 text-[10px] font-black text-gray-500 border-b border-gray-200 uppercase tracking-tight">
          <div className="flex-[2] truncate">Runner</div>
          <div className="w-12 text-center">Price</div>
          <div className="w-14 text-right">Size</div>
          <div className="w-14 text-center">Better</div>
          <div className="w-14 text-right">Master</div>
        </div>
        {matchedBets.length === 0 ? (
          <div className="py-4 bg-white text-center text-[11px] text-gray-400 italic">
            No matched bets
          </div>
        ) : (
          <div className="max-h-[260px] overflow-y-auto no-scrollbar divide-y divide-gray-100">
            {matchedBets.map((b, idx) => (
              <div 
                key={idx} 
                className={`flex items-center px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                  b.type === 'lay' ? 'bg-[#f8c9d4]/40 hover:bg-[#f8c9d4]/60' : 'bg-[#bbd9f9]/40 hover:bg-[#bbd9f9]/60'
                }`}
              >
                <div className="flex-[2] font-black text-[#1c3246] truncate">{b.runner}</div>
                <div className="w-12 text-center text-gray-800 font-bold">{b.price}</div>
                <div className="w-14 text-right text-gray-800 font-bold">{Number(b.size).toLocaleString()}</div>
                <div className="w-14 text-center text-gray-600 truncate">{b.better}</div>
                <div className="w-14 text-right text-gray-600 truncate">{b.master}</div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

    </div>
  );
}

function CollapsibleSection({ title, children }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="bg-white rounded-sm shadow-sm border border-gray-300 overflow-hidden">
      <div 
        onClick={() => setOpen(!open)}
        className="bg-[#243f55] text-white px-3 py-2 flex items-center justify-between cursor-pointer select-none"
      >
        <span className="text-[13px] font-bold uppercase tracking-wide">{title}</span>
        <ChevronDown size={14} className={`opacity-80 transition-transform ${open ? '' : '-rotate-90'}`} />
      </div>
      {open && children}
    </div>
  );
}
