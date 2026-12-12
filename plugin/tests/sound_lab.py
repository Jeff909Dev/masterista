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
LAB = ROOT / "plugin/build/sound-lab"
NEW = ROOT / "plugin/build/tests/MasteristaTests"
OLD = LAB / "MasteristaTests-baseline"
PROBES = LAB / "MasteristaTests-baseline-probes"
GOALS = ("tech-house/dynamic-open", "house/balanced", "tech-house/loud-tight", "streaming/balanced")


def output(*args):
    return subprocess.check_output(args, text=True)


def true_peak(wav):
    with wave.open(str(wav), "rb") as reader:
        rate = reader.getframerate()
    # Float throughout so the independent reconstruction can measure peaks above full scale.
    args = ["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", wav, "-af",
            f"aresample={8 * rate}:osf=fltp:filter_size=128,astats", "-c:a", "pcm_f32le", "-f", "null", "-"]
    log = subprocess.run(args, check=True, stderr=subprocess.PIPE, text=True).stderr
    return float(re.findall(r"Peak level dB: ([-.\d]+)", log)[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true", help="master every mix before measuring")
    parser.add_argument("--mix", action="append", required=True, metavar="NAME=PATH",
                        help="a mix to compare, for example 'Mix A=/path/to/mix-a.aif' (repeat for each)")
    args = parser.parse_args()
    LAB.mkdir(parents=True, exist_ok=True)
    for label, exe in (("baseline", PROBES), ("new", NEW)):
        (LAB / f"{label}-probes.tsv").write_text(output(exe, "--measure", "probes"))
    times = {"baseline": [], "new": []}
    # Alternate which executable runs first. Each invocation already takes the median of five passes.
    for order in (("baseline", "new"), ("new", "baseline"), ("baseline", "new")):
        for label in order:
            exe = PROBES if label == "baseline" else NEW
            times[label].append(float(output(exe, "--measure", "cpu").split()[1]))
    with (LAB / "cpu.tsv").open("w") as cpu:
        cpu.write("version\trun1\trun2\trun3\tmedian_x_realtime\n")
        for label, values in times.items():
            cpu.write("\t".join(map(str, [label, *values, statistics.median(values)])) + "\n")

    with (LAB / "songs.tsv").open("w", newline="") as stream:
        writer = None
        for song, spec in enumerate(args.mix, 1):
            title, sep, path = spec.partition("=")
            if not sep or not title or not path:
                parser.error(f"--mix needs NAME=PATH, not {spec!r}")
            mix = Path(path).expanduser()
            if args.render:
                for label, exe in (("baseline", OLD), ("new", NEW)):
                    subprocess.run([exe, "--master", mix, LAB / f"{label}-{song}", *GOALS], check=True)
            for index, goal in enumerate(GOALS, 1):
                pair = []
                for label in ("baseline", "new"):
                    wav, = (LAB / f"{label}-{song}").glob(f"{index} *.wav")
                    table = output(NEW, "--measure", "song", mix, wav, goal)
                    row, = csv.DictReader(io.StringIO(table), delimiter="\t")
                    row.update(song=song, version=label, independent_dBTP=f"{true_peak(wav):.3f}")
                    pair.append((wav, row))
                common = min(float(row["ST_max"]) for _, row in pair)
                dest = LAB / "matched" / title / goal.replace("/", "-")
                dest.mkdir(parents=True, exist_ok=True)
                for wav, row in pair:
                    trim = common - float(row["ST_max"])
                    matched = dest / (row["version"] + ".wav")
                    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", wav, "-af",
                                    f"volume={trim:.6f}dB:precision=double", "-c:a", "pcm_s24le", matched], check=True)
                    check, = csv.DictReader(io.StringIO(output(NEW, "--measure", "song", mix, matched, goal)),
                                            delimiter="\t")
                    row.update(trim_dB=f"{trim:.3f}", matched_ST=check["ST_max"])
                    if abs(float(check["ST_max"]) - common) > 0.002:
                        raise ValueError(f"{matched} failed the loudness match")
                    if writer is None:
                        writer = csv.DictWriter(stream, fieldnames=row.keys(), delimiter="\t")
                        writer.writeheader()
                    writer.writerow(row)
                    stream.flush()
                    print(title, goal, row["version"], row["ST_max"], row["independent_dBTP"], flush=True)


if __name__ == "__main__":
    main()
