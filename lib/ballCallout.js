/**
 * Cricket Delivery Callout & Audible Voice Utility
 *
 * Maps live ball-by-ball tokens (`0`, `1`, `2`, `3`, `4`, `6`, `W`, `Wd`, `Nb`, `Lb`, etc.),
 * commentary (`lastBall`), or score deltas into crisp BPExch UI callouts (`SINGLE`, `DOUBLE`, `FOUR`, ...)
 * and speaks them audibly via Web Speech API with Chrome GC & autoplay-unlock guards.
 */

export const BALL_CHALOO_CALLOUT = {
  label: 'BALL CHALOO!!',
  speech: 'Ball chaloo',
  tone: 'emerald',
  token: 'CHALOO',
  audioClip: 'ball-chaloo',
};

export function getAudioClipForLabel(labelRaw) {
  const upper = String(labelRaw || '').trim().toUpperCase();
  if (!upper) return '';
  if (upper.includes('BALL CHALOO') || upper === 'BALL RUNNING') return 'ball-chaloo';
  if (upper.includes('WICKET') || upper === 'OUT') return 'wicket';
  if (upper.startsWith('WIDE')) return 'wide';
  if (upper.startsWith('NO BALL')) return 'no-ball';
  if (upper.includes('LEG BYE')) return 'leg-bye';
  if (upper === 'BYE' || upper.endsWith('BYES')) return 'bye';
  if (upper === 'DOT BALL' || upper === 'NO RUN') return 'no-run';
  if (upper === 'SINGLE') return 'single';
  if (upper === 'DOUBLE') return 'double';
  if (upper === 'TRIPLE' || upper === '3 RUNS') return 'three-runs';
  if (upper === 'FOUR' || upper === 'FOUR RUN') return 'four-run';
  if (upper === '5 RUNS') return 'five-runs';
  if (upper === 'SIX') return 'six';
  if (upper === 'OVER') return 'over';
  if (upper === 'INNINGS BREAK') return 'innings-break';
  return '';
}

export const CALLOUT_TONE_CLASSES = {
  emerald: 'text-[#00e676]',
  'emerald-bright': 'text-[#39ff9c]',
  sky: 'text-sky-300',
  gold: 'text-amber-300',
  amber: 'text-amber-400',
  purple: 'text-purple-300',
  red: 'text-[#ff5252]',
  neutral: 'text-gray-300',
};

function normalizeBallToken(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^(\d+)B$/i, '$1');
}

