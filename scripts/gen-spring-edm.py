#!/usr/bin/env python3
"""生成原创「国风电音 / 过年」背景音乐（本项目原创，MIT，可商用，无需署名）。

灵感方向：徐梦圆《China-E》那种「民乐音色 + 电子节拍」的国风电音，
但旋律、和声与编曲均为重新编写，不包含任何现有歌曲的旋律。

D 宫五声音阶（D E F# A B），126 BPM，48 小节（约 91 秒）循环：
- 4 小节 Intro：古筝 + 铺底 pad + 渐入鼓组
- 16 小节 Drop A：四踩底鼓、八分贝斯、笛子主旋律、古筝/琵琶
- 8 小节 Break：半速、古筝 solo、笛子动机
- 16 小节 Drop B：高八度旋律、合成器叠奏、更密的打击乐
- 4 小节 Outro：回到 D 宫，接回 Intro 循环

输出 /tmp/spring-edm.wav，再用 afconvert 转成 m4a。
"""
import math
import wave

import numpy as np
from scipy import signal

SR = 44100
BPM = 126.0
BEAT = 60.0 / BPM
BAR = 4.0 * BEAT
BARS = 48
TOTAL = BARS * BAR
TAIL = 3.0

rng = np.random.default_rng(20261213)


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pan_gains(pan):
    a = (pan + 1) * math.pi / 4
    return math.cos(a), math.sin(a)


class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.l = np.zeros(self.n, dtype=np.float32)
        self.r = np.zeros(self.n, dtype=np.float32)

    def add(self, sig, t0, amp=1.0, pan=0.0):
        i = int(round(t0 * SR))
        if i >= self.n:
            return
        n = min(len(sig), self.n - i)
        if n <= 0:
            return
        gl, gr = pan_gains(pan)
        self.l[i:i + n] += sig[:n].astype(np.float32) * (amp * gl)
        self.r[i:i + n] += sig[:n].astype(np.float32) * (amp * gr)


def place(mix, sig, bar, beat=0.0, amp=1.0, pan=0.0):
    mix.add(sig, (bar * 4.0 + beat) * BEAT, amp, pan)


def place_beat(mix, sig, beat, amp=1.0, pan=0.0):
    mix.add(sig, beat * BEAT, amp, pan)


def fade_release(sig, rel=0.06):
    n = len(sig)
    m = min(n, int(rel * SR))
    if m > 0:
        sig[-m:] *= np.linspace(1, 0, m)
    return sig


# ---------- 民乐音色 ----------

def pluck(freq, dur, decay=4.5, bright=1.0, detune=0.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 260)) * np.exp(-t * decay)
    sig = np.zeros(n)
    # 古筝式泛音列：基音强、高次泛音更快衰减
    for h, a in enumerate([1.0, 0.52, 0.3, 0.16, 0.09, 0.05]):
        sig += a * np.sin(2 * math.pi * freq * (h + 1) * t + h * 0.7) * np.exp(-t * decay * (0.35 * h))
    if detune:
        sig += 0.22 * np.sin(2 * math.pi * freq * (1 + detune) * t) * np.exp(-t * decay)
    sig += bright * 0.045 * rng.standard_normal(n) * np.exp(-t * 110)
    return fade_release(sig * env)


def pipa(freq, dur, bright=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 500)) * np.exp(-t * 7.5)
    sig = np.zeros(n)
    for h, a in enumerate([1.0, 0.45, 0.28, 0.15, 0.08]):
        sig += a * np.sin(2 * math.pi * freq * (h + 1) * t + h * 1.1) * np.exp(-t * 7.5 * (0.5 * h))
    sig += bright * 0.09 * rng.standard_normal(n) * np.exp(-t * 180)
    return fade_release(sig * env, 0.03)


