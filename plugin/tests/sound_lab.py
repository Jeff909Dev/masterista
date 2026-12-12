"""Reproduce the two-mix comparison after building the binaries in docs/sound.md.

Each --mix is NAME=PATH: the name labels the tables and the matched folder, the path is the mix to master.
"""
import argparse
import csv
import io
import re
import statistics
import subprocess
import wave
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_LAB = ROOT / "plugin/build/sound-lab"
NEW = ROOT / "plugin/build/tests/MasteristaTests"
GOALS = ("tech-house/dynamic-open", "house/balanced", "tech-house/loud-tight", "streaming/balanced")


def output(*args):
    return subprocess.check_output(args, text=True)


def true_peak(wav):
    with wave.open(str(wav), "rb") as reader:
        rate = reader.getframerate()
    # Float throughout so the independent reconstruction can measure peaks above full scale.
    args = ["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", wav, "-af",
            f"aresample={8 * rate}:osf=fltp:filter_size=128,astats=measure_perchannel=none:measure_overall=Peak_level",
            "-c:a", "pcm_f32le", "-f", "null", "-"]
    log = subprocess.run(args, check=True, stderr=subprocess.PIPE, text=True).stderr
    return float(re.findall(r"Peak level dB: ([-.\d]+)", log)[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true", help="master every mix before measuring")
    parser.add_argument("--club-only", action="store_true", help="skip the streaming control")
    parser.add_argument("--integrated", action="store_true", help="also write a comparison matched by integrated LUFS")
    parser.add_argument("--details-only", action="store_true",
                        help="measure kick, body and bright windows on existing ST pairs (NumPy and SciPy)")
    parser.add_argument("--mix", action="append", required=True, metavar="NAME=PATH",
                        help="a mix to compare, for example 'Mix A=/path/to/mix-a.aif' (repeat for each)")
    parser.add_argument("--lab", type=Path, default=DEFAULT_LAB,
                        help="round folder with a frozen MasteristaTests-baseline binary")
    args = parser.parse_args()
    goals = GOALS[:3] if args.club_only else GOALS
    lab = args.lab.resolve()
    mixes = []
    for spec in args.mix:
        title, sep, path = spec.partition("=")
        if not sep or not title or not path:
            parser.error(f"--mix needs NAME=PATH, not {spec!r}")
        mixes.append((title, Path(path).expanduser().resolve()))
    if args.details_only:
        if args.render or args.integrated:
            parser.error("--details-only reads existing short-term matches")
        measure_details(lab, mixes, goals)
        return
    old = lab / "MasteristaTests-baseline"
    probes = lab / "MasteristaTests-baseline-probes"
    if not probes.is_file():
        probes = old
    lab.mkdir(parents=True, exist_ok=True)
    for label, exe in (("baseline", probes), ("new", NEW)):
        (lab / f"{label}-probes.tsv").write_text(output(exe, "--measure", "probes"))
    times = {"baseline": [], "new": []}
    # Alternate which executable runs first. Each invocation already takes the median of five passes.
    for order in (("baseline", "new"), ("new", "baseline"), ("baseline", "new")):
        for label in order:
            exe = probes if label == "baseline" else NEW
            times[label].append(float(output(exe, "--measure", "cpu").split()[1]))
    with (lab / "cpu.tsv").open("w") as cpu:
        cpu.write("version\trun1\trun2\trun3\tmedian_x_realtime\n")
        for label, values in times.items():
            cpu.write("\t".join(map(str, [label, *values, statistics.median(values)])) + "\n")

    with (lab / "songs.tsv").open("w", newline="") as stream:
        writer = None
        for song, (title, mix) in enumerate(mixes, 1):
            if args.render:
                for label, exe in (("baseline", old), ("new", NEW)):
                    subprocess.run([exe, "--master", mix, lab / f"{label}-{song}", *goals], check=True)
            for index, goal in enumerate(goals, 1):
                pair = []
                for label in ("baseline", "new"):
                    wav, = (lab / f"{label}-{song}").glob(f"{index} *.wav")
                    table = output(NEW, "--measure", "song", mix, wav, goal)
                    row, = csv.DictReader(io.StringIO(table), delimiter="\t")
                    row.update(song=song, version=label, independent_dBTP=f"{true_peak(wav):.3f}")
                    pair.append((wav, row))
                for metric in (["ST_max", "I"] if args.integrated else ["ST_max"]):
                    folder = "matched-I" if metric == "I" else "matched"
                    dest = lab / folder / title / goal.replace("/", "-")
                    match_pair(pair, mix, goal, metric, dest)
                for _, row in pair:
                    if writer is None:
                        writer = csv.DictWriter(stream, fieldnames=row.keys(), delimiter="\t")
                        writer.writeheader()
                    writer.writerow(row)
                    stream.flush()
                    print(title, goal, row["version"], row["ST_max"], row["independent_dBTP"], flush=True)


def match_pair(pair, mix, goal, metric, dest):
    dest.mkdir(parents=True, exist_ok=True)
    common = min(float(row[metric]) for _, row in pair)
    levels = [common]
    for wav, row in pair:
        trim = common - float(row[metric])
        matched = dest / (row["version"] + ".wav")
        # Rounding and the integrated gate can move the result. Always start
        # from the original render and only attenuate, retaining peak headroom.
        for attempt in range(5):
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", wav, "-af",
                            f"volume={trim:.6f}dB:precision=double", "-c:a", "pcm_s24le", matched], check=True)
            check, = csv.DictReader(io.StringIO(output(NEW, "--measure", "song", mix, matched, goal)), delimiter="\t")
            error = common - float(check[metric])
            if abs(error) < 0.0005 or attempt == 4:
                break
            trim = min(0.0, trim + error)
        levels.append(float(check[metric]))
        if metric == "I":
            row.update(trim_I_dB=f"{trim:.3f}", matched_I=check[metric])
        else:
            row.update(trim_dB=f"{trim:.3f}", matched_ST=check[metric])
    if max(levels) - min(levels) > 0.002:
        raise ValueError(f"{dest} failed the loudness match")


