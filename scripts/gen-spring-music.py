#!/usr/bin/env python3
"""生成一首可选的春节主题原创背景音乐（本项目原创，MIT，可商用，无需署名）。

应用当前内置的是《Chinese New Year》（Geoff Harvey / Purple Planet Music，CC BY 4.0，
见 AUDIO-LICENSES.md）；此脚本保留作为不依赖第三方音频授权的离线替代方案。

D 宫五声音阶（D E F# A B），100 BPM，16 小节循环：
古筝式拨弦旋律 + 低音 + 和弦拨奏 + 锣鼓 / 木鱼 / 铃。
运行后生成 spring-festival.wav，再用 afconvert 转成 m4a。
"""
import math
import wave

import numpy as np

SR = 44100
BPM = 100
BEAT = 60.0 / BPM
BARS = 16
TOTAL_BEATS = BARS * 4
TAIL = 2.2

rng = np.random.default_rng(20260217)


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pan_gains(pan):
    a = (pan + 1) * math.pi / 4
    return math.cos(a), math.sin(a)


class Mix:
    def __init__(self, seconds):
        n = int(seconds * SR) + SR
        self.n = n
        self.l = np.zeros(n)
        self.r = np.zeros(n)

    def add(self, sig, t0, amp=1.0, pan=0.0):
        i = int(round(t0 * SR))
        if i >= self.n:
            return
        n = min(len(sig), self.n - i)
        if n <= 0:
            return
        gl, gr = pan_gains(pan)
        self.l[i:i + n] += sig[:n] * amp * gl
        self.r[i:i + n] += sig[:n] * amp * gr


def pluck(freq, dur, decay=4.0, bright=1.0, detune=0.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 260)) * np.exp(-t * decay)
    sig = np.zeros(n)
    # 古筝式泛音列：基音强、高次泛音快速衰减
    for h, a in enumerate([1.0, 0.52, 0.3, 0.16, 0.09]):
        sig += a * np.sin(2 * math.pi * freq * (h + 1) * t + h * 0.7) * np.exp(-t * decay * (0.35 * h))
    if detune:
        sig += 0.25 * np.sin(2 * math.pi * freq * (1 + detune) * t) * np.exp(-t * decay)
    # 拨弦瞬间的指甲/木头质感
    sig += bright * 0.05 * rng.standard_normal(n) * np.exp(-t * 90)
    return sig * env


def bass(freq, dur, amp=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 180)) * np.exp(-t * 1.6)
    sig = np.sin(2 * math.pi * freq * t) + 0.35 * np.sin(2 * math.pi * freq * 2 * t)
    return sig * env * amp


def kick():
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    f = 46 + 95 * np.exp(-t * 24)
    phase = 2 * math.pi * np.cumsum(f) / SR
    env = np.exp(-t * 9)
    click = rng.standard_normal(n) * np.exp(-t * 120) * 0.08
    return (np.sin(phase) + click) * env


def woodblock(freq=920):
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    env = np.exp(-t * 42)
    return (np.sin(2 * math.pi * freq * t) + 0.45 * np.sin(2 * math.pi * freq * 1.47 * t)) * env


def hat():
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    # 简易高通：一阶差分
    noise = np.diff(np.concatenate([[0.0], noise]))
    return noise * np.exp(-t * 70)


def gong(freq=98):
    n = int(2.6 * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 30)) * np.exp(-t * 1.25)
    sig = np.zeros(n)
    for ratio, amp, d in [(1.0, 1.0, 1.0), (1.47, 0.55, 1.3), (2.09, 0.35, 1.6),
                          (2.63, 0.22, 2.0), (3.16, 0.14, 2.3)]:
        sig += amp * np.sin(2 * math.pi * freq * ratio * t + ratio) * np.exp(-t * d)
    sig += 0.12 * rng.standard_normal(n) * np.exp(-t * 5)
    return sig * env


