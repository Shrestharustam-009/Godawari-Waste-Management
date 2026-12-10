/**
 * Lightweight Web Audio feedback utility for receipt printing.
 * Zero external audio files required; fails silently if audio is unavailable.
 */

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Call synchronously inside a click/tap handler before async work
 * so mobile browsers allow playback after awaits.
 */
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio errors
  }
}

function playToneSequence(notes) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let startTime = ctx.currentTime + 0.01;
    for (const { freq, duration, type = 'sine', gain = 0.18, gap = 0.03 } of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      gainNode.gain.setValueAtTime(0.001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(gain, startTime + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.01);
      startTime += duration + gap;
    }
  } catch {
    // Never let audio feedback interrupt printing
  }
}

/** Loud, crisp POS-style triple chime when the system sends the receipt to print. */
export function playPrintSuccessSound() {
  playToneSequence([
    { freq: 1046.5, duration: 0.12, type: 'triangle', gain: 0.45, gap: 0.04 },
    { freq: 1318.5, duration: 0.12, type: 'triangle', gain: 0.45, gap: 0.04 },
    { freq: 1568.0, duration: 0.24, type: 'triangle', gain: 0.5, gap: 0.02 },
  ]);
}

/** Loud, distinct low buzzer alert if the system/network fails before printing. */
export function playPrintErrorSound() {
  playToneSequence([
    { freq: 300, duration: 0.18, type: 'sawtooth', gain: 0.4, gap: 0.06 },
    { freq: 210, duration: 0.28, type: 'sawtooth', gain: 0.45, gap: 0.02 },
  ]);
}
