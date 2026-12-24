"""Make the game's music: four original boom-bap beats, one audio/beat-N.mp3 each, with the place of every part in audio/beats.json.

python3 tools/build_music.py <folder with the downloaded recordings>      needs numpy, scipy and ffmpeg

The folder has one subfolder for each name in SETS below, plus drums (all microphones of Virtuosity Drums, side by side).

The tunes are written below as notes and played with CC0 recordings of real instruments (README, Credits); nothing comes from an existing
track. They are treated the way 1990s producers treated records: a phrase is "pressed" (played high and fast, then slowed down, with a
narrow range and a little crackle), cut into slices and rearranged, over swung drums from a jazz kit and a double bass, through a 12-bit sampler.
Each part is a four-bar loop that runs into itself, so src/music.js can bring parts in and out while the game is played.
"""
import json, re, subprocess, sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

RATE, OUT, PAD = 44100, 32000, 0.15
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else None
PARTS = ['chop', 'turn', 'bass', 'under', 'drums', 'top']  # 'under' is the bass line that goes with 'turn'
PITCH = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
# folder: (which files, what to add to 12 x octave + note to get the MIDI number, how a note ends in seconds)
SETS = {'piano': (r'vl2', 24, 0.16), 'vibes': (r'_v2_', 24, 0.5), 'fm': (r'vl2', 12, 0.2), 'sax': (r'', 24, 0.09), 'mute': (r'_v3_', 24, 0.09), 'horn': (r'', 24, 0.07), 'bone': (r'_v4_', 24, 0.07),
        'flute': (r'susvib', 24, 0.1), 'violins': (r'', 24, 0.12), 'celli': (r'', 24, 0.12), 'bass': (r'_fa', 12, 0.07)}
CENTS = {'pizz_c1_fa': 8, 'pizz_g1_fa': 17, 'pizz_d2_fa': 15, 'pizz_eb1_fa': -14, 'pizz_a2_fa': 5, 'pizz_f2_fa': 5, 'pizz_c3_fa': 9, 'pizz_e3_fa': 5, 'pizz_bb1_fa': -5}  # how far off some bass recordings are
rng = np.random.default_rng(1993)


@lru_cache(None)
def load(path):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').astype(float)
    a = np.abs(x); start = max(0, int(np.argmax(a > a.max() * 0.08)) - 60)  # from just before the sound begins
    return x[start:]


def band(x, lo=0, hi=0, order=2):
    if lo: x = sosfilt(butter(order, lo, 'high', fs=RATE, output='sos'), x)
    if hi: x = sosfilt(butter(order, hi, 'low', fs=RATE, output='sos'), x)
    return x

def shelf(x, f, db): return x + band(x, 0, f, 1) * (10 ** (db / 20) - 1)
def loop(fn, x): return fn(np.tile(x, 3))[len(x):2 * len(x)]  # run an effect so that the end leads back into the start
def rms(x): return np.sqrt(np.mean(x ** 2)) + 1e-9
def add(buf, x, at): np.add.at(buf, (int(round(at)) + np.arange(len(x))) % len(buf), x)
def drive(x, k): return np.tanh(x * k) / np.tanh(k)

def squash(x, thresh, ratio, attack=0.006, release=0.12):
    """A compressor, worked out every 32 samples."""
    n = 32; p = np.pad(np.abs(x), (0, -len(x) % n)).reshape(-1, n).max(1); a, r = np.exp(-n / RATE / attack), np.exp(-n / RATE / release); e, env = 0, np.empty(len(p))
    for i, v in enumerate(p): e = v + (e - v) * (a if v > e else r); env[i] = e
    g = np.minimum(1, (np.maximum(env, 1e-6) / thresh) ** (1 / ratio - 1)); return x * np.interp(np.arange(len(x)), np.arange(len(g)) * n + n / 2, g)