def bell(freq=1174, dur=1.8):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.exp(-t * 2.2)
    sig = (np.sin(2 * math.pi * freq * t) +
           0.4 * np.sin(2 * math.pi * freq * 2.76 * t) * np.exp(-t * 3.5) +
           0.2 * np.sin(2 * math.pi * freq * 5.4 * t) * np.exp(-t * 5))
    return sig * env


def add_note(mix, beat, dur_beats, midi, amp=0.2, pan=0.0, decay=4.0):
    mix.add(pluck(midi_hz(midi), max(0.3, dur_beats * BEAT + 0.55), decay), beat * BEAT, amp, pan)


# ---------- 编曲 ----------

mix = Mix(TOTAL_BEATS * BEAT + TAIL)

# 旋律：D 宫五声，16 小节
melody = [
    # 第 1 小节
    (0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 1.0, 78), (2.0, 0.5, 81), (2.5, 0.5, 78), (3.0, 1.0, 76),
    # 第 2 小节
    (4.0, 0.5, 74), (4.5, 0.5, 71), (5.0, 1.0, 69), (6.0, 0.5, 71), (6.5, 0.5, 74), (7.0, 1.0, 76),
    # 第 3 小节
    (8.0, 0.5, 78), (8.5, 0.5, 76), (9.0, 1.0, 74), (10.0, 0.5, 69), (10.5, 0.5, 71), (11.0, 1.0, 74),
    # 第 4 小节
    (12.0, 1.0, 76), (13.0, 0.5, 74), (13.5, 0.5, 71), (14.0, 2.0, 69),
    # 第 5 小节
    (16.0, 0.5, 74), (16.5, 0.5, 76), (17.0, 1.0, 78), (18.0, 0.5, 81), (18.5, 0.5, 78), (19.0, 1.0, 76),
    # 第 6 小节
    (20.0, 0.5, 78), (20.5, 0.5, 76), (21.0, 1.0, 74), (22.0, 0.5, 71), (22.5, 0.5, 74), (23.0, 1.0, 76),
    # 第 7 小节
    (24.0, 0.5, 74), (24.5, 0.5, 71), (25.0, 1.0, 69), (26.0, 0.5, 71), (26.5, 0.5, 74), (27.0, 1.0, 78),
    # 第 8 小节
    (28.0, 1.0, 76), (29.0, 1.0, 74), (30.0, 2.0, 74),
    # 第 9-16 小节：高八度重复，情绪更热烈
    (32.0, 0.5, 86), (32.5, 0.5, 88), (33.0, 1.0, 90), (34.0, 0.5, 93), (34.5, 0.5, 90), (35.0, 1.0, 88),
    (36.0, 0.5, 86), (36.5, 0.5, 83), (37.0, 1.0, 81), (38.0, 0.5, 83), (38.5, 0.5, 86), (39.0, 1.0, 88),
    (40.0, 0.5, 90), (40.5, 0.5, 88), (41.0, 1.0, 86), (42.0, 0.5, 81), (42.5, 0.5, 83), (43.0, 1.0, 86),
    (44.0, 1.0, 88), (45.0, 1.0, 86), (46.0, 2.0, 81),
    (48.0, 0.5, 86), (48.5, 0.5, 88), (49.0, 1.0, 90), (50.0, 1.0, 93), (51.0, 1.0, 90),
    (52.0, 0.5, 90), (52.5, 0.5, 88), (53.0, 1.0, 86), (54.0, 1.0, 83), (55.0, 1.0, 86),
    (56.0, 0.5, 86), (56.5, 0.5, 83), (57.0, 1.0, 81), (58.0, 0.5, 83), (58.5, 0.5, 86), (59.0, 1.0, 90),
    (60.0, 1.0, 88), (61.0, 1.0, 86), (62.0, 2.0, 86),
]

for i, (b, d, m) in enumerate(melody):
    pan = 0.18 * math.sin(i * 0.55)
    add_note(mix, b, d, m, amp=0.17, pan=pan, decay=3.6)
    # 低八度轻轻加厚，后半段更明显
    if b >= 32:
        add_note(mix, b, d, m - 12, amp=0.055, pan=-pan * 0.4, decay=3.0)

