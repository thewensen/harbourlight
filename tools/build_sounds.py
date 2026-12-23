"""Cut the CC0 recordings listed below into one small file: audio/effects.mp3, with the place of each clip in audio/effects.json.

python3 tools/build_sounds.py <folder with the downloaded packs>      needs numpy and ffmpeg
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

RATE, GAP = 44100, 0.12
RUN, STEP = 'owl/running-shoes-2.wav', 'owl/step{}.wav'
SHOE = 'highpass=f=70,lowpass=f=6500'
# name: (file, start, length, filters) for each take. Every take ends up equally loud, so the game sets the balance.
CLIPS = {
    'step': [(STEP.format(1), 0.09, 0.26, SHOE), (STEP.format(2), 0.08, 0.26, SHOE), (STEP.format(3), 0.03, 0.26, SHOE), (STEP.format(4), 0.01, 0.26, SHOE)] + [(RUN, t, 0.27, SHOE) for t in (2.10, 2.93, 3.73, 4.13, 4.98, 5.39, 6.23, 7.87)],
    'thump': [('tool/Big_Thump.wav', 0.44, 0.42, 'highpass=f=60,lowpass=f=2600')],
    'scuff': [('owl/scrape1.wav', 0.0, 0.5, 'highpass=f=150,lowpass=f=5000')],
    'cloth': [('owl/320144__owlstorm__blanket-movement-6.wav', 0.2, 0.55, 'highpass=f=180,lowpass=f=7000'), ('owl/320142__owlstorm__blanket-movement-4.wav', 0.3, 0.6, 'highpass=f=180,lowpass=f=7000')],
    'hand': [('owl/shouldergrab.wav', 0.13, 0.22, 'highpass=f=90,lowpass=f=5000')],
    'fire': [('mech/Spring_Loaded_Plastic_2.wav', 0.1, 0.24, 'highpass=f=120,lowpass=f=5500')],
    'bite': [('tool/Good_Thunk.wav', 0.0, 0.4, 'highpass=f=90,lowpass=f=5000')],
    'let go': [('mech/Click_Button_4.wav', 0.0, 0.3, 'highpass=f=150,lowpass=f=5000')],
    'swish': [('woosh/' + n, 0.0, l, 'highpass=f=120,lowpass=f=6000') for n, l in (('Classic_Swish_1.wav', 0.36), ('Classic_Swish_3.wav', 0.42), ('Swish_2.wav', 0.42))],
    'splash': [('water/water_splash-04.flac', 0.0, 1.3, 'asetrate=48000*0.72,aresample=44100,lowpass=f=7000')],
    'note E4': [('piano/INSPiano_Vel02_E4_01.ogg', 0.0, 1.6, 'anull')], 'note B3': [('piano/INSPiano_Vel02_B3_01.ogg', 0.0, 1.6, 'anull')],
    'note G4': [('piano/INSPiano_Vel02_G4_01.ogg', 0.0, 1.6, 'anull')], 'note C5': [('piano/INSPiano_Vel02_C5_01.ogg', 0.0, 1.6, 'anull')], 'note E5': [('piano/INSPiano_Vel02_E5_01.ogg', 0.0, 1.6, 'anull')],
    'note G5': [('piano/INSPiano_Vel02_G5_01.ogg', 0.0, 1.6, 'anull')], 'note C6': [('piano/INSPiano_Vel02_C6_01.ogg', 0.0, 1.8, 'anull')],
}
# loops: the pieces are laid over each other end to end, and the last one over the first, so there is no seam
LOOPS = {
    'air': ([('fans/Air_Vent.wav', 14.0, 9.0, 'highpass=f=110')], 1.0),
    'reel': ([(f'mech/Cable_Coiler_{n}.wav', a, l, 'highpass=f=250,lowpass=f=5000') for n, a, l in ((2, 0.03, 0.72), (3, 0.05, 0.72), (4, 0.18, 1.0), (5, 0.03, 0.66))], 0.08),
    'park': ([('wind8/park_ambience_birds.wav', 140.0, 15.0, 'highpass=f=350,lowpass=f=9000')], 2.0),
    'street': ([('street/StreetAmbience__2_.ogg', 1.5, 13.0, 'highpass=f=110,lowpass=f=4000')], 2.0),
}


def load(folder, file, start, length, filters):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(folder / file), '-ac', '1', '-af', filters, '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, 'f4')[int(start * RATE):][:int(length * RATE)].copy()
    assert len(x) > 0.8 * length * RATE, f'{file} is too short'
    return x


def level(x, db, window=0.05):
    n = int(window * RATE); loud = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same').max())
    return x * min(10 ** (db / 20) / loud, 0.7 / abs(x).max())


def main(folder, out):
    parts, places, at = [], {}, 0.0
    def add(name, x, kind, length):
        nonlocal at
        places.setdefault(name, []).append([round(at, 4), round(length, 4)] + (['loop'] if kind == 'loop' else [])); parts.extend([x, np.zeros(int(GAP * RATE), 'f4')]); at += (len(x) + int(GAP * RATE)) / RATE
    for name, takes in CLIPS.items():
        for take in takes:
            x = load(folder, *take); a, b = int(0.001 * RATE), int(min(0.35, take[2] * 0.4) * RATE); x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.linspace(1, 0, b) ** 2; x = np.concatenate([np.zeros(int(0.012 * RATE), 'f4'), level(x, -18)]); add(name, x, 'clip', len(x) / RATE) # a moment's lead, as decoders disagree by a few ms on where an mp3 starts
    for name, (takes, lap) in LOOPS.items():
        n = int(lap * RATE); up = np.sin(np.linspace(0, np.pi / 2, n)); xs = [level(load(folder, *t), -20, 0.4) for t in takes]; ring = np.zeros(sum(len(x) - n for x in xs), 'f4'); p = 0
        for x in xs: x[:n] *= up; x[-n:] *= up[::-1]; np.add.at(ring, (p + np.arange(len(x))) % len(ring), x); p += len(x) - n
        edge = int(0.1 * RATE); add(name, np.concatenate([ring[-edge:], ring, ring[:edge]]), 'loop', len(ring) / RATE); places[name][-1][0] = round(places[name][-1][0] + 0.1, 4) # a margin on both sides, as mp3 shifts sound by a few ms
    x = np.concatenate(parts); out.mkdir(exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-b:a', '96k', '-map_metadata', '-1', str(out / 'effects.mp3')], input=x.astype('f4').tobytes(), check=True)
    (out / 'effects.json').write_text(json.dumps(places, separators=(',', ':')) + '\n'); print(f'{len(x) / RATE:.1f} s, {(out / "effects.mp3").stat().st_size // 1024} KB')


if __name__ == '__main__': main(Path(sys.argv[1]), Path(__file__).resolve().parent.parent / 'audio')