export function resolveCalloutFromToken(rawToken) {
  const token = normalizeBallToken(rawToken);
  if (!token) return null;
  const upper = token.toUpperCase();

  // Wicket variants (W, Wd+W, Nb+W)
  if (upper === 'W' || upper === 'OUT') {
    return { label: 'WICKET', speech: 'Wicket', tone: 'red', token };
  }
  if (/^\d*WD\+W$/i.test(upper)) {
    return { label: 'WIDE + WICKET', speech: 'Wide and wicket', tone: 'red', token };
  }
  if (/^\d*NB\+W$/i.test(upper)) {
    return { label: 'NO BALL + WICKET', speech: 'No ball and wicket', tone: 'red', token };
  }

  // Wide variants (Wd, 2Wd, 5Wd)
  const wideMatch = upper.match(/^(\d*)WD$/i);
  if (wideMatch) {
    const runs = Number(wideMatch[1] || 1);
    return runs > 1
      ? { label: `${runs} WIDES`, speech: `${runs} wides`, tone: 'amber', token }
      : { label: 'WIDE', speech: 'Wide ball', tone: 'amber', token };
  }

  // No-Ball variants (Nb, 2Nb, 5Nb, 7Nb)
  const nbMatch = upper.match(/^(\d*)NB$/i);
  if (nbMatch) {
    const runs = Number(nbMatch[1] || 1);
    return runs > 1
      ? { label: `${runs} NO BALL`, speech: `No ball, ${runs} runs`, tone: 'amber', token }
      : { label: 'NO BALL', speech: 'No ball', tone: 'amber', token };
  }

  // Leg Bye variants (Lb, 2Lb, 4Lb)
  const lbMatch = upper.match(/^(\d*)LB$/i);
  if (lbMatch) {
    const runs = Number(lbMatch[1] || 1);
    return runs > 1
      ? { label: `${runs} LEG BYES`, speech: `${runs} leg byes`, tone: 'purple', token }
      : { label: 'LEG BYE', speech: 'Leg bye', tone: 'purple', token };
  }

  // Pure Bye token ('B')
  if (upper === 'B') {
    return { label: 'BYE', speech: 'Bye', tone: 'purple', token };
  }

  // Dot ball -> NO RUN
  if (upper === '0' || upper === '•' || upper === '.') {
    return { label: 'NO RUN', speech: 'No run', tone: 'neutral', token: '0' };
  }

  // Numeric runs (1 = SINGLE, 2 = DOUBLE, 3 = TRIPLE, 4 = FOUR, 6 = SIX)
  if (/^\d+$/.test(upper)) {
    const runs = Number(upper);
    if (runs === 1) return { label: 'SINGLE', speech: 'Single', tone: 'emerald', token: '1' };
    if (runs === 2) return { label: 'DOUBLE', speech: 'Double', tone: 'sky', token: '2' };
    if (runs === 3) return { label: 'TRIPLE', speech: 'Triple', tone: 'sky', token: '3' };
    if (runs === 4) return { label: 'FOUR', speech: 'Four', tone: 'emerald-bright', token: '4' };
    if (runs === 5) return { label: '5 RUNS', speech: 'Five runs', tone: 'sky', token: '5' };
    if (runs === 6) return { label: 'SIX', speech: 'Six', tone: 'gold', token: '6' };
    return { label: `${runs} RUNS`, speech: `${runs} runs`, tone: 'sky', token: String(runs) };
  }

  return null;
}

export function resolveCalloutFromCommentary(lastBallText) {
  const txt = String(lastBallText || '').trim();
  if (!txt) return null;
  const lower = txt.toLowerCase();

  if (/\bwicket\b|\bout!\b|\bclean bowled\b|\bcaught\b|\blbw\b|\brun out\b|\bstumped\b/.test(lower)) {
    return { label: 'WICKET', speech: 'Wicket', tone: 'red', token: 'W' };
  }
  if (/\bno[\s-]?ball\b/.test(lower)) {
    return { label: 'NO BALL', speech: 'No ball', tone: 'amber', token: 'Nb' };
  }
  if (/\bwide\b/.test(lower)) {
    return { label: 'WIDE', speech: 'Wide ball', tone: 'amber', token: 'Wd' };
  }
  if (/\bsix\b|\b6 runs\b/.test(lower)) {
    return { label: 'SIX', speech: 'Six', tone: 'gold', token: '6' };
  }
  if (/\bfour\b|\b4 runs\b/.test(lower)) {
    return { label: 'FOUR', speech: 'Four', tone: 'emerald-bright', token: '4' };
  }
  if (/\bleg bye\b/.test(lower)) {
    return { label: 'LEG BYE', speech: 'Leg bye', tone: 'purple', token: 'Lb' };
  }
  if (/\b3 runs\b|\bthree runs\b/.test(lower)) {
    return { label: 'TRIPLE', speech: 'Triple', tone: 'sky', token: '3' };
  }
  if (/\b2 runs\b|\btwo runs\b|\bdouble\b/.test(lower)) {
    return { label: 'DOUBLE', speech: 'Double', tone: 'sky', token: '2' };
  }
  if (/\b1 run\b|\bone run\b|\bsingle\b/.test(lower)) {
    return { label: 'SINGLE', speech: 'Single', tone: 'emerald', token: '1' };
  }
  if (/\bno run\b|\bdot\b/.test(lower)) {
    return { label: 'NO RUN', speech: 'No run', tone: 'neutral', token: '0' };
  }
  return null;
}

