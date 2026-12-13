// MasteristaTests --master <song> <folder> [preset ...] [--warmth <0-100>] [--gain <dB>]
// Masters a whole song offline the way the plug-in does: finds its loudest 12 s (what the producer
// would play into ANALYZE), analyses them, tailors each goal, solves the gain, renders the song through
// the chain (latency removed) as 24-bit WAVs, and writes LEEME.txt with what it measured and set.
// Without presets: the song's best smart goal, House – Balanced, Tech House – Loud and Tight and
// Streaming – Balanced. --warmth sets WARMTH as the producer would after the fit (the gain is solved
// with it); --gain replaces the solved gain, to compare a render with one made elsewhere. Only ever
// writes into <folder>.

#include "../src/analysis/Assistant.h"
#include "../src/analysis/Reference.h"
#include "../src/domain/PluginState.h"
#include "../src/plugin/Demo.h"
#include "../src/plugin/PluginProcessor.h"

#include <juce_audio_formats/juce_audio_formats.h>

#include "SoundLab.h"

#include <chrono>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <sstream>

using namespace mst;

namespace
{
    juce::AudioBuffer<float> render (const Song& song, const ChainSettings& s)
    {
        MasterChain chain;
        constexpr int block = 512;
        chain.prepare (song.rate, block);
        chain.snapTo (s);
        const int n = song.audio.getNumSamples(), latency = chain.latency();
        juce::AudioBuffer<float> out (2, n);
        std::vector<float> l (block), r (block);
        ChainMeters m;
        for (int i = 0; i < n + latency; i += block)
        {
            const int k = std::min (block, n + latency - i);
            for (int j = 0; j < k; ++j)
            {
                const bool in = i + j < n;
                l[(size_t) j] = in ? song.audio.getSample (0, i + j) : 0.0f;
                r[(size_t) j] = in ? song.audio.getSample (1, i + j) : 0.0f;
            }
            chain.process (l.data(), r.data(), k, s, m);
            for (int j = 0; j < k; ++j)
                if (const int at = i + j - latency; at >= 0 && at < n)
                {
                    out.setSample (0, at, l[(size_t) j]);
                    out.setSample (1, at, r[(size_t) j]);
                }
        }
        return out;
    }

    bool write (const juce::File& file, const juce::AudioBuffer<float>& audio, double rate)
    {
        file.deleteFile();
        juce::WavAudioFormat wav;
        std::unique_ptr<juce::OutputStream> stream (file.createOutputStream());
        if (stream == nullptr)
            return false;
        std::unique_ptr<juce::AudioFormatWriter> writer (wav.createWriterFor (stream.get(), rate, 2, 24, {}, 0));
        if (writer == nullptr)
            return false;
        stream.release();
        return writer->writeFromAudioSampleBuffer (audio, 0, audio.getNumSamples());
    }

    std::string fixed (double v, int decimals = 1)
    {
        std::ostringstream s;
        s.setf (std::ios::fixed);
        s.precision (decimals);
        s << v;
        return s.str();
    }

    /** The share of the thirds from 40 Hz to 12 kHz whose balance sits inside the goal's range. */
    double insideGoal (const SpectralAnalysis& spectrum, const Preset& goal)
    {
        // Over an octave (five thirds), so a song's own notes do not count as an imbalance.
        const auto raw = normalised (spectrum.total);
        ThirdCurve tone {};
        for (int t = 0; t < kThirds; ++t)
        {
            double sum = 0, n = 0;
            for (int k = std::max (0, t - 2); k <= std::min (kThirds - 1, t + 2); ++k, ++n)
                sum += raw[(size_t) k];
            tone[(size_t) t] = sum / n;
        }
        int inside = 0, count = 0;
        for (int t = 0; t < kThirds; ++t)
            if (const double f = thirdCentre (t); f >= 40 && f <= 12000)
            {
                ++count;
                inside += std::abs (tone[(size_t) t] - goal.tone[(size_t) t]) <= Library::tolerance (t) ? 1 : 0;
            }
        return 100.0 * inside / std::max (1, count);
    }

    const char* glueName (GlueMode m) { return m == GlueMode::tight ? "TIGHT" : m == GlueMode::dynamic ? "DYNAMIC" : "LIGHT"; }
}

/** MasteristaTests --tone <file>...: how finished songs measure, on the scale of the goals (third-octave
    balance normalised at 250 Hz-4 kHz, side minus mid per stereo band, loudness and PSR of the loudest
    12 s) and the median of all of them: how the goals in shared/profiles.json are checked against real masters. */
