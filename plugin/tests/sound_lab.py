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
    parser.add_argument("--mix", action="append", required=True, metavar="NAME=PATH",
                        help="a mix to compare, for example 'Mix A=/path/to/mix-a.aif' (repeat for each)")
    parser.add_argument("--lab", type=Path, default=DEFAULT_LAB,
                        help="round folder with a frozen MasteristaTests-baseline binary")
    args = parser.parse_args()
    goals = GOALS[:3] if args.club_only else GOALS
    lab = args.lab.resolve()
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
        for song, spec in enumerate(args.mix, 1):
            title, sep, path = spec.partition("=")
            if not sep or not title or not path:
                parser.error(f"--mix needs NAME=PATH, not {spec!r}")
            mix = Path(path).expanduser().resolve()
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


if __name__ == "__main__":
    main()
