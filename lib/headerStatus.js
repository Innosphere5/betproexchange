import { formatTossBannerText } from "./tossFormat.js";

/**
 * Dynamic Match Header Status Resolver
 *
 * Computes the single authoritative status badge shown in the top-right of the
 * match header (`OPEN` slot) from real-time score, ball-chaloo, delivery callout,
 * toss decision, innings-break, and completion state.
 *
 * Priority order:
 *  1. CLOSED         -> match genuinely completed (never during an innings break)
 *  2. INNINGS BREAK  -> 1st innings complete / explicit break across T10/T20/ODI/Test
 *  3. BALL CHALOO    -> bowler ready to bowl (`ballChaloo === true`)
 *  4. Ball Event     -> NO RUN, SINGLE, DOUBLE, TRIPLE, FOUR, SIX, WIDE, NO BALL, LEG BYE, BYE, WICKET, etc.
 *  5. Toss Decision  -> `{TEAM NAME} DECIDED TO BAT` / `{TEAM NAME} DECIDED TO BOWL`
 *  6. OPEN           -> pre-match before toss or live before first delivery event
 *
 * @returns {{ label: string, tone: string, kind: string, pulse: boolean }}
 */
export function resolveMatchHeaderStatus({
  match = null,
  isCompleted = false,
  isInningsBreak = false,
  isLive = false,
  isMatchStarted = false,
  displayedCallout = null,
  effectiveBallChaloo = false,
} = {}) {
  if (isCompleted) {
    return { label: "CLOSED", tone: "red", kind: "closed", pulse: false };
  }

  if (isInningsBreak) {
    return { label: "INNINGS BREAK", tone: "emerald-bright", kind: "innings_break", pulse: true };
  }

  if (effectiveBallChaloo) {
    return { label: "BALL CHALOO", tone: "emerald", kind: "ball_chaloo", pulse: true };
  }

  const calloutLabel = String(displayedCallout?.label || "").trim().toUpperCase();
  const hasRealBallEvent = Boolean(
    isLive &&
    calloutLabel &&
    calloutLabel !== "BALL" &&
    calloutLabel !== "BALL CHALOO!!" &&
    calloutLabel !== "BALL CHALOO"
  );
  if (hasRealBallEvent) {
    return {
      label: calloutLabel,
      tone: displayedCallout?.tone || "emerald",
      kind: "ball_event",
      pulse: false,
    };
  }

  const score = match?.score || {};
  const tossText = formatTossBannerText(
    match?.tossWinner ?? score?.tossWinner,
    match?.tossDecision ?? score?.tossDecision
  );

  // Show toss decision before the match starts AND during live play until the first real ball event arrives
  if (tossText && (!isMatchStarted || !hasRealBallEvent)) {
    const hasOversBowled = (parseFloat(String(score?.overs || "0")) || 0) > 0;
    if (!hasOversBowled) {
      return {
        label: tossText,
        tone: "emerald-bright",
        kind: "toss",
        pulse: false,
      };
    }
  }

  return { label: "OPEN", tone: "emerald", kind: "open", pulse: false };
}

export const HEADER_STATUS_TEXT_CLASSES = {
  emerald: "text-[#00c766]",
  "emerald-bright": "text-[#39ff9c]",
  sky: "text-sky-300",
  gold: "text-amber-300",
  amber: "text-amber-400",
  purple: "text-purple-300",
  red: "text-[#ff5252]",
  neutral: "text-gray-200",
};