def dizi(freq, dur, grace=None):
    n = int(dur * SR)
    t = np.arange(n) / SR
    # 装饰音：从上方/下方邻音快速滑到目标音
    if grace is not None:
        f0 = midi_hz(grace)
        f = freq + (f0 - freq) * np.exp(-t / 0.055)
    else:
        f = np.full(n, freq)
    vib = 1.0 + 0.0055 * np.sin(2 * math.pi * 5.1 * t) * np.clip((t - 0.14) / 0.18, 0, 1)
    phase = 2 * math.pi * np.cumsum(f * vib) / SR
    sig = (np.sin(phase) + 0.32 * np.sin(2 * phase + 0.3)
           + 0.12 * np.sin(3 * phase + 0.8) + 0.05 * np.sin(4 * phase + 1.4))
    # 气声
    breath = signal.lfilter(*signal.butter(2, 3200 / (SR / 2), "low"), rng.standard_normal(n))
    sig += 0.018 * breath
    env = (1 - np.exp(-t * 95)) * np.exp(-t * 0.55)
    return fade_release(sig * env, 0.07)


def synth_lead(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for det in (-0.006, 0.0, 0.006):
        f = freq * (1 + det)
        for h in range(1, 13):
            if f * h > SR * 0.45:
                break
            sig += np.sin(2 * math.pi * f * h * t + h * 0.4) / (h ** 1.25)
    # 低八度方波增加厚度
    sig += 0.22 * np.sin(2 * math.pi * freq * 0.5 * t)
    vib = 1.0 + 0.004 * np.sin(2 * math.pi * 5.4 * t) * np.clip((t - 0.12) / 0.2, 0, 1)
    sig *= vib
    env = (1 - np.exp(-t * 300)) * np.exp(-t * 0.9)
    sig *= env
    sos = signal.butter(2, 4200 / (SR / 2), "low", output="sos")
    sig = signal.sosfilt(sos, sig)
    return fade_release(sig, 0.05)


def pad(freqs, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for f in freqs:
        for det in (-0.004, 0.0, 0.004):
            for h in range(1, 7):
                if f * h > SR * 0.4:
                    break
                sig += np.sin(2 * math.pi * f * (1 + det) * h * t + h * 0.8) / (h ** 1.55)
    attack = np.clip(t / 0.35, 0, 1)
    release = np.clip((dur - t) / 0.45, 0, 1)
    env = attack * np.minimum(1.0, release)
    sig *= env
    sos = signal.butter(2, 1900 / (SR / 2), "low", output="sos")
    return signal.sosfilt(sos, sig)


def edm_bass(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = (np.sin(2 * math.pi * freq * t)
           + 0.30 * np.sin(2 * math.pi * 2 * freq * t)
           + 0.12 * np.sin(2 * math.pi * 3 * freq * t))
    sig += 0.05 * rng.standard_normal(n) * np.exp(-t * 220)
    env = (1 - np.exp(-t * 350)) * np.exp(-t * 3.4)
    return fade_release(sig * env, 0.02)


# ---------- 打击乐 / 音效 ----------

def kick():
    n = int(0.36 * SR)
    t = np.arange(n) / SR
    f = 44 + 110 * np.exp(-t * 28)
    phase = 2 * math.pi * np.cumsum(f) / SR
    env = np.exp(-t * 7.5)
    click = rng.standard_normal(n) * np.exp(-t * 150) * 0.10
    return np.tanh((np.sin(phase) + click) * env * 1.4)


def clap():
    n = int(0.42 * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for k, delay in enumerate((0.0, 0.011, 0.023, 0.036)):
        d = int(delay * SR)
        m = n - d
        tt = np.arange(m) / SR
        burst = rng.standard_normal(m) * np.exp(-tt * (55 + k * 8))
        sig[d:] += burst * (1.0 - k * 0.12)
    sos = signal.butter(3, [700 / (SR / 2), 5500 / (SR / 2)], "band", output="sos")
    sig = signal.sosfilt(sos, sig)
    return fade_release(sig * 0.7, 0.04)


def snare():
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n) * np.exp(-t * 24)
    tone = np.sin(2 * math.pi * 185 * t) * np.exp(-t * 30)
    sos = signal.butter(2, 1800 / (SR / 2), "high", output="sos")
    return fade_release((signal.sosfilt(sos, noise) * 0.8 + tone * 0.35), 0.03)


def hat(open_=False):
    n = int((0.42 if open_ else 0.075) * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    noise = np.diff(np.concatenate([[0.0], noise]))
    sos = signal.butter(2, 6500 / (SR / 2), "high", output="sos")
    noise = signal.sosfilt(sos, noise)
    return fade_release(noise * np.exp(-t * (10 if open_ else 80)), 0.02)


def crash():
    n = int(2.2 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    sos = signal.butter(2, 3800 / (SR / 2), "high", output="sos")
    noise = signal.sosfilt(sos, noise)
    env = (1 - np.exp(-t * 120)) * np.exp(-t * 1.9)
    return fade_release(noise * env * 0.65, 0.2)


def tom(freq):
    n = int(0.42 * SR)
    t = np.arange(n) / SR
    f = freq * (1 + 0.55 * np.exp(-t * 18))
    phase = 2 * math.pi * np.cumsum(f) / SR
    env = np.exp(-t * 11)
    noise = rng.standard_normal(n) * np.exp(-t * 85) * 0.06
    return fade_release((np.sin(phase) * env + noise), 0.03)


def gong(freq=88):
    n = int(3.0 * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 35)) * np.exp(-t * 1.05)
    sig = np.zeros(n)
    for ratio, amp, d in [(1.0, 1.0, 1.0), (1.47, 0.55, 1.25), (2.09, 0.35, 1.55),
                          (2.63, 0.22, 1.9), (3.16, 0.14, 2.2), (4.05, 0.08, 2.5)]:
        sig += amp * np.sin(2 * math.pi * freq * ratio * t + ratio) * np.exp(-t * d)
    sig += 0.10 * rng.standard_normal(n) * np.exp(-t * 4.5)
    return sig * env


def riser(dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.clip(t / dur, 0, 1)
    noise = rng.standard_normal(n)
    sos = signal.butter(2, 900 / (SR / 2), "high", output="sos")
    noise = signal.sosfilt(sos, noise)
    sweep = np.sin(2 * math.pi * (180 + 1300 * x ** 1.7) * t)
    env = x ** 2.2
    sig = (noise * 0.35 + sweep * 0.16) * env
    return fade_release(sig, 0.02)


def impact():
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    f = 72 * np.exp(-t * 1.5) + 28
    phase = 2 * math.pi * np.cumsum(f) / SR
    env = np.exp(-t * 4.2)
    return fade_release(np.sin(phase) * env * 1.1, 0.1)


# ---------- 混响 / 侧链 ----------

def reverb(x, decay=1.35, wet=0.18, seed=0):
    n_imp = int(decay * SR)
    r = np.random.default_rng(seed)
    t = np.arange(n_imp) / SR
    imp = r.standard_normal(n_imp) * np.exp(-t * 3.2)
    head = int(0.008 * SR)
    imp[:head] *= np.linspace(0, 1, head)
    # 暖一点的空间：把混响脉冲的高频压掉，避免整首发刺
    imp = signal.sosfilt(signal.butter(2, 5200 / (SR / 2), "low", output="sos"), imp)
    imp /= (np.max(np.abs(imp)) or 1)
    n = len(x) + n_imp - 1
    nfft = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(imp, nfft), nfft)[:len(x)]
    y /= (np.max(np.abs(y)) or 1)
    y *= (np.max(np.abs(x)) or 1)
    return (x * (1 - wet) + y * wet).astype(np.float32)


def sidechain_env(n, times, depth=0.5, tau=0.075):
    env = np.ones(n, dtype=np.float32)
    span = int(0.30 * SR)
    for t in times:
        i = int(round(t * SR))
        if i >= n:
            continue
        m = min(span, n - i)
        k = np.arange(m)
        env[i:i + m] *= (1.0 - depth * np.exp(-k / (tau * SR))).astype(np.float32)
    return env


# ---------- 和声 ----------

# 每个和弦给出：低音根音、两八度的琶音音阶、pad 音高
CHORDS = {
    "D": dict(root=38, notes=[50, 57, 62, 66, 69, 74, 78, 81], pad=[50, 57, 62, 66]),
    "A": dict(root=45, notes=[45, 52, 57, 61, 64, 69, 73, 76], pad=[45, 52, 57, 61]),
    "Bm": dict(root=47, notes=[47, 54, 59, 62, 66, 71, 74, 78], pad=[47, 54, 59, 62]),
    "G": dict(root=43, notes=[43, 50, 55, 59, 62, 67, 71, 74], pad=[43, 50, 55, 59]),
}
PROG = ["D", "A", "Bm", "G"]


def chord_for(bar):
    if 20 <= bar <= 27:
        return ["D", "A", "Bm", "G", "D", "A", "G", "A"][bar - 20]
    if 44 <= bar <= 47:
        return ["D", "G", "A", "D"][bar - 44]
    return PROG[bar % 4]


def section(bar):
    if bar < 4:
        return "intro"
    if bar < 20:
        return "dropA"
    if bar < 28:
        return "break"
    if bar < 44:
        return "dropB"
    return "outro"


# ---------- 编曲 ----------

drums = Mix(TOTAL + TAIL)
bass = Mix(TOTAL + TAIL)
music = Mix(TOTAL + TAIL)
lead = Mix(TOTAL + TAIL)
fx = Mix(TOTAL + TAIL)

kick_times = []

# 鼓组
for bar in range(BARS):
    sec = section(bar)
    if sec == "intro":
        if bar >= 2:
            for b in (0.0, 2.0):
                place(drums, kick(), bar, b, 0.45)
                kick_times.append((bar * 4 + b) * BEAT)
        for b in np.arange(0, 4, 0.5):
            place(drums, hat(), bar, b, 0.020 if b % 1 else 0.030, 0.25)
    elif sec == "break":
        for b in (0.0, 2.0):
            place(drums, kick(), bar, b, 0.38)
            kick_times.append((bar * 4 + b) * BEAT)
        place(drums, clap(), bar, 2.0, 0.12)
        for b in (0.5, 1.5, 3.5):
            place(drums, hat(open_=(b == 1.5)), bar, b, 0.028, 0.2)
        # 木鱼点缀
        for b in (1.0, 3.0):
            place(drums, tom(720), bar, b, 0.035, -0.25)
    else:
        # 四踩底鼓
        for b in (0.0, 1.0, 2.0, 3.0):
            place(drums, kick(), bar, b, 0.50)
            kick_times.append((bar * 4 + b) * BEAT)
        # 反拍开镲 + 16 分闭镲
        for b in (0.5, 1.5, 2.5, 3.5):
            place(drums, hat(open_=True), bar, b, 0.032, 0.3)
        for b in np.arange(0.25, 4.0, 0.5):
            place(drums, hat(), bar, b, 0.016, -0.3)
        # 拍手：2、4 拍
        for b in (1.0, 3.0):
            place(drums, clap(), bar, b, 0.19, 0.02)
        if sec == "dropB":
            # 加一点 16 分沙锤 / 拍手层次
            for b in np.arange(0.0, 4.0, 0.25):
                if abs((b % 1.0)) > 1e-6:
                    place(drums, hat(), bar, b, 0.008, -0.15)
            for b in (1.75, 3.75):
                place(drums, snare(), bar, b, 0.075, 0.1)
        # 8 小节句尾加花
        if bar % 8 == 7:
            place(drums, tom(150), bar, 3.5, 0.16, -0.15)
            place(drums, tom(115), bar, 3.75, 0.15, 0.15)
            place(drums, snare(), bar, 3.9, 0.10, 0.0)
    # 段落切换的镲片 / 锣
    if bar in (4, 12, 20, 28, 36, 44):
        place(fx, crash(), bar, 0.0, 0.15, 0.0)
    if bar in (0, 20, 28, 44):
        place(fx, gong(92 if bar != 44 else 110), bar, 0.0, 0.20 if bar != 0 else 0.24, 0.0)
    if bar in (4, 28):
        place(fx, impact(), bar, 0.0, 0.16, 0.0)
    if bar in (3, 19, 27, 43):
        place(fx, riser(BAR), bar, 0.0, 0.14, 0.0)

# 低音
for bar in range(BARS):
    ch = CHORDS[chord_for(bar)]
    root = ch["root"]
    sec = section(bar)
    if sec == "break":
        for b in (0.0, 2.0):
            place(bass, edm_bass(midi_hz(root), 1.35), bar, b, 0.26)
    else:
        pattern = [(0.0, 0), (0.5, 0), (1.0, 0), (1.5, 12),
                   (2.0, 0), (2.5, 0), (3.0, 0), (3.5, 7)]
        for b, interval in pattern:
            place(bass, edm_bass(midi_hz(root + interval), 0.22), bar, b, 0.25)
    # 长音铺底
    place(bass, edm_bass(midi_hz(root - 12), BAR * 0.95), bar, 0.0, 0.11)

# 古筝 / 琵琶 / pad
for bar in range(BARS):
    ch = CHORDS[chord_for(bar)]
    sec = section(bar)
    notes = ch["notes"]
    if sec == "intro":
        for i, idx in enumerate((0, 2, 4, 3, 5, 4, 2, 1)):
            pan = -0.38 if i % 2 == 0 else 0.38
            place(music, pluck(midi_hz(notes[idx]), 1.0, decay=4.2, bright=0.55), bar, i * 0.5, 0.066, pan)
    elif sec == "break":
        for i, idx in enumerate((0, 3, 5, 7)):
            pan = -0.35 if i % 2 == 0 else 0.35
            place(music, pluck(midi_hz(notes[idx]), 1.6, decay=3.2, bright=0.55), bar, i * 1.0, 0.080, pan)
        if 24 <= bar <= 27:
            # 古筝 solo 小跑句
            run = (2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1)
            for j, idx in enumerate(run):
                place(music, pluck(midi_hz(notes[idx]), 0.5, decay=5.0, bright=0.8),
                      bar, 2.0 + j * 0.16, 0.050, -0.2 + (j % 3) * 0.2)
    elif sec == "outro":
        for i, idx in enumerate((0, 2, 4, 3)):
            pan = -0.3 if i % 2 == 0 else 0.3
            place(music, pluck(midi_hz(notes[idx]), 1.8, decay=2.6, bright=0.5), bar, i * 1.0, 0.070, pan)
    elif sec == "dropA":
        # Drop A 留出空间给笛子旋律：四分音符铺底 + 句尾小跑句
        for i, idx in enumerate((0, 2, 4, 3)):
            pan = -0.4 if i % 2 == 0 else 0.4
            place(music, pluck(midi_hz(notes[idx]), 1.2, decay=3.8, bright=0.65), bar, i * 1.0, 0.070, pan)
        if bar % 2 == 1:
            for j, idx in enumerate((4, 5, 6, 7)):
                place(music, pluck(midi_hz(notes[idx]), 0.4, decay=6.0, bright=0.9),
                      bar, 3.5 + j * 0.125, 0.045, 0.25 if j % 2 else -0.25)
        # 琵琶只在反拍点一下
        for b, idxs in ((1.5, (0, 4)), (3.5, (4, 2))):
            for idx in idxs:
                place(music, pipa(midi_hz(notes[idx]), 0.45, bright=0.8),
                      bar, b, 0.040, 0.28)
    else:
        # Drop B：更密的古筝 / 琵琶，把情绪推上去
        for i, idx in enumerate((0, 2, 4, 3, 5, 4, 2, 3)):
            pan = -0.4 if i % 2 == 0 else 0.4
            place(music, pluck(midi_hz(notes[idx]), 0.85, decay=4.8, bright=0.75), bar, i * 0.5, 0.052, pan)
        if bar % 2 == 1:
            for j, idx in enumerate((4, 5, 6, 7)):
                place(music, pluck(midi_hz(notes[idx]), 0.4, decay=6.0, bright=0.9),
                      bar, 3.5 + j * 0.125, 0.038, 0.25 if j % 2 else -0.25)
        for b, idxs in ((0.5, (0, 4)), (1.5, (4, 2)), (2.5, (0, 4)), (3.5, (4, 2))):
            for idx in idxs:
                place(music, pipa(midi_hz(notes[idx]), 0.45, bright=0.8),
                      bar, b, 0.036, 0.28)
        for b, idxs in ((3.75, (5, 6)), (3.875, (6, 7))):
            for idx in idxs:
                place(music, pipa(midi_hz(notes[idx]), 0.25, bright=1.0),
                      bar, b, 0.030, -0.28)
    # 铺底 pad
    pad_amp = 0.030 if sec == "break" else 0.032
    place(music, pad([midi_hz(m) for m in ch["pad"]], BAR * 1.03), bar, 0.0, pad_amp, 0.0)

# ---------- 主旋律 ----------

# 4 小节动机 A（相对拍 0-15）
MEL_A = [
    (0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 0.5, 78), (1.5, 0.5, 81),
    (2.0, 0.5, 78), (2.5, 0.5, 76), (3.0, 1.0, 74),
    (4.0, 0.5, 74), (4.5, 0.5, 69), (5.0, 0.5, 71), (5.5, 0.5, 74),
    (6.0, 0.5, 76), (6.5, 0.5, 74), (7.0, 0.5, 71), (7.5, 0.5, 69),
    (8.0, 0.5, 78), (8.5, 0.5, 76), (9.0, 0.5, 74), (9.5, 0.5, 71),
    (10.0, 0.5, 69), (10.5, 0.5, 71), (11.0, 0.5, 74), (11.5, 0.5, 76),
    (12.0, 0.5, 79), (12.5, 0.5, 81), (13.0, 0.5, 83), (13.5, 0.5, 81),
    (14.0, 0.5, 79), (14.5, 0.5, 76), (15.0, 1.0, 74),
]

# 4 小节动机 B（高八度、更密集）
MEL_B = [
    (0.0, 0.5, 81), (0.5, 0.5, 83), (1.0, 0.5, 86), (1.5, 0.5, 83),
    (2.0, 0.5, 81), (2.5, 0.5, 78), (3.0, 0.5, 76), (3.5, 0.5, 78),
    (4.0, 0.5, 81), (4.5, 0.5, 78), (5.0, 0.5, 76), (5.5, 0.5, 74),
    (6.0, 0.5, 76), (6.5, 0.5, 78), (7.0, 0.5, 81), (7.5, 0.5, 83),
    (8.0, 0.5, 86), (8.5, 0.5, 83), (9.0, 0.5, 81), (9.5, 0.5, 78),
    (10.0, 0.5, 76), (10.5, 0.5, 74), (11.0, 0.5, 76), (11.5, 0.5, 78),
    (12.0, 0.5, 81), (12.5, 0.5, 83), (13.0, 0.5, 81), (13.5, 0.5, 78),
    (14.0, 0.5, 76), (14.5, 0.5, 74), (15.0, 1.0, 74),
]


def add_phrase(mel, bar0, amp, synth=False, octave=0, echo=True, grace=True):
    for k, (b, d, m) in enumerate(mel):
        midi = m + octave
        dur = max(0.20, d * BEAT * 0.95)
        g = None
        if grace and k % 4 == 1:
            g = midi + 2
        place_beat(lead, dizi(midi_hz(midi), dur, grace=g), bar0 * 4 + b, amp, -0.05)
        if synth:
            place_beat(lead, synth_lead(midi_hz(midi), dur * 1.05), bar0 * 4 + b, amp * 0.55, 0.08)
        if echo:
            place_beat(lead, dizi(midi_hz(midi), dur * 0.85, grace=g),
                       bar0 * 4 + b + 0.75, amp * 0.16, 0.35)


# Drop A
add_phrase(MEL_A, 4, 0.155)
add_phrase(MEL_A, 8, 0.150, echo=True)
add_phrase(MEL_A, 12, 0.162)
add_phrase(MEL_A[:24], 16, 0.150)  # 最后 2 小节留给 build

# Break：笛子只留动机前半，古筝 solo 在 24-27
add_phrase(MEL_A[:12], 20, 0.095, echo=True)
add_phrase(MEL_A[16:24], 22, 0.090, echo=True)

# Drop B
add_phrase(MEL_B, 28, 0.168, synth=True)
add_phrase(MEL_B, 32, 0.162, synth=True)
add_phrase(MEL_B, 36, 0.175, synth=True)
# 最后一遍：高八度叠奏，情绪拉满
add_phrase(MEL_B, 40, 0.155, synth=True)
for k, (b, d, m) in enumerate(MEL_B):
    place_beat(lead, synth_lead(midi_hz(m + 12), max(0.2, d * BEAT)), 40 * 4 + b, 0.045, -0.12)
    place_beat(lead, dizi(midi_hz(m + 12), max(0.2, d * BEAT)), 40 * 4 + b, 0.045, 0.12)

# Outro 不写旋律，留古筝 + pad；最后一小节收在 D

# ---------- 混音 ----------

for _name, _bus in (("drums", drums), ("bass", bass), ("music", music), ("lead", lead), ("fx", fx)):
    _rms = float(np.sqrt(np.mean((_bus.l.astype(np.float64) ** 2 + _bus.r.astype(np.float64) ** 2) * 0.5)))
    print(f"bus {_name:6s} rms={_rms:.3f}")

# 侧链：底鼓压住贝斯、古筝/琵琶和 pad
sc = sidechain_env(drums.n, sorted(set(kick_times)), depth=0.48, tau=0.075)
bass.l *= sc
bass.r *= sc
# 只压 music 的整体，保留一点自然起伏
music.l *= (1.0 - 0.28 * (1.0 - sc))
music.r *= (1.0 - 0.28 * (1.0 - sc))

# 混响：music 与 lead 各加一点空间，左右用不同脉冲
music.l = reverb(music.l, wet=0.16, seed=11)
music.r = reverb(music.r, wet=0.16, seed=12)
lead.l = reverb(lead.l, wet=0.20, seed=21)
lead.r = reverb(lead.r, wet=0.20, seed=22)
fx.l = reverb(fx.l, wet=0.12, seed=31)
fx.r = reverb(fx.r, wet=0.12, seed=32)

# 总线上再加一点短延迟，让笛子/古筝更宽
def stereo_delay(x, delay=0.28, fb=0.18, mix=0.12):
    d = int(delay * SR)
    y = x.copy()
    for k in range(1, 4):
        off = d * k
        if off >= len(x):
            break
        y[off:] += x[:-off] * (fb ** k) * mix
    return y


music.l = stereo_delay(music.l, 0.31, 0.12, 0.10)
music.r = stereo_delay(music.r, 0.37, 0.12, 0.10)
lead.l = stereo_delay(lead.l, 0.28, 0.20, 0.12)
lead.r = stereo_delay(lead.r, 0.34, 0.20, 0.12)

# 合并
L = drums.l + bass.l + music.l + lead.l + fx.l
R = drums.r + bass.r + music.r + lead.r + fx.r

# 去掉直流 / 超低频
sos_hp = signal.butter(2, 28 / (SR / 2), "high", output="sos")
L = signal.sosfilt(sos_hp, L)
R = signal.sosfilt(sos_hp, R)

# 把结尾混响尾巴折回开头，保证循环时空间不断
total_n = int(TOTAL * SR)
tail_n = int(TAIL * SR)
tail_n = min(tail_n, len(L) - total_n)
if tail_n > 0:
    L[:tail_n] += L[total_n:total_n + tail_n]
    R[:tail_n] += R[total_n:total_n + tail_n]
L = L[:total_n]
R = R[:total_n]

# 母带：软限幅 + 归一化
peak = max(np.max(np.abs(L)), np.max(np.abs(R)))
scale = 1.0 / peak if peak > 0 else 1.0
L = np.tanh(L * scale * 1.12)
R = np.tanh(R * scale * 1.12)
peak2 = max(np.max(np.abs(L)), np.max(np.abs(R)))
if peak2 > 0:
    L *= 0.92 / peak2
    R *= 0.92 / peak2

# 开头 15ms 淡入，避免循环点咔哒
n_fade = int(0.015 * SR)
L[:n_fade] *= np.linspace(0, 1, n_fade)
R[:n_fade] *= np.linspace(0, 1, n_fade)

pcm = np.stack([L, R], axis=1)
pcm = (np.clip(pcm, -1, 1) * 32767).astype("<i2")
with wave.open("/tmp/spring-edm.wav", "wb") as f:
    f.setnchannels(2)
    f.setsampwidth(2)
    f.setframerate(SR)
    f.writeframes(pcm.tobytes())

print(f"wrote /tmp/spring-edm.wav  {total_n / SR:.2f}s  peak={np.max(np.abs(pcm))/32767:.3f}")
