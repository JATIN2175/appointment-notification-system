/**
 * Notification sound + voice announcement using only browser APIs:
 *   - Web Audio API: a two-tone "ding-dong" chime, generated in code (no audio file)
 *   - Speech Synthesis API: "Token number A 7. Ravi Kumar, please proceed to the doctor."
 *
 * Browsers block audio until the user interacts with the page, so the display
 * shows a "tap to enable sound" banner until unlock() succeeds.
 */
let ctx = null;
let muted = localStorage.getItem("display:muted") === "1";

export const isMuted = () => muted;
export const setMuted = (value) => {
  muted = value;
  localStorage.setItem("display:muted", value ? "1" : "0");
  if (muted && "speechSynthesis" in window) speechSynthesis.cancel();
};

export const isUnlocked = () => ctx?.state === "running";

export const unlock = async () => {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") await ctx.resume();
  } catch {
    /* audio not available */
  }
  return isUnlocked();
};

const tone = (frequency, start, duration) => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.4, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
};

/** Ding-dong (E5 then C5). Returns false if audio is still locked. */
export const chime = () => {
  if (muted || !isUnlocked()) return false;
  const t = ctx.currentTime + 0.05;
  tone(659.25, t, 1.0);
  tone(523.25, t + 0.45, 1.3);
  return true;
};

/** "A-007" -> "A 7" so the voice says "token number A 7". */
const spokenNumber = (appointmentNo) => String(appointmentNo).replace(/^([A-Z])-0*(\d+)$/, "$1 $2");

const pickVoice = () => {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang === "en-IN") || voices.find((v) => v.lang?.startsWith("en")) || null;
};

export const announce = (appointment) => {
  if (muted || !("speechSynthesis" in window)) return;
  const text = `Token number ${spokenNumber(appointment.appointmentNo)}. ${appointment.name}, please proceed to the doctor.`;
  const speakOnce = (delay) =>
    new Promise((resolve) =>
      setTimeout(() => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "en-IN";
        utterance.rate = 0.92;
        const voice = pickVoice();
        if (voice) utterance.voice = voice;
        utterance.onend = resolve;
        utterance.onerror = resolve;
        speechSynthesis.speak(utterance);
      }, delay)
    );
  speechSynthesis.cancel();
  // after the chime, say it twice like a real clinic announcement
  speakOnce(1600).then(() => speakOnce(600));
};
