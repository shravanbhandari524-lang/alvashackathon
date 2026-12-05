const SOUND_MUTE_STORAGE_KEY = "vendora_notif_sound_muted";

let sharedAudioCtx = null;
let unlockInstalled = false;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/**
 * Resume Web Audio on the user's first pointer/key gesture so subsequent
 * real-time SSE notification chimes ("ting") never get blocked by autoplay rules.
 */
export function installAudioUnlock() {
  if (typeof window === "undefined" || unlockInstalled) return;
  unlockInstalled = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (ctx && ctx.state === "running") {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
}

export function isNotificationSoundMuted() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setNotificationSoundMuted(muted) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}

/**
 * Play a crisp two-harmonic "ting" chime via the Web Audio API.
 * Fails silently if autoplay is blocked or audio is muted.
 */
export async function playNotificationChime({ force = false } = {}) {
  if (!force && isNotificationSoundMuted()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    const now = ctx.currentTime;

    const ring = (freq, startOffset, peakGain, decaySec) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + decaySec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + decaySec + 0.02);
    };

    // Crisp "ting" bell (E6 fundamental + B6/E7 shimmer)
    ring(1318.51, 0, 0.16, 0.45);
    ring(2637.02, 0.01, 0.07, 0.35);
    ring(1975.53, 0.08, 0.11, 0.45);
    return true;
  } catch {
    return false;
  }
}