/**
 * Resolve the current ball callout from `thisOver`, `prevOver`, `lastBall`, or score delta.
 */
export function resolveBallCallout({
  thisOverList = [],
  prevOverList = [],
  lastBall = '',
  overs = '0',
  delta = null,
  statusText = '',
  isInningsBreak = false,
} = {}) {
  // Innings break overrides previous delivery callout immediately across T10/T20/ODI/Test
  if (isInningsBreak || /innings\s*break/i.test(String(statusText || ''))) {
    return {
      label: 'INNINGS BREAK',
      speech: 'Innings break',
      tone: 'emerald-bright',
      token: 'BREAK',
      audioClip: 'innings-break',
    };
  }

  const cleanThisOver = (Array.isArray(thisOverList) ? thisOverList : [])
    .map(normalizeBallToken)
    .filter(Boolean);

  // If a delivery score delta happened while thisOver hasn't updated, prefer explicit delta when non-empty
  if (delta && delta.hasScoreAdvance && !delta.thisOverChanged) {
    if (delta.wicketsDelta > 0) {
      return { label: 'WICKET', speech: 'Wicket', tone: 'red', token: 'W' };
    }
    if (delta.runsDelta > 0) {
      const fromRuns = resolveCalloutFromToken(String(delta.runsDelta));
      if (fromRuns) return fromRuns;
    }
    if (delta.ballsDelta > 0 && delta.runsDelta === 0) {
      return { label: 'NO RUN', speech: 'No run', tone: 'neutral', token: '0' };
    }
  }

  if (cleanThisOver.length > 0) {
    const latest = cleanThisOver[cleanThisOver.length - 1];
    const resolved = resolveCalloutFromToken(latest);
    if (resolved) return resolved;
  }

  const oversNum = parseFloat(String(overs || '0'));
  const atOverBoundary = Number.isFinite(oversNum) && oversNum > 0 && Math.round((oversNum % 1) * 10) === 0;
  const cleanPrevOver = (Array.isArray(prevOverList) ? prevOverList : [])
    .map(normalizeBallToken)
    .filter(Boolean);

  if (atOverBoundary && cleanPrevOver.length > 0) {
    const resolved = resolveCalloutFromToken(cleanPrevOver[cleanPrevOver.length - 1]);
    if (resolved) return resolved;
  }

  const fromComment = resolveCalloutFromCommentary(lastBall);
  if (fromComment) return fromComment;

  return { label: 'BALL', speech: '', tone: 'emerald', token: '' };
}

export function oversToTotalBalls(oversVal) {
  const str = String(oversVal ?? '0').trim();
  const [wPart, bPart] = str.split('.');
  const w = parseInt(wPart, 10) || 0;
  const b = parseInt((bPart || '0').slice(0, 1), 10) || 0;
  return w * 6 + b;
}

/**
 * Unique delivery fingerprint so each delivery triggers voice playback exactly once.
 */
export function buildDeliverySignature({
  matchId,
  innings = 1,
  overs = '0',
  runs = 0,
  wickets = 0,
  thisOverList = [],
}) {
  const cleanList = (Array.isArray(thisOverList) ? thisOverList : []).map(normalizeBallToken).filter(Boolean);
  const lastTok = cleanList.length > 0 ? cleanList[cleanList.length - 1] : '';
  return `${String(matchId || '')}|i:${innings}|o:${String(overs)}|r:${runs}|w:${wickets}|n:${cleanList.length}|t:${lastTok}`;
}

// Retained utterance, AudioContext, and cached HTMLAudio references prevent Chromium GC from silencing audio mid-word
let activeUtteranceRef = null;
let sharedAudioCtx = null;
let activeAudioEl = null;
const audioClipCache = new Map();
let audioUnlocked = false;
let unlockListenersAttached = false;

export function unlockBallAudio() {
  if (typeof window === 'undefined') return false;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(0);
      osc.stop(sharedAudioCtx.currentTime + 0.01);
    }
    if ('speechSynthesis' in window && typeof window.speechSynthesis.getVoices === 'function') {
      window.speechSynthesis.getVoices();
    }
    audioUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