int runToneCli (int argc, char** argv);
int runToneCli (int argc, char** argv)
{
    std::vector<ThirdCurve> tones;
    std::vector<std::array<double, kStereoBands>> sides;
    std::vector<double> loud, psrs;
    for (int i = 2; i < argc; ++i)
    {
        const juce::File file { juce::String (argv[i]) };
        auto song = readSong (file);
        if (! song || song->audio.getNumSamples() < song->rate * 20)
            continue;
        const auto section = loudestSection (*song);
        const auto a = analyseSection (section);
        tones.push_back (a.tone);
        sides.push_back (a.side);
        loud.push_back (a.maxShortTerm);
        psrs.push_back (a.psr);
        std::cout << file.getFileName() << "\t" << fixed (a.maxShortTerm) << " LUFS\tPSR " << fixed (a.psr) << "\n";
    }
    if (tones.empty())
        return 1;
    const auto median = [] (std::vector<double> v)
    {
        std::sort (v.begin(), v.end());
        return v.size() % 2 ? v[v.size() / 2] : 0.5 * (v[v.size() / 2 - 1] + v[v.size() / 2]);
    };
    std::cout << "\nmedian of " << tones.size() << ": " << fixed (median (loud)) << " LUFS short-term max, PSR " << fixed (median (psrs)) << "\n";
    std::cout << "third\tmedian\tp25\tp75\n";
    for (int t = 0; t < kThirds; ++t)
    {
        std::vector<double> v;
        for (const auto& tone : tones)
            v.push_back (tone[(size_t) t]);
        std::sort (v.begin(), v.end());
        const auto q = [&v] (double p) { return v[(size_t) std::lround (p * (double) (v.size() - 1))]; };
        std::cout << fixed (thirdCentre (t), 0) << "\t" << fixed (median (v)) << "\t" << fixed (q (0.25)) << "\t" << fixed (q (0.75)) << "\n";
    }
    std::cout << "side-mid";
    for (size_t b = 0; b < (size_t) kStereoBands; ++b)
    {
        std::vector<double> v;
        for (const auto& s : sides)
            v.push_back (s[b]);
        std::cout << "\t" << fixed (median (v));
    }
    std::cout << "\n";
    return 0;
}

