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
 * Probability-space guarded Bookmaker derivation matching backend oddsValidator.deriveBookmaker.
 * Suspends when the book is one-sided, inverted, out of [1.01, 1000], or fav back <= BM_MIN_FAV_PRICE.
 */
export const DEFAULT_BM_MARGIN = 0.005;
export const DEFAULT_BM_MIN_FAV_PRICE = 1.05;

export function deriveComplementaryBookmakerOdds({
  backOddsA,
  layOddsA,
  backOddsB,
  layOddsB,
  backOddsDraw,
  layOddsDraw,
  isTestMatch = false,
  bmMargin = DEFAULT_BM_MARGIN,
  bmMinFavPrice = DEFAULT_BM_MIN_FAV_PRICE,
}) {
  const numOrNull = (v) => {
    if (v === null || v === undefined || v === "" || v === "-") return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const aB = numOrNull(backOddsA);
  const aL = numOrNull(layOddsA);
  const bB = numOrNull(backOddsB);
  const bL = numOrNull(layOddsB);

  const suspended = {
    bmStatus: "SUSPENDED",
    bmBackA: null,
    bmLayA: null,
    bmBackB: null,
    bmLayB: null,
    bmBackDraw: null,
    bmLayDraw: null,
  };

  if (!isTestMatch) {
    if (!aB || !aL || !bB || !bL) return suspended;
    if ([aB, aL, bB, bL].some((x) => !(x >= 1.01 && x <= 1000))) return suspended;
    if (aB >= aL || bB >= bL) return suspended;

    const isAFav = aB <= bB;
    const fav = isAFav ? { back: aB, lay: aL } : { back: bB, lay: bL };
    const dog = isAFav ? { back: bB, lay: bL } : { back: aB, lay: aL };

    if (fav.back <= bmMinFavPrice) return suspended;

    const mid = (b, l) => (1 / b + 1 / l) / 2;
    let pf = mid(fav.back, fav.lay);
    let pd = mid(dog.back, dog.lay);
    const s = pf + pd;
    if (!(s > 0)) return suspended;
    pf /= s;
    pd /= s;

    const m = bmMargin;
    if (pf - m <= 0 || pd - m <= 0 || pf + m >= 1 || pd + m >= 1) return suspended;

    const q = (p) => ({ back: 1 / (p + m), lay: 1 / (p - m) });
    const F = q(pf);
    const D = q(pd);
    if ([F.back, F.lay, D.back, D.lay].some((x) => !(x >= 1.01 && x <= 1000))) return suspended;
    if (F.back >= F.lay || D.back >= D.lay || F.back <= bmMinFavPrice) return suspended;

    const r2 = (x) => Number(x.toFixed(2));
    const fOut = { back: r2(F.back), lay: r2(F.lay) };
    const dOut = { back: r2(D.back), lay: r2(D.lay) };
    if (fOut.back >= fOut.lay || dOut.back >= dOut.lay || fOut.back <= bmMinFavPrice) return suspended;

    return {
      bmStatus: "OPEN",
      bmBackA: isAFav ? fOut.back : dOut.back,
      bmLayA: isAFav ? fOut.lay : dOut.lay,
      bmBackB: isAFav ? dOut.back : fOut.back,
      bmLayB: isAFav ? dOut.lay : fOut.lay,
      bmBackDraw: null,
      bmLayDraw: null,
    };
  }

  const dB = numOrNull(backOddsDraw);
  const dL = numOrNull(layOddsDraw);
  if (!aB || !aL || !bB || !bL || aB >= aL || bB >= bL || (dB && dL && dB >= dL)) {
    return suspended;
  }
  return {
    bmStatus: "OPEN",
    bmBackA: aB,
    bmLayA: aL,
    bmBackB: bB,
    bmLayB: bL,
    bmBackDraw: dB,
    bmLayDraw: dL,
  };
}
