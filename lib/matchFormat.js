/**
 * Shared Cricket Match Format Classification
 *
 * - TEST / First-Class / 4-day / 5-day matches -> Show "The Draw" in Match Odds & Bookmaker
 * - T10 / T20 / ODI matches -> Do NOT show "The Draw"; use "TIED MATCH" in footer
 */

export function getMatchFormatClient(match) {
  const str = [
    match?.league,
    match?.tournament?.tournamentName,
    match?.tournament?.name,
    match?.name,
    match?.teamA,
    match?.teamB,
    match?.format,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (/\b(t10|ten10|t-10|10 overs|10-over|ecs|ecl|max 60|max60|abu dhabi t10|zim afro)\b/i.test(str)) {
    return "T10";
  }
  if (/\b(test|test match|test matches|test series|the ashes|ashes|border gavaskar|wtc|world test championship|sheffield shield|county championship|ranji trophy|quaid e azam|quaid-e-azam|quaid azam|duleep|irani|plunket|first class|first-class|4-day|5-day|4 day|5 day)\b/i.test(str)) {
    return "TEST";
  }
  if (/\b(t20|t20i|d20|twenty20|twenty-20|twenty 20|indian premier league|ipl|pakistan super league|psl|big bash|bbl|wbbl|womens big bash|caribbean premier|cpl|wcpl|the hundred|hundred|sa20|ilt20|international league|major league cricket|mlc|womens premier league|wpl|wpsl|vitality blast|blast|super smash|smash)\b/i.test(str)) {
    return "T20";
  }
  if (/\b(odi|one day|one-day|list a|list-a|cwc|world cup|champions trophy|league 2)\b/i.test(str)) {
    return "ODI";
  }
  return "OTHER";
}

export function isTestMatchFormat(match) {
  if (!match) return false;
  const fmt = getMatchFormatClient(match);
  if (fmt === "TEST") return true;
  if (fmt === "T10" || fmt === "T20" || fmt === "ODI") return false;
  return Boolean(match.isTestMatch);
}

export function getTodayTomorrowWindowMs(now = new Date(), offsetMinutes = 300) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const tzOffsetMs = offsetMinutes * 60 * 1000;
  const localNow = new Date(nowMs + tzOffsetMs);
  const todayMidnightUtcMs = Date.UTC(
    localNow.getUTCFullYear(),
    localNow.getUTCMonth(),
    localNow.getUTCDate(),
    0, 0, 0, 0
  ) - tzOffsetMs;
  const tomorrowEndUtcMs = todayMidnightUtcMs + 2 * 24 * 60 * 60 * 1000 - 1;
  return { windowStartMs: todayMidnightUtcMs, windowEndMs: tomorrowEndUtcMs };
}

export function isWithinTodayTomorrowOrLive(match, now = new Date()) {
  if (!match) return false;
  if (match.status === "live") return true;
  if (!match.startTime) return true;
  const startMs = new Date(match.startTime).getTime();
  if (!Number.isFinite(startMs)) return true;
  const { windowStartMs, windowEndMs } = getTodayTomorrowWindowMs(now);
  return startMs >= windowStartMs && startMs <= windowEndMs;
}

export function getDefaultTiedMatchMarket() {
  return {
    name: "TIED MATCH",
    maxBet: 500000,
    status: "SUSPENDED",
    runners: [
      { name: "Yes", backOdds: [{ price: 25.0, volume: "100" }], layOdds: [{ price: 30.0, volume: "100" }] },
      { name: "No", backOdds: [{ price: 1.02, volume: "1.5M" }], layOdds: [{ price: 1.04, volume: "1.5M" }] },
    ],
  };
}

/**
 * Compute zero-overround complementary Bookmaker fallback odds when backend bookmaker fields are unset.
 */
export function deriveComplementaryBookmakerOdds({
  backOddsA,
  layOddsA,
  backOddsB,
  layOddsB,
  backOddsDraw,
  layOddsDraw,
  isTestMatch = false,
}) {
  const aB = Number(backOddsA) || 0;
  const aL = Number(layOddsA) || 0;
  const bB = Number(backOddsB) || 0;
  const bL = Number(layOddsB) || 0;

  const roundFav = (px) => {
    if (!px || !Number.isFinite(px)) return null;
    if (px >= 100) return Math.round(px);
    if (px < 1.20) return Number(Math.max(1.01, Math.round(px * 200) / 200).toFixed(3));
    return Number(Math.max(1.01, px).toFixed(2));
  };
  const roundDog = (px) => {
    if (!px || !Number.isFinite(px)) return null;
    if (px >= 100) return Math.round(px);
    return Number(Math.max(1.01, px).toFixed(2));
  };

  if (!isTestMatch && aB > 1 && bB > 1) {
    const isAFav = aB <= bB;
    const favBack = isAFav ? aB : bB;
    const favLay = isAFav ? aL : bL;

    let bmFavBack;
    let bmFavLay;
    if (favBack <= 1.01) {
      bmFavBack = 1.01;
      bmFavLay = Math.max(1.02, roundFav(favLay || 1.02));
    } else if (favBack < 1.20) {
      const effLay = favLay > favBack ? favLay : Number((favBack + 0.01).toFixed(2));
      bmFavBack = roundFav((favBack + effLay) / 2);
      bmFavLay = Number(Math.min(1000, bmFavBack + 0.01).toFixed(3));
    } else {
      bmFavBack = Number(favBack.toFixed(2));
      const effLay = favLay > bmFavBack ? Math.max(favLay, bmFavBack + 0.02) : (bmFavBack + 0.02);
      bmFavLay = Number(Math.min(1000, effLay).toFixed(2));
    }

    const pFavLay = 1 / Math.max(1.005, bmFavLay);
    const pFavBack = 1 / Math.max(1.005, bmFavBack);
    const bmDogBack = pFavLay < 0.999 ? roundDog(1 / Math.max(0.001, 1 - pFavLay)) : 1000;
    const bmDogLay = pFavBack < 0.999 ? roundDog(1 / Math.max(0.001, 1 - pFavBack)) : 1000;

    return {
      bmBackA: isAFav ? bmFavBack : bmDogBack,
      bmLayA: isAFav ? bmFavLay : bmDogLay,
      bmBackB: isAFav ? bmDogBack : bmFavBack,
      bmLayB: isAFav ? bmDogLay : bmFavLay,
      bmBackDraw: null,
      bmLayDraw: null,
    };
  }

  return {
    bmBackA: aB ? roundFav(aB) : null,
    bmLayA: aL ? roundFav(Math.max(aL, aB + 0.01)) : (aB ? roundFav(aB + 0.02) : null),
    bmBackB: bB ? roundFav(bB) : null,
    bmLayB: bL ? roundFav(Math.max(bL, bB + 0.01)) : (bB ? roundFav(bB + 0.02) : null),
    bmBackDraw: isTestMatch && backOddsDraw ? roundFav(Number(backOddsDraw)) : null,
    bmLayDraw: isTestMatch && layOddsDraw ? roundFav(Number(layOddsDraw)) : null,
  };
}