int runMasterCli (int argc, char** argv);
int runMasterCli (int argc, char** argv)
{
    if (argc < 4)
    {
        std::cerr << "usage: MasteristaTests --master <song> <folder> [preset ...] [--warmth <0-100>] [--gain <dB>]\n";
        return 2;
    }
    const juce::File songFile { juce::String (argv[2]) };
    const juce::File folder { juce::String (argv[3]) };
    auto song = readSong (songFile);
    if (! song)
    {
        std::cerr << "cannot read " << argv[2] << "\n";
        return 1;
    }
    folder.createDirectory();
    const auto section = loudestSection (*song);
    const auto a = analyseSection (section);
    const auto whole = measure (song->audio.getReadPointer (0), song->audio.getReadPointer (1), song->audio.getNumSamples(), song->rate);
    const auto smart = rankPresets (a, library(), 10);

    std::vector<std::string> ids;
    double warmth = 0;
    std::optional<double> pinnedGain;
    for (int i = 4; i < argc; ++i)
    {
        const std::string arg = argv[i];
        if ((arg == "--warmth" || arg == "--gain") && i + 1 < argc)
        {
            const double value = std::atof (argv[++i]);
            if (arg == "--warmth")
                warmth = std::clamp (value / 100, 0.0, 1.0);
            else
                pinnedGain = value;
        }
        else
            ids.push_back (arg);
    }
    if (ids.empty())
    {
        ids = { smart.empty() ? "house/balanced" : smart.front(), "house/balanced", "tech-house/loud-tight", "streaming/balanced" };
        ids.erase (std::unique (ids.begin(), ids.end()), ids.end());
        if (ids.size() > 1 && ids[0] == ids[1])
            ids.erase (ids.begin() + 1);
    }

    const auto name = songFile.getFileNameWithoutExtension();
    std::ostringstream leeme;
    leeme << "Masterista · demos de " << name << "\n\n"
          << "Cada WAV es la canción entera masterizada por el asistente de Masterista para un objetivo: el mismo análisis\n"
          << "que hace ANALYZE (los 12 s más fuertes de la canción), la misma cadena y la ganancia resuelta para que los 3 s\n"
          << "más fuertes lleguen al LUFS del objetivo. Para comparar con la mezcla, baja el máster a su volumen o usa el\n"
          << "BYPASS igualado del plugin.\n\n"
          << "LA MEZCLA\n"
          << "  Entera: " << fixed (whole.integrated) << " LUFS integrados, pico " << fixed (whole.truePeak) << " dBTP, lo más fuerte "
          << fixed (whole.maxShortTerm) << " LUFS short-term\n"
          << "  Sección analizada (" << fixed (a.seconds, 0) << " s): " << fixed (a.maxShortTerm) << " LUFS short-term máx, PSR " << fixed (a.psr)
          << " dB, correlación " << fixed (a.correlation, 2) << "\n"
          << "  Lado/medio por banda (dB): LOW " << fixed (a.side[0], 0) << ", LOW MID " << fixed (a.side[1], 0) << ", HIGH MID "
          << fixed (a.side[2], 0) << ", HIGH " << fixed (a.side[3], 0) << "\n"
          << "  Los 10 objetivos que mejor le van (SMART):";
    for (const auto& id : smart)
        leeme << " " << id;
    leeme << "\n\n";

    int index = 1;
    for (const auto& id : ids)
    {
        const auto* preset = library().find (id);
        if (preset == nullptr)
        {
            std::cerr << "unknown preset " << id << "\n";
            continue;
        }
        std::string familyName = preset->family;
        for (const auto& f : library().families)
            if (f.id == preset->family)
                familyName = f.name;
        const double target = kLoudnessTargets[(size_t) nearestLoudness (preset->goal)];
        auto suggested = suggest (a, *preset, ChainSettings {}, Locks {});
        suggested.warmth = warmth;
        const auto tailored = tailor (section, a, *preset, suggested, target, true);
        auto s = tailored.settings;
        const auto solved = tailored.solution;
        if (pinnedGain)
            s.gainDb = *pinnedGain;
        const auto out = render (*song, s);
        const auto m = measure (out.getReadPointer (0), out.getReadPointer (1), out.getNumSamples(), song->rate);
        const auto file = folder.getChildFile (juce::String (index) + " " + name + " - Masterista " + familyName + " - " + preset->name
                                               + (warmth > 0 ? " - Warmth " + juce::String (juce::roundToInt (warmth * 100)) : juce::String()) + ".wav");
        if (! write (file, out, song->rate))
        {
            std::cerr << "cannot write " << file.getFullPathName() << "\n";
            return 1;
        }
        const auto before = insideGoal (analyseSpectrum (song->audio.getReadPointer (0), song->audio.getReadPointer (1), song->audio.getNumSamples(), song->rate), *preset);
        const auto after = insideGoal (analyseSpectrum (out.getReadPointer (0), out.getReadPointer (1), out.getNumSamples(), song->rate), *preset);
        std::cout << file.getFileName() << ": balance inside the goal " << fixed (before, 0) << "% -> " << fixed (after, 0) << "%, " << fixed (m.maxShortTerm) << " LUFS ST max, " << fixed (m.integrated) << " integrated, "
                  << fixed (m.truePeak) << " dBTP, capture " << fixed (solved.achieved, 3) << " LUFS ST, presence ratio "
                  << fixed (s.presenceRatio, 4) << ", gain " << fixed (s.gainDb, 2) << " dB (solved " << fixed (solved.gainDb, 2)
                  << "), warmth bells " << fixed (s.warmthBells[0].gain) << " dB " << fixed (s.warmthBells[0].freq, 0) << " Hz, "
                  << fixed (s.warmthBells[1].gain) << " dB " << fixed (s.warmthBells[1].freq, 0) << " Hz at full\n";
        leeme << index << ". " << familyName << " – " << preset->name << "  (" << file.getFileName() << ")\n"
              << "   Objetivo " << fixed (target, 0) << " LUFS · techo " << fixed (s.ceilingDb) << " dBTP · ganancia "
              << (pinnedGain ? "fijada a mano " : "resuelta ") << fixed (s.gainDb, pinnedGain ? 2 : 1) << " dB · "
              << (solved.reached ? "objetivo alcanzado" : "no llega al objetivo") << "\n"
              << "   Resultado: " << fixed (m.maxShortTerm) << " LUFS short-term máx, " << fixed (m.integrated) << " LUFS integrados, pico "
              << fixed (m.truePeak) << " dBTP, " << fixed (m.maxShortTerm - whole.maxShortTerm) << " dB más fuerte que la mezcla\n"
              << "   Balance (por octavas) dentro del rango del objetivo, 40 Hz-12 kHz: mezcla " << fixed (before, 0) << " %, máster " << fixed (after, 0) << " %\n"
              << "   EQ:";
        for (size_t b = 1; b < (size_t) kEqBands; ++b)
            if (std::abs (s.bands[b].gain) >= 0.1)
                leeme << " " << fixed (s.bands[b].freq, 0) << " Hz " << (s.bands[b].gain > 0 ? "+" : "") << fixed (s.bands[b].gain) << " dB";
        if (warmth > 0)
            leeme << "\n   CALIDEZ " << fixed (warmth * 100, 0) << " %: " << fixed (s.warmthBells[0].gain * warmth, 2) << " dB a 4,6 kHz · "
                  << (s.warmthBells[1].gain > 0 ? "+" : "") << fixed (s.warmthBells[1].gain * warmth, 2) << " dB a " << fixed (s.warmthBells[1].freq, 0)
                  << " Hz (al 100 %: " << fixed (s.warmthBells[0].gain) << " y " << fixed (s.warmthBells[1].gain) << " dB)";
        leeme << "\n   PUNCH " << (s.punch >= 0 ? "+" : "") << fixed (s.punch * 100, 0) << " · GLUE " << glueName (s.glueMode) << " "
              << fixed (s.glueAmount * 100, 0) << " · DRIVE " << fixed (s.drive * 100, 0) << " · STEREO";
        for (size_t b = 0; b < (size_t) kStereoBands; ++b)
            leeme << " " << (s.sideDb[b] <= kSideMonoDb ? std::string ("MONO") : (s.sideDb[b] > 0 ? "+" : "") + fixed (s.sideDb[b]));
        leeme << "\n\n";
        ++index;
    }
    folder.getChildFile ("LEEME.txt").replaceWithText (leeme.str());
    std::cout << "LEEME.txt in " << folder.getFullPathName() << "\n";
    return 0;
}

