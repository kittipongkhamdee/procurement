// เสียงนับถอยหลัง/ชัตเตอร์ สังเคราะห์เอง ไม่ต้องโหลดไฟล์ — ใช้ AudioContext ตัวเดียว ปลดล็อกตอนผู้ใช้กดปุ่ม (ข้อกำหนดของ iOS)

let ac: AudioContext | null = null;
export function unlockSound() {
  try {
    ac ??= new AudioContext();
    void ac.resume();
  } catch {
    ac = null;
  }
}

export function beep(freq = 880, dur = 0.12) {
  if (!ac) return;
  const [o, g] = [ac.createOscillator(), ac.createGain()];
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.18, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination);
  o.start();
  o.stop(ac.currentTime + dur);
}

export function shutter() {
  if (!ac) return;
  for (const [at, vol] of [
    [0, 0.5],
    [0.07, 0.35],
  ]) {
    const buf = ac.createBuffer(1, ac.sampleRate * 0.05, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    const [s, g] = [ac.createBufferSource(), ac.createGain()];
    s.buffer = buf;
    g.gain.value = vol;
    s.connect(g).connect(ac.destination);
    s.start(ac.currentTime + at);
  }
}