export function attachAutoAudioUnlockListeners() {
  if (typeof window === 'undefined' || unlockListenersAttached) return () => {};
  unlockListenersAttached = true;

  const handleGesture = () => {
    unlockBallAudio();
    if (audioUnlocked) {
      window.removeEventListener('pointerdown', handleGesture, true);
      window.removeEventListener('keydown', handleGesture, true);
    }
  };

  window.addEventListener('pointerdown', handleGesture, true);
  window.addEventListener('keydown', handleGesture, true);

  return () => {
    unlockListenersAttached = false;
    window.removeEventListener('pointerdown', handleGesture, true);
    window.removeEventListener('keydown', handleGesture, true);
  };
}

function pickBestEnglishVoice(voices = []) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const preferredLangs = ['en-IN', 'en-GB', 'en-AU', 'en-US'];
  for (const lang of preferredLangs) {
    const match = voices.find((v) => String(v.lang || '').toLowerCase() === lang.toLowerCase());
    if (match) return match;
  }
  return voices.find((v) => String(v.lang || '').toLowerCase().startsWith('en')) || voices[0];
}

function playFallbackTone(tone = 'emerald') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    const freqMap = {
      red: 330,
      gold: 880,
      'emerald-bright': 784,
      sky: 660,
      amber: 520,
      purple: 587,
      emerald: 587,
      neutral: 440,
    };
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqMap[tone] || 587, sharedAudioCtx.currentTime);
    gain.gain.setValueAtTime(0.08, sharedAudioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, sharedAudioCtx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start();
    osc.stop(sharedAudioCtx.currentTime + 0.17);
  } catch { }
}

function playSpeechSynthesis(speechText, tone = 'emerald') {
  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
    playFallbackTone(tone);
    return true;
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();
    synth.cancel();

    const utterance = new window.SpeechSynthesisUtterance(String(speechText));
    const voice = pickBestEnglishVoice(synth.getVoices ? synth.getVoices() : []);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang || 'en-US';
    } else {
      utterance.lang = 'en-US';
    }
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    activeUtteranceRef = utterance;
    utterance.onend = () => {
      if (activeUtteranceRef === utterance) activeUtteranceRef = null;
    };
    utterance.onerror = () => {
      if (activeUtteranceRef === utterance) activeUtteranceRef = null;
      playFallbackTone(tone);
    };

    synth.speak(utterance);
    return true;
  } catch {
    playFallbackTone(tone);
    return false;
  }
}

/**
 * Speak a cricket ball callout audibly via server human-voice MP3 clip with Web Speech API fallback.
 */
export function speakBallCallout(speechText, { tone = 'emerald', enabled = true, audioClip = '', apiUrl = '' } = {}) {
  if (!enabled || !speechText || typeof window === 'undefined') return false;

  const clipName = String(audioClip || '').trim();
  const baseApi = String(apiUrl || '').replace(/\/+$/, '');
  if (clipName && baseApi && typeof window.Audio === 'function') {
    try {
      const clipUrl = `${baseApi}/api/audio/commentary/${encodeURIComponent(clipName)}.mp3`;
      if (activeAudioEl) {
        try {
          activeAudioEl.pause();
          activeAudioEl.currentTime = 0;
        } catch {}
      }
      let audio = audioClipCache.get(clipUrl);
      if (!audio) {
        audio = new window.Audio(clipUrl);
        audio.preload = 'auto';
        audio.crossOrigin = 'anonymous';
        audioClipCache.set(clipUrl, audio);
      } else {
        try { audio.currentTime = 0; } catch {}
      }
      audio.volume = 1.0;
      activeAudioEl = audio;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playSpeechSynthesis(speechText, tone);
        });
      }
      return true;
    } catch {
      // fall through to Web Speech API
    }
  }

  return playSpeechSynthesis(speechText, tone);
}