namespace
{
    // On exactly the same dry bass notes in both renders, measure the change in second- and
    // third-harmonic energy. A proxy on a mix: instruments and EQ also contribute in these bins.
    struct BassColour { double changeDb; int frames; };
    BassColour bassColour (const Song& dry, const Song& wet)
    {
        constexpr int order = 13, size = 1 << order;
        juce::dsp::FFT fft (order);
        juce::dsp::WindowingFunction<float> window (size, juce::dsp::WindowingFunction<float>::hann, false);
        std::vector<float> work (2 * size);
        const auto spectrumAt = [&] (const Song& song, int at)
        {
            for (int i = 0; i < size; ++i)
                work[(size_t) i] = 0.5f * (song.audio.getSample (0, at + i) + song.audio.getSample (1, at + i));
            window.multiplyWithWindowingTable (work.data(), size);
            fft.performFrequencyOnlyForwardTransform (work.data(), true);
        };
        const auto powerAt = [&] (int bin)
        {
            double sum = 0;
            for (int i = bin - 1; i <= bin + 1; ++i)
                sum += (double) work[(size_t) i] * work[(size_t) i];
            return sum;
        };
        const int lo = std::max (2, (int) std::ceil (40 * size / dry.rate));
        const int hi = std::min (size / 6 - 1, (int) std::floor (90 * size / dry.rate));
        std::vector<double> changes;
        for (int at = 0; lo <= hi && at + size <= dry.audio.getNumSamples(); at += size / 2)
        {
            spectrumAt (dry, at);
            const int bin = (int) (std::max_element (work.begin() + lo, work.begin() + hi + 1) - work.begin());
            const double bass = powerAt (bin);
            if (bass < std::pow (0.025 * size, 2))
                continue;
            const double before = lab::powerDb ((powerAt (2 * bin) + powerAt (3 * bin)) / bass);
            if (before > -16)
                continue;
            spectrumAt (wet, at);
            const double after = lab::powerDb ((powerAt (2 * bin) + powerAt (3 * bin)) / powerAt (bin));
            changes.push_back (after - before);
        }
        if (changes.empty())
            return { std::numeric_limits<double>::quiet_NaN(), 0 };
        std::sort (changes.begin(), changes.end());
        return { changes[changes.size() / 2], (int) changes.size() };
    }

    struct KickContrast { double db; int hits; };
    KickContrast kickContrast (const Song& dry, const Song& wet)
    {
        const int hop = std::max (1, (int) std::lround (dry.rate * 0.005));
        const int frames = dry.audio.getNumSamples() / hop;
        if (frames < 30)
            return { 0, 0 };
        Svf low;
        low.set (BandType::highCut, 110, 0, 0.707, dry.rate);
        std::vector<double> energy ((size_t) frames);
        for (int i = 0; i < frames * hop; ++i)
        {
            const double x = low.process (0.5 * (dry.audio.getSample (0, i) + dry.audio.getSample (1, i)));
            energy[(size_t) (i / hop)] += x * x;
        }
        // Select on the unmastered kick, so both versions use the same attacks and bodies.
        const double strong = 0.063 * *std::max_element (energy.begin(), energy.end());
        std::vector<double> contrast;
        for (int i = 5; i + 25 <= frames; ++i)
        {
            const auto frame = energy.begin() + i;
            const double before = std::accumulate (frame - 5, frame, 0.0) / 5;
            if (*frame < 4 * before || *std::max_element (frame, frame + 5) < strong)
                continue;
            const int at = i * hop;
            double attack = 0, body = 0;
            for (int c = 0; c < 2; ++c)
            {
                const float* audio = wet.audio.getReadPointer (c) + at;
                for (int k = 0; k < 6 * hop; ++k)
                    attack = std::max (attack, (double) std::abs (audio[k]));
                body += 0.5 * lab::meanSquare (audio + 10 * hop, 14 * hop);
            }
            contrast.push_back (lab::powerDb (attack * attack / std::max (body, 1e-20)));
            i += 49;
        }
        if (contrast.empty())
            return { 0, 0 };
        std::sort (contrast.begin(), contrast.end());
        return { contrast[contrast.size() / 2], (int) contrast.size() };
    }

