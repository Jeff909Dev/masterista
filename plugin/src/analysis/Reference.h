#pragma once

// Songs from disk: reading one, finding its loudest stretch (what the producer would play into
// ANALYZE), and turning a finished master into a goal of its own.

#include "Assistant.h"

#include <juce_audio_formats/juce_audio_formats.h>

#include <optional>

namespace mst
{

/** How much of a song the assistant hears: as ANALYZE does (kAnalysisSeconds). */
inline constexpr double kAnalysisSecondsForSongs = 12;

struct Song
{
    juce::AudioBuffer<float> audio;   // stereo
    double rate = 44100;
};

/** WAV, AIFF, FLAC, MP3 (and what the OS decodes), mono made stereo. Nothing when unreadable. */
std::optional<Song> readSong (const juce::File& file);

/** The loudest `seconds` of the song by K-weighted energy in 100 ms steps. */
Section loudestSection (const Song& song, double seconds = kAnalysisSecondsForSongs);

/** The id a reference goal goes by: there is one at a time. */
inline constexpr const char* kReferenceId = "reference";

/** A goal that sounds like `file`: its balance, its width per band, its peaks over loudness and its
    loudness, measured on its loudest 12 s; the dynamics' intent is Balanced's. Nothing when the file
    cannot be read or is shorter than 6 s. */
std::optional<Preset> referenceGoal (const juce::File& file);

} // namespace mst
