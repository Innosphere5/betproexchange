"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X, AlertCircle } from "lucide-react";
import { useDashboard } from "./DashboardLayout";
import { getApiUrl } from "../lib/apiConfig";
import { SIDE, FANCY, oddsBet, fancyBet, slipProfitText, formatUnits } from "../lib/betCalc";
import {
  normalizeBetSettings,
  getInitialStakeValue,
  getQuickStakeValues,
  getPlusStakeValues,
  readStoredBetSettings,
  saveStoredBetSettings,
} from "../lib/betSettings";

export default function BetSlip({ selection, onClose, type = "back" }) {
  const router = useRouter();
  const { fetchWallet, updateWalletBalance, walletBalance, currentMatchMatchedCount } = useDashboard();
  const [errorMessage, setErrorMessage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [betSettings, setBetSettings] = useState(() => readStoredBetSettings());
  const [odds, setOdds] = useState(selection?.price || 0);
  const [stake, setStake] = useState(() => getInitialStakeValue(readStoredBetSettings()));
  const [profitText, setProfitText] = useState("- / -");
  const hasUserEditedStakeRef = useRef(false);
  const lastSelectionKeyRef = useRef("");
  const oddsRef = useRef(selection?.price || 0);
  const stakeRef = useRef(stake);

  useEffect(() => {
    oddsRef.current = odds;
  }, [odds]);

  useEffect(() => {
    stakeRef.current = stake;
  }, [stake]);

  const updateCalculations = (stkVal, oddsVal) => {
    const s = Math.round(parseFloat(stkVal) || 0);
    const o = parseFloat(oddsVal !== undefined ? oddsVal : odds) || 0;
    const isLineMarket = selection?.marketType === 'betfair_fancy';
    if (s <= 0 || (isLineMarket ? o <= 0 : o <= 1)) {
      setProfitText("- / -");
      return;
    }

    try {
      if (isLineMarket) {
        const side = type === 'lay' ? FANCY.NO : FANCY.YES;
        const line = Math.max(0, Math.round(o));
        const bet = fancyBet({ side, line, rate: 100, stake: s });
        setProfitText(slipProfitText(bet));
      } else if (selection?.marketType === 'fancy') {
        const side = type === 'lay' ? FANCY.NO : FANCY.YES;
        const line = Number.isInteger(Number(selection?.line)) ? parseInt(selection.line) : 50;
        const rate = Math.round(o * 100) > 100 ? Math.round(o * 100) : 100;
        const bet = fancyBet({ side, line, rate: Math.min(rate, 200), stake: s });
        setProfitText(slipProfitText(bet));
      } else {
        const side = type === 'lay' ? SIDE.LAY : SIDE.BACK;
        const bet = oddsBet({
          side,
          selection: selection?.runner || 'Selection',
          stake: s,
          odds: o
        });
        setProfitText(slipProfitText(bet));
      }
    } catch (e) {
      setProfitText("- / -");
    }
  };

  // Keep stake settings synced with Profile Settings (localStorage event + fresh /api/auth/me)
  useEffect(() => {
    const applySettings = (rawSettings) => {
      const normalized = normalizeBetSettings(rawSettings);
      setBetSettings(normalized);
      if (!hasUserEditedStakeRef.current) {
        const initStake = getInitialStakeValue(normalized);
        setStake(initStake);
        stakeRef.current = initStake;
        updateCalculations(initStake, oddsRef.current);
      }
    };

    const handleSettingsUpdated = (e) => {
      if (e?.detail?.settings) {
        applySettings(e.detail.settings);
      } else {
        applySettings(readStoredBetSettings());
      }
    };

    const handleStorage = (e) => {
      if (e.key === "user_session") {
        applySettings(readStoredBetSettings());
      }
    };

    window.addEventListener("user-settings-updated", handleSettingsUpdated);
    window.addEventListener("storage", handleStorage);

    let cancelled = false;
    (async () => {
      try {
        const session = JSON.parse(localStorage.getItem("user_session") || "{}");
        if (!session?.token) return;
        const res = await fetch(`${getApiUrl()}/api/auth/me`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && data?.settings) {
          const normalized = saveStoredBetSettings(data.settings);
          setBetSettings(normalized);
          if (!hasUserEditedStakeRef.current) {
            const initStake = getInitialStakeValue(normalized);
            setStake(initStake);
            stakeRef.current = initStake;
            updateCalculations(initStake, oddsRef.current);
          }
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
      window.removeEventListener("user-settings-updated", handleSettingsUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    if (selection?.price !== undefined) {
      const selectionKey = `${selection?.matchId || ""}:${selection?.marketType || ""}:${selection?.runner || ""}:${type}`;
      const isNewSelection = lastSelectionKeyRef.current !== selectionKey;
      lastSelectionKeyRef.current = selectionKey;

      setOdds(selection.price);
      oddsRef.current = selection.price;
      setErrorMessage(null);

      let nextStake = stakeRef.current;
      if (isNewSelection) {
        hasUserEditedStakeRef.current = false;
        nextStake = getInitialStakeValue(betSettings);
        setStake(nextStake);
        stakeRef.current = nextStake;
      }
      updateCalculations(nextStake, selection.price);
    }
  }, [selection?.price, selection?.runner, selection?.marketType, selection?.matchId, type]);

  const handleStakeChange = (val) => {
    hasUserEditedStakeRef.current = true;
    setStake(val);
    stakeRef.current = val;
    if (errorMessage) setErrorMessage(null);
    updateCalculations(val, odds);
  };

  const handleDecrementOdds = () => {
    const cur = parseFloat(odds) || 0;
    const isLineMarket = selection?.marketType === 'betfair_fancy';
    const isHalfPaisaBm = selection?.marketType === 'bookmaker' && cur > 1 && cur <= 1.20;
    const step = isHalfPaisaBm ? 0.005 : 0.01;
    const next = isLineMarket
      ? Math.max(1, Math.round(cur - 1))
      : Math.max(1.01, parseFloat((cur - step).toFixed(isHalfPaisaBm ? 3 : 2)));
    setOdds(next);
    updateCalculations(stake, next);
    if (errorMessage) setErrorMessage(null);
  };

  const handleIncrementOdds = () => {
    const cur = parseFloat(odds) || 0;
    const isLineMarket = selection?.marketType === 'betfair_fancy';
    const isHalfPaisaBm = selection?.marketType === 'bookmaker' && cur >= 1 && cur < 1.20;
    const step = isHalfPaisaBm ? 0.005 : 0.01;
    const next = isLineMarket
      ? Math.round(cur + 1)
      : Math.min(99.99, parseFloat((cur + step).toFixed(isHalfPaisaBm ? 3 : 2)));
    setOdds(next);
    updateCalculations(stake, next);
    if (errorMessage) setErrorMessage(null);
  };

  const addStake = (val) => {
    hasUserEditedStakeRef.current = true;
    const current = parseFloat(stake) || 0;
    const next = (current + val).toString();
    setStake(next);
    stakeRef.current = next;
    if (errorMessage) setErrorMessage(null);
    updateCalculations(next, odds);
  };

  const parsedOdds = parseFloat(odds);
  const liveMarketPrice = parseFloat(selection?.price);
  const isLineMarketSlip = selection?.marketType === 'betfair_fancy';
  const isOddsAltered = selection?.price !== undefined && Number.isFinite(parsedOdds) && Number.isFinite(liveMarketPrice) && Math.abs(parsedOdds - liveMarketPrice) > 0.001;
  const willQueueAsOpen = isOddsAltered && (
    isLineMarketSlip
      ? parsedOdds !== liveMarketPrice
      : parsedOdds > liveMarketPrice + 0.001
  );

  if (!selection) return null;

  const handleSubmit = async () => {
    setErrorMessage(null);

    const isLineMarket = selection?.marketType === 'betfair_fancy';
    const submittedOdds = parseFloat(odds);
    const displayedMarketOdds = selection?.price !== undefined ? parseFloat(selection.price) : submittedOdds;
    if (!isLineMarket && (submittedOdds >= 100 || displayedMarketOdds >= 100)) {
      setErrorMessage("Bet cannot be placed when odds are 100 or above.");
      return;
    }

    const stakeNum = parseFloat(stake);
    if (!stake || isNaN(stakeNum) || stakeNum <= 0) {
      setErrorMessage("Please enter a valid stake amount to place your bet.");
      return;
    }

    // Instant 0ms balance check when no matched hedge bets exist on this match
    if (currentMatchMatchedCount === 0 && walletBalance !== undefined && walletBalance !== null) {
      const submittedLiab = isLineMarket
        ? Math.round(stakeNum)
        : (type === 'lay' ? Math.round(stakeNum * Math.max(0, submittedOdds - 1)) : Math.round(stakeNum));
      const liveLiab = (!isLineMarket && type === 'lay' && Number.isFinite(displayedMarketOdds) && displayedMarketOdds > 1)
        ? Math.round(stakeNum * (displayedMarketOdds - 1))
        : submittedLiab;
      const minRequired = (!isLineMarket && type === 'lay' && !isOddsAltered)
        ? Math.min(submittedLiab, liveLiab)
        : submittedLiab;
      if (minRequired > Number(walletBalance)) {
        setErrorMessage(
          `Insufficient balance for bet liability (Required: ${minRequired.toLocaleString()}, Available: ${Math.floor(Number(walletBalance)).toLocaleString()})`
        );
        return;
      }
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const session = JSON.parse(localStorage.getItem('user_session') || '{}');
    const prevBalance = walletBalance;
    const optimisticId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const roundedStake = Math.round(stakeNum);
    const optimisticBet = {
      id: optimisticId,
      _id: optimisticId,
      isOptimistic: true,
      runner: selection.runner,
      price: submittedOdds,
      size: roundedStake,
      stake: roundedStake,
      better: session.username || 'You',
      master: 'Direct',
      type,
      marketType: selection.marketType || 'match_odds',
      isLive: Boolean(selection.isLive),
      status: willQueueAsOpen ? 'OPEN' : 'MATCHED',
      createdAt: new Date().toISOString(),
    };

    // 0ms Optimistic UI update: immediately reflect bet & amount in Open/Matched Bets and header balance
    if (currentMatchMatchedCount === 0 && prevBalance !== undefined && prevBalance !== null && typeof updateWalletBalance === 'function') {
      const estLiab = isLineMarket
        ? roundedStake
        : (type === 'lay' ? Math.round(roundedStake * Math.max(0, submittedOdds - 1)) : roundedStake);
      updateWalletBalance(Math.max(0, Number(prevBalance) - estLiab));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bet-placed', {
        detail: {
          matchId: selection.matchId,
          formattedBet: optimisticBet,
          isOpenBet: willQueueAsOpen,
          isOptimistic: true,
          optimisticId,
        }
      }));
    }

    try {
      const res = await fetch(`${getApiUrl()}/api/user/bet`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.token}`
        },
        body: JSON.stringify({
          matchId: selection.matchId,
          matchName: selection.matchName || "Unknown Match",
          runner: selection.runner,
          stake: parseFloat(stake),
          odds: parseFloat(odds),
          displayedOdds: selection?.price !== undefined ? parseFloat(selection.price) : parseFloat(odds),
          orderMode: isOddsAltered ? 'OPEN' : 'MARKET',
          isOpenBetOrder: isOddsAltered,
          isLive: selection.isLive || false,
          type: type, // Pass back or lay
          marketType: selection.marketType || 'match_odds'
        })
      });

      clearTimeout(timeoutId);

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (prevBalance !== undefined && prevBalance !== null && typeof updateWalletBalance === 'function') {
          updateWalletBalance(prevBalance);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bet-placed', {
            detail: { matchId: selection.matchId, rollbackOptimisticId: optimisticId }
          }));
        }
        setErrorMessage(data.error || "Bet not placed to this market");
        return;
      }

      // Reconcile optimistic bet -> authoritative server bet, balance & exposure
      if (data.balance !== undefined && typeof updateWalletBalance === 'function') {
        updateWalletBalance(data.balance);
      } else if (typeof fetchWallet === 'function') {
        fetchWallet();
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bet-placed', {
          detail: {
            matchId: selection.matchId,
            bet: data.bet,
            formattedBet: data.formattedBet,
            isOpenBet: data.isOpenBet,
            balance: data.balance,
            exposure: data.exposure,
            userExposure: data.userExposure,
            tossExposure: data.tossExposure,
            exposureByMarket: data.exposureByMarket,
            replaceOptimisticId: optimisticId,
          }
        }));
      }
      setStake("");
      setProfitText("- / -");
      if (typeof onClose === 'function') {
        onClose(); // Cleanly close betslip immediately
      }
    } catch (err) {
      if (prevBalance !== undefined && prevBalance !== null && typeof updateWalletBalance === 'function') {
        updateWalletBalance(prevBalance);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bet-placed', {
          detail: { matchId: selection.matchId, rollbackOptimisticId: optimisticId }
        }));
      }
      if (err.name === 'AbortError') {
        setErrorMessage("Request timed out. Please check if server is running.");
      } else {
        setErrorMessage(err.message || "Connection error reaching server.");
      }
    } finally {
      clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-sm shadow-md border border-gray-300 overflow-hidden font-sans">
      {/* Header */}
      <div className="bg-[#243f55] text-white px-3 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-bold uppercase tracking-wide">Bet Slip</span>
          {selection?.marketType === 'toss' && (
            <span className="bg-[#00c766] text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
              Toss Market
            </span>
          )}
          {selection?.marketType === 'bookmaker' && (
            <span className="bg-purple-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
              Bookmaker
            </span>
          )}
          {selection?.marketType === 'betfair_fancy' && (
            <span className="bg-sky-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
              BetFair Fancy
            </span>
          )}
          {willQueueAsOpen && (
            <span
              className="bg-amber-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider"
              title={`Matches automatically when ${type === 'lay' ? 'Lay' : 'Back'} rate reaches >= ${odds}`}
            >
              Open Bet (≥ {odds})
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => router.push("/dashboard/profile")}
          className="text-[11px] font-bold underline hover:text-gray-300 cursor-pointer"
        >
          Edit Bet Sizes
        </button>
      </div>

      {/* Main Form */}
      <div className={`p-2 ${type === 'back' ? 'bg-[#dcecfd]' : 'bg-[#fbe2e8]'}`}>
        <div className="flex items-center text-[11px] font-bold text-gray-600 mb-1 px-1">
          <div className="flex-1">Bet for</div>
          <div className="w-24 text-center">Odds</div>
          <div className="w-20 text-center">Stake</div>
          <div className="w-24 text-right">Profit</div>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <div className="flex-1 font-bold text-[13px] text-[#1c3246] truncate" title={selection.runner}>
            {selection.runner}
          </div>
          {/* Odds Stepper: + and - buttons instead of editable text field */}
          <div className="w-24 flex items-center border border-gray-300 rounded-sm bg-white h-8 overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={handleDecrementOdds}
              className="w-7 h-full bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-gray-700 font-black text-sm flex items-center justify-center border-r border-gray-300 cursor-pointer select-none transition-colors"
              title="Decrease odds (-)"
            >
              -
            </button>
            <input
              type="text"
              readOnly
              value={odds !== undefined ? odds : ""}
              className="w-10 h-full text-center text-[13px] font-bold text-gray-800 bg-white focus:outline-none cursor-default select-none px-0"
            />
            <button
              type="button"
              onClick={handleIncrementOdds}
              className="w-7 h-full bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-gray-700 font-black text-sm flex items-center justify-center border-l border-gray-300 cursor-pointer select-none transition-colors"
              title="Increase odds (+)"
            >
              +
            </button>
          </div>
          <div className="w-20">
            <input
              type="number"
              value={stake}
              placeholder="0"
              onChange={(e) => handleStakeChange(e.target.value)}
              className="w-full h-8 text-center border border-gray-300 rounded-sm text-[13px] font-bold focus:outline-none focus:border-blue-500 bg-white"
            />
          </div>
          <div className="w-24 text-right font-black text-[12px] sm:text-[13px] text-[#1c3246] whitespace-nowrap">
            {profitText}
          </div>
        </div>

        {/* Inline Error Message */}
        {errorMessage && (
          <div className="bg-red-100 border border-red-300 text-red-700 text-[12px] font-bold px-2.5 py-1.5 rounded-sm mb-2.5 flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-1.5">
              <AlertCircle size={14} className="text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-800 ml-2 font-black cursor-pointer text-sm"
              title="Dismiss"
            >
              ×
            </button>
          </div>
        )}

        {/* Quick Stakes */}
        <div className="grid grid-cols-4 gap-1.5 mb-2">
          {getQuickStakeValues(betSettings).map((val, idx) => (
            <button
              key={`stake-${idx}-${val}`}
              type="button"
              onClick={() => handleStakeChange(val.toString())}
              className="bg-gray-300 hover:bg-gray-400 py-2.5 text-[13px] font-bold text-[#1c3246] rounded-sm transition-colors cursor-pointer"
            >
              {val.toLocaleString()}
            </button>
          ))}
        </div>

        {/* Increment Stakes */}
        <div className="grid grid-cols-4 gap-1.5 mb-4">
          {getPlusStakeValues(betSettings).map((val, idx) => (
            <button
              key={`plus-${idx}-${val}`}
              type="button"
              onClick={() => addStake(val)}
              className="bg-gray-200 hover:bg-gray-300 py-1.5 text-[11px] font-bold text-[#1c3246] rounded-sm transition-colors cursor-pointer"
            >
              + {val.toLocaleString()}
            </button>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-[#f05b64] hover:bg-[#d44d55] text-white font-black py-2 rounded-sm text-[13px] shadow-sm uppercase cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              hasUserEditedStakeRef.current = true;
              setStake("");
              stakeRef.current = "";
              setOdds(selection?.price || 0);
              setProfitText("- / -");
              setErrorMessage(null);
            }}
            className="flex-1 bg-[#ffb80c] hover:bg-[#e6a60b] text-[#1c3246] font-black py-2 rounded-sm text-[13px] shadow-sm uppercase cursor-pointer"
          >
            Clear
          </button>
          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className={`flex-1 ${willQueueAsOpen ? 'bg-[#ff9900] hover:bg-[#e08800]' : 'bg-[#00c766] hover:bg-[#00a857]'} text-white font-black py-2 rounded-sm text-[13px] shadow-sm uppercase active:scale-95 transition-transform disabled:opacity-60 cursor-pointer`}
          >
            {isSubmitting ? "Placing..." : (willQueueAsOpen ? "Place Open Bet" : "Submit")}
          </button>
        </div>
      </div>
    </div>
  );
}