    /** A mix's loudest 12 s, or the Standalone's demo loop for `demo`. */
    std::optional<Section> sectionOf (const char* mix)
    {
        if (std::string (mix) == "demo")
        {
            Demo demo;
            demo.prepare (48000);
            Section s;
            s.sampleRate = 48000;
            s.left.resize (12 * 48000);
            s.right.resize (12 * 48000);
            for (int i = 0; i < s.size(); i += 512)
                demo.render (s.left.data() + i, s.right.data() + i, std::min (512, s.size() - i), true);
            return s;
        }
        const auto song = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (mix));
        if (! song || song->audio.getNumSamples() < 12 * song->rate)
            return {};
        return loudestSection (*song);
    }

    /** The section through the chain twice, as the solver plays it, metering LIMIT on the second trip. */
    struct Trip { double st, tp, grMean, grMax; };
    Trip trip (const Section& section, const ChainSettings& s)
    {
        constexpr int block = 32;   // a block's deepest reduction, so short blocks average close to per sample
        MasterChain chain;
        chain.prepare (section.sampleRate, block);
        chain.snapTo (s);
        std::vector<float> l, r;
        double sum = 0, deepest = 0;
        int blocks = 0;
        for (int pass = 0; pass < 2; ++pass)
        {
            l = section.left;
            r = section.right;
            for (int i = 0; i < section.size(); i += block)
            {
                ChainMeters m;
                chain.process (l.data() + i, r.data() + i, std::min (block, section.size() - i), s, m);
                if (pass == 1)
                {
                    sum += m.limitGrDb;
                    deepest = std::max (deepest, (double) m.limitGrDb);
                    ++blocks;
                }
            }
        }
        const auto v = measure (l.data(), r.data(), section.size(), section.sampleRate);
        return { v.maxShortTerm, v.truePeak, sum / std::max (1, blocks), deepest };
    }

    /** The loudness the plug-in aims at for `goal`. With `clubLufs` the families at -8 LUFS or louder aim
        there instead, each character keeping its offset. */
    double targetOf (MasteristaProcessor& p, const Preset& goal, double clubLufs)
    {
        for (const auto& f : library().families)
            if (f.id == goal.family && f.loudness >= -8 && std::isfinite (clubLufs))
                return kLoudnessTargets[(size_t) nearestLoudness (clubLufs + goal.loudness - f.loudness)];
        p.state().apply (cmd::PresetLoad { goal.id });
        return kLoudnessTargets[(size_t) std::lround (p.state().apvts.getRawParameterValue ("limit.target")->load())];
    }

    /** The goal fitted by ANALYZE at `target`, then AUTO's answer once DRIVE moves to `drive` (NaN: the goal's). */
    Tailored autoFit (const Section& section, const SectionAnalysis& a, const Preset& goal, double target, double drive)
    {
        auto fit = tailor (section, a, goal, suggest (a, goal, {}, {}), target, true);
        if (! std::isfinite (drive))
            return fit;
        auto s = fit.settings;
        s.drive = drive;
        return tailor (section, a, goal, s, target, false);
    }

    int measureSong (const char* source, const char* master, const char* goal)
    {
        const auto input = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (source));
        const auto output = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (master));
        const auto* preset = library().find (goal);
        if (! preset || ! input || ! output || input->rate != output->rate
            || input->audio.getNumSamples() != output->audio.getNumSamples())
        {
            std::cerr << "Provide a known goal and aligned source/master files of equal rate and length.\n";
            return 2;
        }
        const float* l = output->audio.getReadPointer (0);
        const float* r = output->audio.getReadPointer (1);
        const int n = output->audio.getNumSamples();
        const auto m = measure (l, r, n, output->rate);
        const auto tone = analyseSpectrum (l, r, n, output->rate);
        // Conventional sample peak over stereo RMS; silence and breakdowns count.
        double peak = 0;
        for (int i = 0; i < n; ++i)
            peak = std::max ({ peak, (double) std::abs (l[i]), (double) std::abs (r[i]) });
        const double crest = toDb (peak) - lab::powerDb (0.5 * (lab::meanSquare (l, n) + lab::meanSquare (r, n)));
        const auto colour = bassColour (*input, *output);
        const auto kick = kickContrast (*input, *output);
        const auto balance = normalised (tone.total);
        double error = 0;
        for (size_t t = 20; t <= 24; ++t)
            error += std::abs (balance[t] - preset->tone[t]) / 5;
        std::cout << "goal\tST_max\tI\tdBTP\tPSR\tcrest\tinside_pct\tLF_delta_dB\tLF_frames\tkick_dB\thits"
                     "\tMAE_2_6k\tedge_4_5k\thats_6_10k\n"
                  << goal << '\t' << m.maxShortTerm << '\t' << m.integrated << '\t' << m.truePeak << '\t'
                  << m.truePeak - m.maxShortTerm << '\t' << crest << '\t' << insideGoal (tone, *preset)
                  << '\t' << colour.changeDb << '\t' << colour.frames << '\t' << kick.db << '\t' << kick.hits
                  << '\t' << error << '\t' << (balance[23] + balance[24]) / 2
                  << '\t' << (balance[25] + balance[26] + balance[27]) / 3 << '\n';
        return 0;
    }
}