def measure_details(lab, mixes, goals):
    """Matched power deltas on identical dry onsets and baseline windows."""
    import numpy as np
    from scipy.fft import rfft
    from scipy.signal import butter, lfilter, sosfilt

    def audio(path):
        pcm = subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-i", path,
                                       "-ac", "2", "-f", "f32le", "-"])
        return np.frombuffer(pcm, dtype="<f4").reshape(-1, 2)

    def onsets(dry, rate, hop):
        # Equivalent to the dry 110 Hz SVF in Cli.cpp. Check the event count below.
        g = np.tan(np.pi * 110 / rate)
        low = lfilter(g**2 * np.array([1, 2, 1]),
                      [1 + g / 0.707 + g**2, 2 * (g**2 - 1), 1 - g / 0.707 + g**2], dry)
        energy = (low[:len(low)//hop*hop].reshape(-1, hop)**2).sum(axis=1)
        strong = 0.063 * energy.max()
        events = []
        i = 5
        while i + 25 <= len(energy):
            if energy[i] >= 4 * energy[i-5:i].mean() and energy[i:i+5].max() >= strong:
                events.append(i * hop)
                i += 50
            else:
                i += 1
        return events

    def hits(x, rate, hop, events):
        def band(limits, start, end):
            y = sosfilt(butter(3, limits, fs=rate, btype="bandpass", output="sos"), x, axis=0)
            return [np.mean(y[i+start*hop:i+end*hop]**2) for i in events]
        return np.array([band([70, 282], 10, 24), band([1800, 5600], 0, 6),
                         band([1800, 3500], 0, 6), band([3500, 5600], 0, 6)])

    def windows(x, rate, size):
        taper = np.hanning(size + 1)[:-1, None].astype("f")
        # Fractional bin edges enclosing the 3.98/5.01 and 6.31/7.94/10 kHz thirds.
        edges = 1000 * 10**np.array([0.55, 0.75, 1.05]) * size / rate
        weights = np.diff(np.clip(edges[:, None] - np.arange(size//2 + 1) + 0.5, 0, 1), axis=0)
        return np.array([weights @ np.sum(abs(rfft(x[i:i+size] * taper, axis=0))**2, axis=1)
                         for i in range(0, len(x) - size + 1, size//2)])

    def delta(a, b):
        return 10 * np.log10((b + 1e-30) / (a + 1e-30))

    with (lab / "songs.tsv").open() as stream:
        counts = {(int(r["song"]), r["goal"]): int(r["hits"]) for r in csv.DictReader(stream, delimiter="\t")}
    with (lab / "details.tsv").open("w", newline="") as stream:
        writer = csv.writer(stream, delimiter="\t")
        writer.writerow(["song", "goal", "hits", "body_dB", "click_dB", "click_1k8_3k5_dB", "click_3k5_5k6_dB",
                         "body_up_pct", "edge_dB", "hats_dB", "bright_edge_dB", "bright_hats_dB",
                         "cue_s", "cue_edge_dB", "cue_hats_dB"])
        for song, (title, mix) in enumerate(mixes, 1):
            dry = audio(mix).mean(axis=1, dtype=np.float64)
            events_by_rate = {}
            for goal in goals:
                dest = lab / "matched" / title / goal.replace("/", "-")
                with wave.open(str(dest / "baseline.wav"), "rb") as wav:
                    rate = wav.getframerate()
                hop = int(rate * 0.005 + 0.5)  # std::lround, including 220.5 samples at 44.1 kHz
                size = 1 << min(16, max(12, int(np.ceil(np.log2(rate / 3)))))
                if rate not in events_by_rate:
                    events_by_rate[rate] = onsets(dry, rate, hop)
                events = events_by_rate[rate]
                if not events or len(events) != counts[song, goal] or rate < 24000:
                    raise ValueError(f"Check the dry onsets and sample rate for {title} and {goal}")
                attacks, levels = [], []
                for version in ("baseline", "new"):
                    x = audio(dest / (version + ".wav"))
                    if len(x) != len(dry):
                        raise ValueError(f"Unaligned {version} for {title} and {goal}")
                    attacks.append(hits(x, rate, hop, events))
                    levels.append(windows(x, rate, size))
                a, b = levels
                bright = a >= np.percentile(a, 95, axis=0)
                length = min(len(a), round(6 * rate / (size//2)))
                cue = np.argmax(np.convolve(a[:, 0] - b[:, 0], np.ones(length), mode="valid"))
                changes = delta(*attacks)
                values = [*np.median(changes, axis=1), 100 * np.mean(changes[0] > 0),
                          *delta(a.sum(axis=0), b.sum(axis=0)),
                          *delta((a*bright).sum(axis=0), (b*bright).sum(axis=0)), cue * (size//2) / rate,
                          *delta(a[cue:cue+length].sum(axis=0), b[cue:cue+length].sum(axis=0))]
                writer.writerow([song, goal, len(events), *(f"{v:.4f}" for v in values)])


if __name__ == "__main__":
    main()