# 低音与和弦：D / A / Bm / G 循环
roots = [38, 45, 47, 43, 38, 45, 43, 38] * 2
chords = {
    38: [62, 66, 69],
    45: [57, 62, 64],
    47: [59, 62, 66],
    43: [55, 59, 62],
}
for bar in range(BARS):
    b0 = bar * 4
    root = roots[bar]
    mix.add(bass(midi_hz(root), 2.0), b0 * BEAT, 0.23)
    mix.add(bass(midi_hz(root), 2.0), (b0 + 2) * BEAT, 0.16)
    for beat_off in (1.0, 3.0):
        for k, m in enumerate(chords[root]):
            mix.add(
                pluck(midi_hz(m), 1.1, decay=5.2, bright=0.4),
                (b0 + beat_off + k * 0.035) * BEAT,
                0.05,
                pan=(-0.25 + k * 0.25),
            )

# 打击乐
for bar in range(BARS):
    b0 = bar * 4
    for off in (0, 2):
        mix.add(kick(), (b0 + off) * BEAT, 0.30, 0.02)
    for off in (1.5, 3.5):
        mix.add(woodblock(980 if bar % 2 == 0 else 820), (b0 + off) * BEAT, 0.085, -0.22)
    for off in np.arange(0, 4, 0.5):
        accent = 0.10 if abs(off % 1) < 1e-6 else 0.06
        mix.add(hat(), (b0 + off) * BEAT, accent, 0.28)
    if bar in (0, 4, 8, 12):
        mix.add(gong(92 if bar != 8 else 110), b0 * BEAT, 0.13, 0.0)
    if bar in (3, 7, 11):
        mix.add(bell(midi_hz(86), 1.9), (b0 + 3.4) * BEAT, 0.075, 0.3)
    if bar == 15:
        mix.add(bell(midi_hz(86), 2.4), (b0 + 3.0) * BEAT, 0.09, 0.25)

# ---------- 简易混响 ----------
def reverb(x, decay=0.75, mix=0.18):
    n_imp = int(decay * SR)
    t = np.arange(n_imp) / SR
    imp = rng.standard_normal(n_imp) * np.exp(-t * 5.5)
    imp[0] = 0
    imp /= np.max(np.abs(imp)) or 1
    n = len(x) + len(imp) - 1
    nfft = 1 << (n - 1).bit_length()
    wet = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(imp, nfft), nfft)[:len(x)]
    wet /= (np.max(np.abs(wet)) or 1)
    wet *= np.max(np.abs(x)) or 1
    return x * (1 - mix) + wet * mix


mix.l = reverb(mix.l)
mix.r = reverb(mix.r)

# 归一化并软限幅
peak = max(np.max(np.abs(mix.l)), np.max(np.abs(mix.r)))
scale = 0.86 / peak if peak > 0 else 1
mix.l = np.tanh(mix.l * scale * 1.15) * 0.9
mix.r = np.tanh(mix.r * scale * 1.15) * 0.9

# 去掉开头过冲、结尾保留自然衰减
fade_in = int(0.03 * SR)
mix.l[:fade_in] *= np.linspace(0, 1, fade_in)
mix.r[:fade_in] *= np.linspace(0, 1, fade_in)
total = int((TOTAL_BEATS * BEAT + TAIL) * SR)
mix.l = mix.l[:total]
mix.r = mix.r[:total]

pcm = np.stack([mix.l, mix.r], axis=1)
pcm = (np.clip(pcm, -1, 1) * 32767).astype("<i2")

with wave.open("/tmp/spring-festival.wav", "wb") as f:
    f.setnchannels(2)
    f.setsampwidth(2)
    f.setframerate(SR)
    f.writeframes(pcm.tobytes())

print(f"wrote /tmp/spring-festival.wav  {total / SR:.2f}s")