int runMeasureCli (int argc, char** argv);
int runMeasureCli (int argc, char** argv)
{
    juce::ScopedNoDenormals noDenormals;
    std::cout << std::fixed << std::setprecision (3);
    const std::string mode = argc > 2 ? argv[2] : "probes";
    if (mode == "song" && argc == 6)
        return measureSong (argv[3], argv[4], argv[5]);
    if (mode == "fit" && argc == 5)
    {
        const auto song = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (argv[3]));
        const auto* preset = library().find (argv[4]);
        if (! song || ! preset || song->audio.getNumSamples() < 12 * song->rate)
            return 2;
        const auto section = loudestSection (*song);
        const double target = kLoudnessTargets[(size_t) nearestLoudness (preset->goal)];
        using Clock = std::chrono::steady_clock;
        using Ms = std::chrono::duration<double, std::milli>;
        std::cout << "Hz\tseconds\tanalysis_ms\tfit_ms\ttotal_ms\tgain_db\tLUFS\tdBTP\tPSR\tmatch_pct\tworst_Hz\texcess_dB\tcause\n";
        for (int i = 0; i < 5; ++i)
        {
            const auto start = Clock::now();
            const auto a = analyseSection (section);
            const auto smart = rankPresets (a, library(), 10);
            const auto analysed = Clock::now();
            const auto fit = tailor (section, a, *preset, suggest (a, *preset, {}, {}), target, true);
            const auto verdict = assessMaster (fit.measured, a, *preset, fit.settings, {});
            const auto worst = verdict.worst.value_or (ToneDeviation {});
            const auto end = Clock::now();
            std::cout << section.sampleRate << '\t' << section.seconds() << '\t' << Ms (analysed - start).count()
                      << '\t' << Ms (end - analysed).count() << '\t' << Ms (end - start).count()
                      << '\t' << fit.solution.gainDb << '\t' << fit.solution.achieved << '\t' << verdict.master.truePeak
                      << '\t' << verdict.master.psr << '\t' << verdict.master.toneMatch << '\t' << worst.hz
                      << '\t' << worst.excessDb << '\t' << worst.cause << std::endl;
        }
        return 0;
    }
    if ((mode == "curve" && argc >= 5 && argc <= 7) || (mode == "presets" && argc >= 4 && argc <= 6))
    {
        const auto section = sectionOf (argv[3]);
        if (! section)
            return 2;
        const auto a = analyseSection (*section);
        // [drive|default] [club LUFS]: the goals' own DRIVE and loudness unless given.
        const int first = mode == "curve" ? 5 : 4;
        const auto option = [&] (int i) { return argc > i && std::string (argv[i]) != "default" ? std::atof (argv[i]) : NAN; };
        const double drive = option (first), club = option (first + 1);
        MasteristaProcessor plugin;   // no analysis: choosing a goal only sets its controls
        std::cout << "goal\tDRIVE\ttarget\tgain_dB\tST_max\treached\treachable\tdBTP\tPSR\tGR_mean\tGR_max\tlast_dB_bought\n";
        const auto row = [&] (const Preset& goal, const Tailored& t)
        {
            const auto v = trip (*section, t.settings);
            auto below = t.settings;
            below.gainDb -= 1;
            std::cout << goal.id << '\t' << t.settings.drive << '\t' << t.measured.target << '\t' << t.solution.gainDb << '\t'
                      << t.solution.achieved << '\t' << t.solution.reached << '\t' << t.measured.reachableTarget.value_or (NAN)
                      << '\t' << v.tp << '\t' << v.tp - v.st << '\t' << v.grMean << '\t' << v.grMax
                      << '\t' << v.st - trip (*section, below).st << std::endl;
        };
        if (mode == "presets")
        {
            for (const auto& goal : library().presets)
                row (goal, autoFit (*section, a, goal, targetOf (plugin, goal, club), drive));
            return 0;
        }
        const auto* goal = library().find (argv[4]);
        if (! goal)
            return 2;
        const auto fit = autoFit (*section, a, *goal, targetOf (plugin, *goal, club), drive);
        row (*goal, fit);
        // Every 0.5 dB of GAIN: what it buys at the loudest 3 s, and what LIMIT takes for it.
        std::cout << "gain_dB\tST_max\tslope\tdBTP\tPSR\tGR_mean\tGR_max\n";
        auto s = fit.settings;
        double last = NAN;
        for (int step = -24; step <= 60; ++step)
        {
            s.gainDb = step * 0.5;
            const auto v = trip (*section, s);
            std::cout << s.gainDb << '\t' << v.st << '\t' << (v.st - last) / 0.5 << '\t' << v.tp << '\t' << v.tp - v.st
                      << '\t' << v.grMean << '\t' << v.grMax << std::endl;
            last = v.st;
        }
        return 0;
    }
    if (mode == "survey" && argc > 3)
    {
        // Keep individual anonymous observations. A median of two thirds is
        // generally different from the median of their per-record mean.
        std::cout << "file\tspan\tseconds\tST_max\tPSR\tside_low\tside_low_mid\tside_high_mid\tside_high";
        for (int t = 0; t < kThirds; ++t)
            std::cout << '\t' << std::lround (thirdCentre (t));
        std::cout << '\n';
        for (int i = 3; i < argc; ++i)
        {
            const auto song = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (argv[i]));
            if (! song || song->audio.getNumSamples() < 12 * song->rate)
                return 2;
            const auto print = [i] (const char* span, const SectionAnalysis& a)
            {
                std::cout << i - 2 << '\t' << span << '\t' << a.seconds << '\t' << a.maxShortTerm << '\t' << a.psr;
                for (double side : a.side)
                    std::cout << '\t' << side;
                for (double third : a.tone)
                    std::cout << '\t' << third;
                std::cout << '\n';
            };
            print ("capture", analyseSection (loudestSection (*song)));
            const auto& x = song->audio;
            Section whole;
            whole.sampleRate = song->rate;
            whole.left.assign (x.getReadPointer (0), x.getReadPointer (0) + x.getNumSamples());
            whole.right.assign (x.getReadPointer (1), x.getReadPointer (1) + x.getNumSamples());
            print ("whole", analyseSection (whole));
        }
        return 0;
    }
    if (mode == "thirds" && argc > 3)
    {
        std::cout << "file\tHz\tdB_vs_1k\tdB_vs_mids\n";
        for (int i = 3; i < argc; ++i)
        {
            const auto song = readSong (juce::File::getCurrentWorkingDirectory().getChildFile (argv[i]));
            if (! song)
                return 2;
            const auto& x = song->audio;
            const auto spectrum = analyseSpectrum (x.getReadPointer (0), x.getReadPointer (1), x.getNumSamples(), song->rate);
            if (! spectrum.valid)
                return 2;
            const auto tone = normalised (spectrum.total);
            for (int t = 0; t < kThirds; ++t)
                std::cout << i - 2 << '\t' << thirdCentre (t) << '\t' << tone[(size_t) t] - tone[17] << '\t' << tone[(size_t) t] << '\n';
        }
        return 0;
    }
    if (mode == "cpu" && argc == 3)
    {
        std::cout << "realtime_factor\t" << lab::realtimeFactor() << '\n';
        return 0;
    }
    if ((mode != "probes" && mode != "presence") || argc > (mode == "presence" ? 4 : 3))
    {
        std::cerr << "usage: --measure [probes | presence [ratio] | cpu | fit <mix> <goal> | curve <mix|demo> <goal> [drive|default] [club LUFS] | presets <mix|demo> [drive|default] [club LUFS] | thirds <files...> | survey <files...> | song <mix> <master> <goal>]\n";
        return 2;
    }
    double ratio = mode == "presence" ? 0.58 : 0;
    if (argc == 4)
    {
        char* end = nullptr;
        ratio = std::strtod (argv[3], &end);
        if (*end != '\0' || ! std::isfinite (ratio) || ratio <= 0)
            return 2;
    }
    if (ratio > 0)
    {
        std::cout << "ratio\tbass_peak\tcarrier_peak\tgain_4200\tsidebands_dBc\tGR\n";
        for (double threshold : { 0., ratio })
            for (double level : { 0.1, 0.2, 0.28 })
            {
                const auto p = lab::presenceMetrics (lab::isolated (threshold), 0.28, level);
                std::cout << threshold << "\t0.280\t" << level << '\t' << p.gain << '\t' << p.sidebands << '\t' << p.gr << '\n';
            }
    }
    std::cout << "GR_dB\tDRIVE\tTHDN_50_dBc\tTHDN_997_dBc\tIMD_dBc\tGR50\tGR997\tGRtwo\n";
    for (double d : { 0., 0.35 })
        for (double gr : { 3., 6., 9. })
        {
            const auto v = lab::distortion (gr, d, ratio);
            std::cout << gr << '\t' << d << '\t' << v.bass << '\t' << v.mid << '\t' << v.imd
                      << '\t' << v.grBass << '\t' << v.grMid << '\t' << v.grImd << '\n';
        }
    std::cout << "Hz\tTHDN_at_6dB\tGR\tonset_H2_H5_dBc\n";
    for (int f : { 25, 30, 35, 40, 50 })
    {
        const auto clean = lab::isolated (ratio);
        const auto out = lab::process (test::sine (f, lab::inputPeak (6, 0, clean.ceilingDb), 2, lab::rate), clean);
        std::cout << f << '\t' << lab::residualDb (out, lab::rate, f) << '\t' << out.meters.limitGrDb
                  << '\t' << lab::onsetHarmonics (out, f) << '\n';
    }
    std::cout << "rate\tHz\tDRIVE_alias_dBc\tGR\n";
    for (int hz : { 44100, 48000 })
        for (int f : { 5903, 10007, 14503 })
        {
            const auto v = lab::alias (hz, f, ratio);
            std::cout << hz << '\t' << f << '\t' << v.db << '\t' << v.gr << '\n';
        }
    std::cout << "kick_GR\tbass_swing_dB\tgain_100ms\tPSR\tST_max\n";
    for (double gr : { 3., 6., 9. })
    {
        const auto b = lab::beatMetrics (gr, ratio);
        std::cout << b.gr << '\t' << b.swing << '\t' << b.at100 << '\t' << b.psr << '\t' << b.st << '\n';
    }
    auto x = lab::beat (1);
    Section section { x.left, x.right, lab::rate };
    auto s = lab::isolated (ratio);
    s.gainDb = solveGain (section, s, -13).gainDb;
    const auto rendered = lab::process (std::move (x), s);
    const auto m = measure (rendered.audio.left.data(), rendered.audio.right.data(), rendered.audio.size(), lab::rate);
    std::cout << "matched_beat_ST\tPSR\tGR\n" << m.maxShortTerm << '\t' << m.truePeak - m.maxShortTerm << '\t'
              << rendered.meters.limitGrDb << '\n';
    std::cout << "module\tTHDN_50\tgain_1ms\t100ms\t220ms\t450ms\n";
    for (bool punch : { false, true })
    {
        const auto v = lab::dynamics (punch);
        std::cout << (punch ? "PUNCH" : "GLUE") << '\t' << v.bass << '\t' << v.onset << '\t' << v.middle
                  << '\t' << v.tail << '\t' << v.settled << '\n';
    }
    std::cout << "rate\tlatency_samples\tceiling_error_dB\n";
    for (int hz : { 44100, 48000, 96000 })
    {
        MasterChain chain;
        chain.prepare (hz, 512);
        std::cout << hz << '\t' << chain.latency() << '\t' << lab::ceilingMargin (hz, ratio) << '\n';
    }
    return 0;
}