def sampler(x, bits=12, rate=26040):
    """An old sampler's sound: 26 kHz, 12 bits, and no smoothing between samples."""
    n = int(len(x) * rate / RATE); y = np.interp(np.arange(n) * RATE / rate, np.arange(len(x)), band(x, 0, 11000, 4)); q = 2 ** (bits - 1); y = np.round(np.clip(y, -1, 1) * q) / q
    return y[np.minimum((np.arange(len(x)) * rate / RATE).astype(int), n - 1)]

def room(x, time, wet, seed=7):
    r = np.random.default_rng(seed); n = int(time * RATE); ir = band(r.standard_normal(n) * np.exp(-np.arange(n) / n * 6), 250, 4500); ir /= np.sqrt((ir ** 2).sum()); return x + wet * fftconvolve(x, ir)[:len(x)]


@lru_cache(None)
def takes(name):
    want, shift, _ = SETS[name]; out = []
    for p in sorted((SRC / name).glob('*.wav')):
        if want in p.name:
            n, sharp, octave = re.findall(r'_([A-Ga-g])([#b]?)(-?\d)(?=[_.])', p.name)[0]; out.append((PITCH[n.lower()] + (sharp == '#') - (sharp == 'b') + 12 * int(octave) + shift + CENTS.get(p.stem, 0) / 100, p))
    return out

def note(name, midi, secs, vel=1.0):
    """One note from the nearest recording, moved to pitch."""
    root, path = min(takes(name), key=lambda t: abs(t[0] - midi)); x = load(path); step = 2 ** ((midi - root) / 12); end = SETS[name][2]; n = min(int((secs + end) * RATE), int((len(x) - 2) / step))
    y = np.interp(np.arange(n) * step, np.arange(len(x)), x); y /= np.abs(x[:RATE * 2]).max(); y = band(y, 0, 1500 + 9000 * vel ** 2) * vel
    hold = int(secs * RATE)
    if hold < n: y[hold:] *= np.linspace(1, 0, n - hold) ** 2
    return y


