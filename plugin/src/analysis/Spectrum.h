#pragma once

// Spectra in the one scale the whole product uses: power per third of an octave, in dB, on the 31
// ISO third-octave centres from 20 Hz to 20 kHz. Pink noise is flat on it. The assistant's analysis
// (a long-term average of a captured section), the targets of shared/profiles.json and the live
// display all speak it, so they can be drawn on the same axes and subtracted.

#include <array>
#include <vector>

#include <juce_dsp/juce_dsp.h>

namespace mst
{

inline constexpr int kThirds = 31;
/** The ISO third-octave centres, 1000 * 10^(k/10) for k = -17..13 (19.95 Hz .. 19.95 kHz). */
double thirdCentre (int index) noexcept;

using ThirdCurve = std::array<double, kThirds>;

/** The live display's resolution: sixths of an octave from 20 Hz to 20 kHz. */
inline constexpr int kDisplayBins = 61;
double displayFreq (int index) noexcept;
using DisplayCurve = std::array<float, kDisplayBins>;

/** What a long-term analysis of a stereo section says. */
struct SpectralAnalysis
{
    ThirdCurve total {};        // L and R power, dB per third
    ThirdCurve mid {}, side {}; // (L+R)/2 and (L-R)/2, dB per third
    bool valid = false;
};

/** Welch's method over the whole section: Hann windows, half overlap, an FFT size that resolves
    3 Hz or better, then summed into thirds. */
SpectralAnalysis analyseSpectrum (const float* left, const float* right, int n, double sampleRate);

/** The power from `lo` to `hi` Hz, the mean of L and R, in dB (Welch, as analyseSpectrum): the band's RMS
    in dBFS, with each FFT bin counted by how much of it lies inside. -300 when the section is too short. */
double bandPower (const float* left, const float* right, int n, double sampleRate, double lo, double hi);

/** The mean of `curve` over the thirds from 250 Hz to 4 kHz: what normalising a curve subtracts. */
double referenceLevel (const ThirdCurve& curve) noexcept;

/** A curve with its referenceLevel subtracted. */
ThirdCurve normalised (const ThirdCurve& curve) noexcept;

/** The live analyser: the message thread hands it the newest samples (input and output, mono and
    side) and it returns sixth-octave curves on the third-octave scale. No allocation after prepare. */
class LiveSpectrum
{
public:
    void prepare (double sampleRate);
    /** `samples` holds the newest kSize samples, oldest first. Returns dB per third, unsmoothed. */
    void compute (const float* samples, DisplayCurve& out);
    /** Mid and side energy in the four stereo bands of the newest window, as side/mid in dB. */
    void sideRatio (const float* mid, const float* side, std::array<float, 4>& out);

    static constexpr int kOrder = 13, kSize = 1 << kOrder;

private:
    double rate = 44100;
    juce::dsp::FFT fft { kOrder };
    std::vector<float> window, work;
    std::array<int, kDisplayBins + 1> edges {};

    void powerSpectrum (const float* samples);
};

} // namespace mst
