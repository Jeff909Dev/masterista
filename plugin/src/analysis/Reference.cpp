#include "Reference.h"

namespace mst
{

std::optional<Song> readSong (const juce::File& file)
{
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
    if (reader == nullptr || reader->lengthInSamples <= 0 || reader->lengthInSamples > (juce::int64) std::numeric_limits<int>::max())
        return std::nullopt;
    Song song;
    song.rate = reader->sampleRate;
    song.audio.setSize (2, (int) reader->lengthInSamples);
    reader->read (&song.audio, 0, (int) reader->lengthInSamples, 0, true, true);
    if (reader->numChannels == 1)
        song.audio.copyFrom (1, 0, song.audio, 0, 0, song.audio.getNumSamples());
    return song;
}

Section loudestSection (const Song& song, double seconds)
{
    const int n = song.audio.getNumSamples();
    const int step = std::max (1, (int) (song.rate * 0.1));
    auto filters = std::array<std::array<Biquad, 2>, 2> { kWeighting (song.rate), kWeighting (song.rate) };
    std::vector<double> energy;
    double sum = 0;
    for (int i = 0; i < n; ++i)
    {
        for (int c = 0; c < 2; ++c)
        {
            const double y = filters[(size_t) c][1].process (filters[(size_t) c][0].process (song.audio.getSample (c, i)));
            sum += y * y;
        }
        if ((i + 1) % step == 0)
        {
            energy.push_back (sum);
            sum = 0;
        }
    }
    const int window = std::max (1, std::min ((int) energy.size(), (int) (seconds * 10)));
    int best = 0;
    double run = 0, bestRun = -1;
    for (int s = 0; s < (int) energy.size(); ++s)
    {
        run += energy[(size_t) s];
        if (s >= window)
            run -= energy[(size_t) (s - window)];
        if (s >= window - 1 && run > bestRun)
        {
            bestRun = run;
            best = s - window + 1;
        }
    }
    Section section;
    section.sampleRate = song.rate;
    const int from = best * step, length = std::min (n - from, window * step);
    section.left.assign (song.audio.getReadPointer (0) + from, song.audio.getReadPointer (0) + from + length);
    section.right.assign (song.audio.getReadPointer (1) + from, song.audio.getReadPointer (1) + from + length);
    return section;
}

std::optional<Preset> referenceGoal (const juce::File& file)
{
    const auto song = readSong (file);
    if (! song || song->audio.getNumSamples() < song->rate * 6)
        return std::nullopt;
    const auto a = analyseSection (loudestSection (*song));
    if (! a.spectrum.valid)
        return std::nullopt;
    Preset p;
    p.id = kReferenceId;
    p.family = kReferenceId;
    p.name = file.getFileNameWithoutExtension().toStdString();
    p.tone = a.tone;
    for (size_t b = 0; b < (size_t) kStereoBands; ++b)
        p.stereo[b] = b == 0 && a.side[0] < -20 ? -100.0 : a.side[b];
    p.monoLow = p.stereo[0] <= -50;
    p.plr = a.psr;
    p.punch = 0.1;
    p.glueMode = GlueMode::dynamic;
    p.glueGr = 1.5;
    p.drive = 0.2;
    p.loudness = p.goal = a.maxShortTerm;
    p.ceiling = a.truePeak > -0.6 ? -0.5 : -1.0;
    return p;
}

} // namespace mst
