#pragma once

#include "../analysis/Spectrum.h"
#include "../bridge/Contract.h"
#include "../domain/PluginState.h"
#include "../dsp/Loudness.h"
#include "../dsp/MasterChain.h"
#include "Demo.h"

#include <juce_audio_processors/juce_audio_processors.h>

/** A single-producer ring the audio thread writes and the message thread reads the newest of.
    A read that races a write sees a few new samples among old ones: harmless for a display. */
class SampleRing
{
public:
    static constexpr int kSize = 1 << 14;
    void push (float x) noexcept
    {
        const auto w = write.load (std::memory_order_relaxed);
        data[w & (kSize - 1)] = x;
        write.store (w + 1, std::memory_order_release);
    }
    /** The newest `n` samples, oldest first. */
    void latest (float* out, int n) const noexcept
    {
        const auto w = write.load (std::memory_order_acquire);
        for (int i = 0; i < n; ++i)
            out[i] = data[(w - (std::uint64_t) n + (std::uint64_t) i) & (kSize - 1)];
    }
    void clear() noexcept { data.fill (0); }

private:
    std::array<float, kSize> data {};
    std::atomic<std::uint64_t> write { 0 };
};

/** The plug-in. Its state lives in PluginState, its sound in MasterChain; processBlock adds the
    level-matched bypass, the meters, the capture and the rings the display reads. */
class MasteristaProcessor final : public juce::AudioProcessor
{
public:
    MasteristaProcessor();
    ~MasteristaProcessor() override = default;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using juce::AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override                            { return true; }

    const juce::String getName() const override                { return JucePlugin_Name; }
    bool acceptsMidi() const override                          { return false; }
    bool producesMidi() const override                         { return false; }
    bool isMidiEffect() const override                         { return false; }
    double getTailLengthSeconds() const override               { return 0.3; }

    int getNumPrograms() override                              { return 1; }
    int getCurrentProgram() override                           { return 0; }
    void setCurrentProgram (int) override                      {}
    const juce::String getProgramName (int) override           { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;
    juce::AudioProcessorParameter* getBypassParameter() const override;

    mst::PluginState& state() { return pluginState; }
    void log (const juce::String& line);

    /** Message thread: the meters since the last call. */
    mst::bridge::MetersView takeMeters();
    /** Message thread: the spectra, smoothed across calls (call at 30 Hz). */
    juce::var takeSpectrum();
    void resetMeters() { resetRequested = true; }

private:
    static BusesProperties buses();
    void processChunk (float* l, float* r, int n);

    std::unique_ptr<juce::FileLogger> logger;
    mst::PluginState pluginState;
    mst::MasterChain chain, compareChain;
    mst::PunchMeter punchMeter;
    mst::LoudnessMeter inputMeter, outputMeter;
    mst::Demo demo;
    std::vector<float> dryL, dryR, cmpL, cmpR;
    std::vector<float> bypassL, bypassR;   // the dry delay line for host bypass
    int bypassPos = 0;
    int chunk = 512;
    double rate = 44100;
    mst::Smoothed compareMix, bypassMix, compareGain;
    double liveMatchDb = 0;
    std::atomic<bool> resetRequested { false };
    // Audio thread holds only peaks from the current chain. Never clear integrated
    // loudness or the reset-based short-term maximum for a parameter edit.
    std::atomic<std::uint64_t> peakEpoch { 0 };
    std::atomic<double> heldPeakDb { -240 };
    int peakSettling = 0;
    bool meteredAudio = false;
    std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    // Meters for the page, written by the audio thread.
    std::atomic<float> glueGr { 0 }, limitGr { 0 }, punchDb { 0 }, presenceDb { 0 };
    std::array<std::atomic<float>, 4> peaks {};   // in L, in R, out L, out R (linear)
    std::atomic<double> corrLR { 0 }, corrLL { 0 }, corrRR { 0 };
    SampleRing inputRing, outputRing, midRing, sideRing, scopeMid, scopeSide;

    // Message thread.
    mst::LiveSpectrum live;
    std::vector<float> fftIn;
    mst::DisplayCurve outFast {}, outAvg {}, inAvg {};
    bool spectrumPrimed = false;
    double corrHistory = 1;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (MasteristaProcessor)
};