// MasteristaTests --relisten <song> <seconds> [preset]
// The song through the real processor, its transport running: ANALYZE is pressed at <seconds> (an
// intro or a break, say) and the song plays on to its end. Prints when the phase, the reason for
// listening again or GAIN change, and how loud the master reads after the last change. Jobs land at
// the next tick, as if the worker took no song time. Writes nothing.

int runRelistenCli (int argc, char** argv);
int runRelistenCli (int argc, char** argv)
{
    if (argc < 4)
    {
        std::cerr << "usage: MasteristaTests --relisten <song> <seconds> [preset]\n";
        return 2;
    }
    const auto song = readSong (juce::File { juce::String (argv[2]) });
    if (! song)
    {
        std::cerr << "cannot read " << argv[2] << "\n";
        return 1;
    }
    struct Running final : juce::AudioPlayHead
    {
        juce::Optional<PositionInfo> getPosition() const override
        {
            PositionInfo info;
            info.setIsPlaying (true);
            return info;
        }
    } host;
    constexpr int block = 512;
    const double rate = song->rate;
    const int n = song->audio.getNumSamples();
    const int pressAt = (int) (std::atof (argv[3]) * rate);
    MasteristaProcessor p;
    p.setPlayHead (&host);
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
    auto& state = p.state();
    state.apply (cmd::PresetLoad { argc > 4 ? argv[4] : kDefaultPreset });

    std::cout << std::fixed << std::setprecision (1) << "input short-term, LUFS:";
    {
        LoudnessMeter in;
        in.prepare (rate);
        for (int i = 0; i < n; i += block)
        {
            in.add (song->audio.getReadPointer (0, i), song->audio.getReadPointer (1, i), std::min (block, n - i));
            if ((i / block) % (int) (8 * rate / block) == 0 && i > 0)
                std::cout << " " << (int) (i / rate) << "s " << in.shortTerm();
        }
    }
    std::cout << "\n";

    LoudnessMeter out, settled;
    out.prepare (rate);
    settled.prepare (rate);
    juce::AudioBuffer<float> buffer (2, block);
    juce::MidiBuffer midi;
    std::string last;
    double settledAt = 0;
    const int tickEvery = std::max (1, (int) std::lround (0.05 * rate / block));
    for (int i = 0, b = 0; i < n; i += block, ++b)
    {
        const int k = std::min (block, n - i);
        buffer.clear();
        for (int c = 0; c < 2; ++c)
            buffer.copyFrom (c, 0, song->audio, c, i, k);
        if (i <= pressAt && pressAt < i + block)
            state.apply (cmd::AnalysisStart {});
        p.processBlock (buffer, midi);
        if (i >= pressAt)
        {
            out.add (buffer.getReadPointer (0), buffer.getReadPointer (1), k);
            settled.add (buffer.getReadPointer (0), buffer.getReadPointer (1), k);
        }
        if (b % tickEvery != 0)
            continue;
        state.finishJobs();
        const auto v = state.view();
        const auto gain = state.apvts.getRawParameterValue ("limit.gain")->load();
        const auto why = bridge::toVar (v)["analysis"]["relisten"].toString().toStdString();
        std::ostringstream now;
        now << std::fixed << std::setprecision (2) << "phase " << v.phase << (why.empty() ? "" : " " + why) << ", GAIN " << gain << " dB";
        if (now.str() != last)
        {
            std::cout << std::setprecision (1) << i / rate << " s: " << now.str() << ", heard " << p.takeMeters().input.shortTerm
                      << " LUFS-S" << (v.result ? ", capture " + fixed (v.result->input.maxShortTerm) + " LUFS-S" : "") << "\n";
            last = now.str();
            settled.reset();
            settledAt = i / rate;
        }
    }
    std::cout << std::setprecision (1) << "master after ANALYZE: " << out.maxShortTerm() << " LUFS-S max, " << out.integrated() << " LUFS integrated\n"
              << "master after the last change (" << settledAt << " s): " << settled.maxShortTerm() << " LUFS-S max, " << settled.integrated()
              << " LUFS integrated\n";
    return 0;
}