class Beat:
    def __init__(self, bpm, swing): self.bpm, self.swing = bpm, swing; self.six = 15 / bpm; self.length = int(round(64 * self.six * RATE))
    def at(self, step): return (step + (self.swing if int(step) % 2 and step == int(step) else 0)) * self.six * RATE

    def play(self, name, notes, swing=True, late=0.0, vel=0.8, loose=0.004):
        """notes: (step, length in steps, MIDI note or notes, optional volume)."""
        out = np.zeros(self.length)
        for step, long, keys, *v in notes:
            for i, k in enumerate(keys if isinstance(keys, (list, tuple)) else [keys]): add(out, note(name, k, long * self.six, (v[0] if v else vel) * rng.uniform(0.92, 1)), (self.at(step) if swing else step * self.six * RATE) + (late + i * 0.006 + rng.uniform(0, loose)) * RATE)
        return out

    def press(self, parts, down=3, lo=140, hi=6200, dirt=1.6, space=0.25):
        """Make a record of it: play every part `down` semitones high and that much faster, mix, then slow it down. parts: (instrument, notes, volume)."""
        fast = Beat(self.bpm * 2 ** (down / 12), 0); mix = np.zeros(fast.length)
        for name, notes, vol in parts: x = fast.play(name, [(s, l, [k + down for k in (ks if isinstance(ks, (list, tuple)) else [ks])], *v) for s, l, ks, *v in notes], swing=False); mix += x / rms(x) * vol
        t = np.arange(self.length) / self.length; wow = 0.0011 * RATE * np.sin(2 * np.pi * 6 * t); y = np.interp((t * fast.length + wow) % fast.length, np.arange(fast.length + 1), np.append(mix, mix[0]))  # a slightly off-centre hole
        def finish(z): z = room(z / (rms(z) * 5), 0.9, space); return drive(band(z + 1.3 * band(z, 1100), lo, hi), dirt)  # some presence, so it reads on a phone
        return loop(finish, y)

    def cut(self, rec, plan):
        """Rearrange a record. plan: (step, length, step on the record) for each slice; each new slice stops the last one, as on one sampler pad."""
        out = np.zeros(self.length); plan = sorted(plan)
        for i, (step, long, src) in enumerate(plan):
            a = self.at(step); b = min(self.at(step + long) if step + long < 64 else self.length, self.at(plan[i + 1][0]) if i + 1 < len(plan) else self.length); n = int(b - a); y = rec[(int(src * self.six * RATE) - 90 + np.arange(n)) % self.length].copy()
            y[:60] *= np.linspace(0, 1, 60); y[-350:] *= np.linspace(1, 0, 350); add(out, y, a - 90)
        return out

    def scratch(self, x, step, moves):
        """Rub a sound back and forth under the needle. moves: (length in steps, from, to) as places in the sound, in seconds."""
        out = np.zeros(self.length); t = self.at(step)
        for long, a, b in moves:
            n = int(long * self.six * RATE); k = np.linspace(0, 1, n); pos = a + (b - a) * (0.5 - 0.5 * np.cos(np.pi * k)); y = np.interp(pos * RATE, np.arange(len(x)), x); w = min(200, n // 4); y[:w] *= np.linspace(0, 1, w); y[-w:] *= np.linspace(1, 0, w); add(out, y, t); t += n
        return band(out, 250, 6500)

    def drums(self, bars, kit):
        """bars: four of {k, s, g, h, o, r}: steps for kick, snare, ghost notes, closed hat, open hat and rim."""
        d = lambda mic, what: load(SRC / 'drums' / f'{mic}_{what}.flac'); out = {k: np.zeros(self.length) for k in 'ksh'}
        def hit(bus, layers, step, vol, late=0.0, tune=0.0, secs=0.6):
            for mic, what, gain in layers:
                x = d(mic, what); x = x / np.abs(x).max(); s = 2 ** (tune / 12); n = min(int(secs * RATE), int((len(x) - 2) / s)); y = np.interp(np.arange(n) * s, np.arange(len(x)), x); y *= np.minimum(1, np.linspace(6, 0, n)); add(out[bus], y * gain * vol, self.at(step) + late * RATE)
        for b, bar in enumerate(bars):
            q = b * 16
            for s in bar.get('k', []): hit('k', [('kickmic', f'kick_snoff_vl4_rr{b + 1}', 1), ('lofi', f'kick_snoff_vl4_rr{b + 1}', 0.4), ('room', f'kick_snoff_vl4_rr{b + 1}', 0.2)], q + s, 1 if s % 8 == 0 else 0.84, tune=kit['kick'], secs=0.42)
            for s in bar.get('s', []): hit('s', [('lofi', f'snare_{kit["snare"]}', 0.75), ('oh', 'snare_center_vl34', 0.45), ('room', 'snare_center_vl32', kit['room'])], q + s, 1 if s in (4, 12) else 0.62, late=0.007, tune=kit['tune'], secs=kit['tail'])
            for s in bar.get('g', []): hit('s', [('lofi', 'snare_center_vl24', 0.6), ('oh', 'snare_center_vl24', 0.4)], q + s, rng.uniform(0.13, 0.2), late=rng.uniform(0, 0.01), tune=kit['tune'], secs=0.18)
            for s in bar.get('h', range(0, 16, 2)): hit('h', [('lofi', f'hh_closed_vl{4 if s % 4 == 0 else 3}_rr{1 + (s // 2 + b) % 3}', 0.7), ('oh', f'hh_closed_vl{4 if s % 4 == 0 else 3}_rr{1 + (s // 2 + b) % 3}', 0.5)], q + s, (0.95 if s % 4 == 0 else 0.7 if s % 2 == 0 else 0.42) * rng.uniform(0.86, 1), late=rng.uniform(-0.002, 0.005), secs=0.2)
            for s in bar.get('o', []): hit('h', [('lofi', f'hh_half_vl4_rr{1 + b % 3}', 0.6), ('oh', f'hh_half_vl4_rr{1 + b % 3}', 0.5)], q + s, 0.8, secs=0.34)
        k = loop(lambda z: drive(shelf(band(z, 45, 6500), 95, 1) + 0.5 * band(z, 1200, 6000), 2.0), out['k'] / np.abs(out['k']).max()); s = out['s'] / np.abs(out['s']).max(); h = loop(lambda z: band(z, 900, 10500), out['h'] / np.abs(out['h']).max())
        x = 0.78 * k + 1.05 * s + 1.5 * kit['hats'] * h; x = loop(lambda z: squash(sampler(z * 0.6), 0.3, 3.2), x); return loop(lambda z: drive(z / np.abs(z).max(), 1.8), x)

    def low(self, notes, name='bass', hi=1100):
        x = self.play(name, notes, late=0.004, vel=0.9); return loop(lambda z: shelf(drive(squash(band(z / np.abs(z).max(), 38, hi, 2), 0.25, 4, 0.004, 0.2) * 2.4, 1.5), 110, 2), x)


def crackle(n, seed):
    """A little surface noise. It is made here: no free recording of it was found."""
    r = np.random.default_rng(seed); x = np.zeros(n); at = r.integers(0, n, int(n / RATE * 9)); x[at] = r.exponential(0.3, len(at)) * r.choice([-1, 1], len(at)); return loop(lambda z: band(z, 900, 7000, 1), x) * 0.5 + loop(lambda z: band(z, 300, 5000, 1), r.standard_normal(n)) * 0.0022


# ---------- the four beats ----------

def corner():
    """D minor, 92 a minute: an old upright piano, a muted trumpet and a scratched horn."""
    b = Beat(92, 0.2)
    lh = [(0, 14, [38, 45], .7), (16, 14, [34, 41], .7), (32, 14, [31, 43], .7), (48, 8, [33, 45], .7), (56, 8, [33, 43], .7)]
    rh = [(0, 6, [60, 64, 65], .8), (6, 2, 69, .85), (8, 3, 67, .75), (11, 5, 64, .7), (16, 6, [57, 62, 65], .8), (22, 2, 72, .85), (24, 3, 69, .75), (27, 5, 65, .7),
          (32, 6, [58, 62, 65], .8), (38, 2, 70, .85), (40, 3, 69, .75), (43, 5, 62, .7), (48, 6, [55, 61, 65], .8), (54, 2, 70, .9), (56, 4, [61, 67], .75), (60, 4, 64, .7)]
    rec = b.press([('piano', lh, 0.8), ('piano', rh, 1)])
    chop = b.cut(rec, [(0, 6, 0), (6, 4, 6), (10, 3, 0), (13, 3, 11), (16, 6, 16), (22, 4, 22), (26, 6, 26), (32, 6, 32), (38, 4, 38), (42, 3, 32), (45, 3, 43), (48, 6, 48), (54, 4, 54), (58, 2, 54), (60, 4, 60)])
    turn = b.cut(rec, [(0, 3, 32), (3, 3, 32), (6, 10, 38), (16, 3, 16), (19, 3, 16), (22, 10, 22), (32, 3, 32), (35, 3, 32), (38, 6, 38), (44, 4, 6), (48, 8, 48), (56, 2, 56), (58, 2, 56), (60, 4, 56)])
    bass = b.low([(0, 5, 38), (6, 1.5, 38, .7), (10, 4, 41), (14, 2, 36, .8), (16, 5, 34), (22, 1.5, 34, .7), (26, 4, 41), (30, 2, 33, .8), (32, 5, 31), (38, 1.5, 31, .7), (42, 4, 38), (46, 2, 32, .8), (48, 5, 33), (54, 2, 33, .8), (58, 3, 40), (61, 3, 37, .8)])
    under = b.low([(0, 3, 31), (3, 3, 31, .8), (6, 3, 38), (10, 4, 34, .85), (14, 2, 33, .8), (16, 3, 34), (19, 3, 34, .8), (22, 3, 41), (26, 4, 38, .85), (30, 2, 33, .8), (32, 3, 31), (35, 3, 31, .8), (38, 3, 38), (42, 4, 34, .85), (46, 2, 32, .8), (48, 5, 33), (54, 2, 40, .8), (58, 3, 33), (61, 3, 37, .8)])
    drums = b.drums([{'k': [0, 7, 10], 's': [4, 12], 'g': [9, 15]}, {'k': [0, 3, 10], 's': [4, 12], 'g': [7], 'o': [14], 'h': [0, 2, 4, 6, 8, 10, 12]}, {'k': [0, 7, 10], 's': [4, 12], 'g': [9, 15]}, {'k': [0, 2, 8, 11], 's': [4, 12, 15], 'g': [7, 14], 'h': [0, 2, 4, 6, 8, 10, 12, 13]}], {'kick': -2, 'snare': 'rimshot_vl12', 'tune': -1, 'room': 0.3, 'tail': 0.3, 'hats': 0.34})
    line = b.play('mute', [(4, 2, 69), (6, 5, 74), (12, 2, 72), (14, 5, 69), (24, 2, 65), (26, 6, 67), (36, 2, 69), (38, 5, 74), (44, 2, 77), (46, 6, 76)], vel=0.75)
    stab = sum(np.pad(note('horn', k, 0.7, 0.95), (0, RATE * 2))[:RATE * 2] for k in (62, 65, 69)); s = b.scratch(stab, 56, [(1, 0, .22), (1, .22, 0), (1, 0, .22), (.5, .22, .05), (.5, .05, .22), (1, .22, 0), (3, 0, .5)])
    return b, chop, turn, bass, under, drums, press_top(b, line, 0.3) + 0.55 * s / np.abs(s).max()

def rooftops():
    """G minor, 87 a minute: vibraphone, with a flute above it."""
    b = Beat(87, 0.24)
    v = [(0, 8, [58, 62, 65, 69], .75), (6, 2, 74, .8), (8, 4, 72, .75), (12, 4, 69, .7), (16, 8, [58, 60, 64, 69], .75), (22, 2, 74, .8), (24, 4, 72, .75), (28, 4, 67, .7),
         (32, 8, [57, 60, 64, 67], .75), (38, 2, 72, .8), (40, 4, 69, .75), (44, 4, 67, .7), (48, 8, [54, 60, 65, 69], .75), (54, 2, 75, .8), (56, 4, 72, .75), (60, 4, 66, .75)]
    left = [(0, 15, [43, 50], .6), (16, 15, [36, 48], .6), (32, 15, [41, 48], .6), (48, 15, [38, 50], .6)]
    rec = b.press([('vibes', v, 1), ('piano', left, 0.4)], down=2, hi=6000, dirt=1.4, space=0.35)
    chop = b.cut(rec, [(0, 6, 0), (6, 5, 6), (11, 5, 0), (16, 6, 16), (22, 10, 22), (32, 6, 32), (38, 5, 38), (43, 5, 32), (48, 6, 48), (54, 6, 54), (60, 2, 60), (62, 2, 60)])
    turn = b.cut(rec, [(0, 4, 32), (4, 4, 32), (8, 8, 40), (16, 4, 48), (20, 4, 48), (24, 8, 56), (32, 4, 0), (36, 4, 0), (40, 8, 8), (48, 6, 16), (54, 6, 22), (60, 4, 60)])
    bass = b.low([(0, 4, 31), (5, 1, 31, .6), (6, 3, 38), (10, 4, 41, .85), (14, 2, 38, .8), (16, 4, 36), (21, 1, 36, .6), (22, 3, 43), (26, 3, 40, .85), (30, 2, 34, .8), (32, 4, 29), (37, 1, 29, .6), (38, 3, 36), (42, 4, 40, .85), (46, 2, 39, .8), (48, 4, 38), (54, 3, 38), (58, 3, 42, .85), (61, 3, 33, .8)])
    under = b.low([(0, 4, 29), (4, 3, 29, .8), (8, 4, 36), (12, 4, 40, .8), (16, 4, 38), (20, 3, 38, .8), (24, 4, 42, .85), (28, 4, 33, .8), (32, 4, 31), (36, 3, 31, .8), (40, 4, 38), (44, 4, 41, .8), (48, 4, 36), (54, 3, 43), (58, 2, 40, .85), (60, 4, 38, .8)])
    drums = b.drums([{'k': [0, 5, 10], 's': [4, 12], 'g': [7, 9]}, {'k': [0, 10, 11], 's': [4, 12], 'g': [15], 'h': [0, 2, 4, 6, 7, 8, 10, 12, 14]}, {'k': [0, 5, 10], 's': [4, 12], 'g': [7, 9]}, {'k': [0, 7, 10], 's': [4, 12], 'g': [9, 15], 'o': [14], 'h': [0, 2, 4, 6, 8, 10, 12]}], {'kick': -3, 'snare': 'center_vl34', 'tune': 0, 'room': 0.45, 'tail': 0.32, 'hats': 0.32})
    line = b.play('flute', [(2, 2, 74), (4, 6, 77), (11, 1, 76), (12, 7, 74), (34, 2, 72), (36, 5, 76), (42, 2, 74), (44, 8, 69), (56, 2, 66), (58, 2, 69), (60, 4, 72)], vel=0.8)
    return b, chop, turn, bass, under, drums, press_top(b, line, 0.4)

def nightbus():
    """B flat, 95 a minute: electric piano and a tenor saxophone."""
    b = Beat(95, 0.18)
    k = [(0, 7, [55, 58, 62, 65], .75), (7, 3, [57, 60, 63, 67], .7), (10, 6, [58, 62, 65, 69], .75), (16, 7, [53, 57, 60, 64], .75), (23, 3, 69, .7), (26, 6, [57, 60, 65], .7),
         (32, 7, [55, 58, 62, 63], .75), (39, 3, 70, .75), (42, 6, [58, 62, 67], .7), (48, 7, [55, 57, 63, 67], .75), (55, 3, 69, .7), (58, 6, [55, 60, 63], .7)]
    left = [(0, 15, 39, .7), (16, 15, 38, .7), (32, 15, 36, .7), (48, 15, 41, .7)]
    rec = b.press([('fm', k, 1), ('fm', left, 0.5), ('violins', [(0, 15, [70, 74], .5), (16, 15, [69, 72], .5), (32, 15, [67, 70], .5), (48, 15, [67, 75], .5)], 0.28)], down=3, hi=4300, dirt=1.7, space=0.3)
    chop = b.cut(rec, [(0, 7, 0), (7, 3, 7), (10, 6, 10), (16, 7, 16), (23, 3, 23), (26, 3, 26), (29, 3, 26), (32, 7, 32), (39, 3, 39), (42, 6, 42), (48, 7, 48), (55, 3, 55), (58, 3, 48), (61, 3, 58)])
    turn = b.cut(rec, [(0, 3, 48), (3, 3, 48), (6, 10, 50), (16, 3, 32), (19, 3, 32), (22, 10, 38), (32, 3, 16), (35, 3, 16), (38, 10, 22), (48, 7, 32), (55, 3, 39), (58, 6, 58)])
    bass = b.low([(0, 3, 39), (3, 2, 39, .75), (7, 2, 46), (10, 4, 43, .85), (14, 2, 39, .8), (16, 3, 38), (19, 2, 38, .75), (23, 2, 45), (26, 4, 41, .85), (30, 2, 37, .8), (32, 3, 36), (35, 2, 36, .75), (39, 2, 43), (42, 4, 39, .85), (46, 2, 36, .8), (48, 3, 41), (51, 2, 41, .75), (55, 2, 36), (58, 3, 33, .85), (61, 3, 34, .8)])
    under = b.low([(0, 3, 41), (3, 3, 41, .8), (7, 3, 36), (10, 4, 39, .85), (14, 2, 37, .8), (16, 3, 36), (19, 3, 36, .8), (23, 3, 43), (26, 4, 39, .85), (30, 2, 37, .8), (32, 3, 38), (35, 3, 38, .8), (39, 3, 45), (42, 4, 41, .85), (46, 2, 37, .8), (48, 5, 36), (55, 2, 43), (58, 3, 41, .85), (61, 3, 40, .8)])
    drums = b.drums([{'k': [0, 3, 7, 10], 's': [4, 12], 'g': [15]}, {'k': [0, 8, 11], 's': [4, 12], 'g': [7], 'o': [6], 'h': [0, 2, 4, 8, 10, 12, 14]}, {'k': [0, 3, 7, 10], 's': [4, 12], 'g': [15]}, {'k': [0, 8, 10], 's': [4, 12, 14], 'g': [7, 15], 'h': [0, 2, 4, 6, 8, 9, 10, 12]}], {'kick': -1, 'snare': 'center_vl33', 'tune': 1, 'room': 0.35, 'tail': 0.28, 'hats': 0.38})
    line = b.play('sax', [(3, 1, 62), (4, 2, 65), (6, 5, 67), (12, 1, 65), (13, 6, 62), (35, 1, 62), (36, 2, 63), (38, 5, 67), (44, 2, 70), (46, 3, 69), (50, 2, 67), (52, 6, 63)], vel=0.8)
    return b, chop, turn, bass, under, drums, press_top(b, line, 0.35)

def underpass():
    """C minor, 89 a minute, the hard one: a low piano figure, strings and horn stabs."""
    b = Beat(89, 0.16)
    p = [(0, 3, [48, 55, 63], .9), (3, 3, 62, .8), (6, 4, 63, .85), (10, 6, 55, .8), (16, 3, [48, 55, 63], .9), (19, 3, 62, .8), (22, 4, 60, .85), (26, 6, 56, .8), (32, 3, [44, 56, 63], .9), (35, 3, 62, .8), (38, 4, 63, .85), (42, 6, 60, .8), (48, 3, [43, 55, 62], .9), (51, 3, 60, .8), (54, 4, 59, .85), (58, 6, 56, .8)]
    strings = [(0, 14, [72, 75], .6), (16, 14, [72, 74], .6), (32, 14, [72, 75], .6), (48, 14, [71, 74], .6)]
    rec = b.press([('piano', p, 1), ('violins', strings, 0.4), ('celli', [(0, 14, 48, .7), (16, 14, 48, .7), (32, 14, 44, .7), (48, 14, 43, .7)], 0.35)], down=4, hi=4200, dirt=2.1, space=0.3)
    chop = b.cut(rec, [(0, 3, 0), (3, 3, 3), (6, 4, 6), (10, 3, 0), (13, 3, 10), (16, 3, 16), (19, 3, 19), (22, 10, 22), (32, 3, 32), (35, 3, 35), (38, 4, 38), (42, 3, 32), (45, 3, 42), (48, 3, 48), (51, 3, 51), (54, 6, 54), (60, 4, 48)])
    turn = b.cut(rec, [(0, 2, 32), (2, 2, 32), (4, 12, 32), (16, 2, 48), (18, 2, 48), (20, 12, 48), (32, 2, 32), (34, 2, 32), (36, 12, 36), (48, 8, 48), (56, 2, 54), (58, 2, 54), (60, 4, 54)])
    bass = b.low([(0, 5, 36), (6, 3, 36, .8), (10, 2, 39, .85), (13, 3, 34, .8), (16, 5, 36), (22, 3, 36, .8), (26, 4, 31, .85), (30, 2, 34, .7), (32, 5, 32), (38, 3, 32, .8), (42, 4, 39, .85), (48, 5, 31), (54, 3, 31, .8), (58, 2, 35, .85), (60, 4, 38, .8)], hi=950)
    under = b.low([(0, 2, 32), (2, 2, 32, .8), (6, 3, 39), (10, 4, 32, .85), (16, 2, 31), (18, 2, 31, .8), (22, 3, 38), (26, 4, 31, .85), (32, 2, 32), (34, 2, 32, .8), (38, 3, 39), (42, 4, 32, .85), (48, 5, 31), (56, 2, 35, .85), (60, 4, 38, .8)], hi=950)
    drums = b.drums([{'k': [0, 6, 10], 's': [4, 12], 'g': [15]}, {'k': [0, 1, 10], 's': [4, 12], 'g': [7, 9]}, {'k': [0, 6, 10], 's': [4, 12], 'g': [15]}, {'k': [0, 6, 7, 10], 's': [4, 12], 'g': [9], 'h': [0, 2, 4, 6, 8, 10, 12], 'o': [14]}], {'kick': -3.5, 'snare': 'rimshot_vl11', 'tune': -2, 'room': 0.4, 'tail': 0.36, 'hats': 0.3})
    low, high = [], []
    for s, l, v in ((6, 2, .9), (10, 1.2, .8), (38, 2, .9), (42, 1.2, .8), (44, 3, .9)): high += [(s, l, [60, 63, 67] if s < 40 else [60, 63, 68], v)]; low += [(s, l, [48, 55], v)]
    x = b.play('horn', high) + 0.7 * b.play('bone', low); st = sum(np.pad(note('bone', k, 0.8, 0.95), (0, RATE * 2))[:RATE * 2] for k in (55, 60, 63)); s = b.scratch(st, 26, [(1, 0, .2), (.5, .2, .02), (.5, .02, .2), (1, .2, 0), (1, 0, .25), (2, .25, 0)])
    return b, chop, turn, bass, under, drums, press_top(b, x, 0.35) + 0.45 * s / np.abs(s).max()

def press_top(b, x, space): return loop(lambda z: drive(sampler(band(room(z / np.abs(z).max(), 1.1, space), 220, 5600)), 1.5), x)

LEVEL = {'chop': -17.5, 'turn': -17.5, 'bass': -18.0, 'under': -18.0, 'drums': -16.5, 'top': -22.0}  # how loud each part is, in dB; the game sets the balance from here


def main():
    out = Path(__file__).parent.parent / 'audio'; places = []
    for i, make in enumerate((corner, rooftops, nightbus, underpass)):
        b, *parts = make(); noise = crackle(b.length, i); row, sound, at = {}, [], 0.0
        for name, x in zip(PARTS, parts):
            x = x / rms(x) * 10 ** (LEVEL[name] / 20)
            if name in ('chop', 'turn'): x = x + noise * 0.16
            x = np.tanh(x * 1.02) * 0.95; p = int(PAD * RATE); y = np.concatenate([x[-p:], x, x[:p]]); sound.append(y); row[name] = round(at + PAD, 5); at += len(y) / RATE
            print(f'{make.__name__:10s} {name:6s} peak {np.abs(x).max():.2f}  {20 * np.log10(rms(x)):.1f} dB')
        file = out / f'beat-{i + 1}.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-ar', str(OUT), '-c:a', 'libmp3lame', '-b:a', '96k', str(file)], input=np.concatenate(sound).astype('f4').tobytes(), check=True)
        places.append({'name': make.__name__, 'bar': round(b.length / 4 / RATE, 6), 'parts': row}); print(f'  {file.name}: {file.stat().st_size / 1024:.0f} KB, {at:.1f} s')
    (out / 'beats.json').write_text(json.dumps(places))


if __name__ == '__main__': main()
