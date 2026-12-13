#include "PluginProcessor.h"

namespace
{
    bool loadedAsStandalone()
    {
        return juce::PluginHostType::getPluginLoadedAs() == juce::AudioProcessor::wrapperType_Standalone;
    }

    std::unique_ptr<juce::FileLogger> openLog()
    {
       #if JUCE_MAC
        const auto dir = juce::File::getSpecialLocation (juce::File::userHomeDirectory).getChildFile ("Library/Logs/" JucePlugin_Name);
       #else
        const auto dir = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile (JucePlugin_Name "/Logs");
       #endif
        dir.createDirectory();
        return std::make_unique<juce::FileLogger> (dir.getChildFile (JucePlugin_Name ".log"),
                                                   juce::String (JucePlugin_Name " " JucePlugin_VersionString " (") + juce::String (MST_BUILD_NUMBER) + ") " MST_COMMIT,
                                                   512 * 1024);
    }

    void fadeTowards (float* out, const float* other, int n, mst::Smoothed& mix) noexcept
    {
        for (int i = 0; i < n; ++i)
        {
            const double m = mix.next();
            out[i] = (float) (out[i] * (1 - m) + other[i] * m);
        }
    }
}

juce::AudioProcessor::BusesProperties MasteristaProcessor::buses()
{
    auto b = BusesProperties();
    // The Standalone has no input bus: it plays its own demo loop, so it never asks for a microphone.
    if (! loadedAsStandalone())
        b = b.withInput ("Input", juce::AudioChannelSet::stereo(), true);
    return b.withOutput ("Output", juce::AudioChannelSet::stereo(), true);
}

MasteristaProcessor::MasteristaProcessor()
    : AudioProcessor (buses()), logger (wrapperType == wrapperType_Undefined ? nullptr : openLog()),
      pluginState (*this, loadedAsStandalone())
{
    log (juce::String ("instance: ") + getWrapperTypeDescription (wrapperType) + " in " + juce::PluginHostType().getHostDescription());
    // Everything sized now with defaults, prepareToPlay sizes it again for the host: a host may ask
    // for the latency, or open the editor (whose timer reads the meters and the spectrum), first.
    prepareToPlay (44100, 512);
}

void MasteristaProcessor::log (const juce::String& line)
{
    if (logger != nullptr)
        logger->logMessage (line);
}

bool MasteristaProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto out = layouts.getMainOutputChannelSet();
    const auto in = layouts.getMainInputChannelSet();
    return out == juce::AudioChannelSet::stereo() && (in.isDisabled() || in == out);
}

void MasteristaProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    rate = sampleRate;
    chunk = std::max (64, samplesPerBlock);
    log ("prepare: " + juce::String (sampleRate) + " Hz, " + juce::String (samplesPerBlock) + " samples");
    chain.prepare (sampleRate, chunk);
    compareChain.prepare (sampleRate, chunk);
    const int latency = chain.latency();
    setLatencySamples (latency);
    pluginState.sampleRate = sampleRate;
    pluginState.latencySamples = latency;
    punchMeter.prepare (sampleRate);
    presenceDb.store (0, std::memory_order_relaxed);
    inputMeter.prepare (sampleRate);
    outputMeter.prepare (sampleRate);
    heldPeakDb = -240;
    peakEpoch = pluginState.outputEpoch.load();
    peakSettling = 0;
    meteredAudio = false;
    pluginState.capture.prepare (sampleRate);
    demo.prepare (sampleRate);
    for (auto* v : { &dryL, &dryR, &cmpL, &cmpR })
        v->assign ((size_t) chunk, 0.0f);
    bypassL.assign ((size_t) std::max (1, latency), 0.0f);
    bypassR.assign ((size_t) std::max (1, latency), 0.0f);
    bypassPos = 0;
    compareMix.prepare (sampleRate, 20);
    compareMix.snap (pluginState.compare.load() ? 1 : 0);
    bypassMix.prepare (sampleRate, 10);
    bypassMix.snap (pluginState.params.bypass->load() >= 0.5f ? 1 : 0);
    compareGain.prepare (sampleRate, 50);
    compareGain.snap (1);
    live.prepare (sampleRate);
    fftIn.assign ((size_t) mst::LiveSpectrum::kSize, 0.0f);
    spectrumPrimed = false;
}

void MasteristaProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi)
{
    juce::ScopedNoDenormals noDenormals;
    midi.clear();
    const int n = buffer.getNumSamples();
    if (buffer.getNumChannels() < 2 || n == 0)
        return;
    float* l = buffer.getWritePointer (0);
    float* r = buffer.getWritePointer (1);

    bool hostPlaying = false;
    if (auto* head = getPlayHead())
        if (auto pos = head->getPosition())
            hostPlaying = pos->getIsPlaying();
    if (getTotalNumInputChannels() == 0)
    {
        demo.render (l, r, n, pluginState.internalPlaying.load());
        hostPlaying = pluginState.internalPlaying.load();
    }
    pluginState.playing.store (hostPlaying, std::memory_order_relaxed);

    if (resetRequested.exchange (false) | pluginState.resetMeters.exchange (false))
    {
        inputMeter.reset();
        outputMeter.reset();
        heldPeakDb = -240;
    }

    for (int start = 0; start < n; start += chunk)
        processChunk (l + start, r + start, std::min (chunk, n - start));

    for (int c = 2; c < buffer.getNumChannels(); ++c)
        buffer.clear (c, 0, n);
}

void MasteristaProcessor::processChunk (float* l, float* r, int n)
{
    auto& st = pluginState;

    // What came in: meters, capture, rings. An offline render keeps the settings it starts with.
    inputMeter.add (l, r, n);
    st.heardLufs.store (isNonRealtime() ? std::numeric_limits<double>::quiet_NaN() : inputMeter.shortTerm(), std::memory_order_relaxed);
    st.capture.push (l, r, n);
    float inPeakL = 0, inPeakR = 0;
    for (int i = 0; i < n; ++i)
    {
        inputRing.push (0.5f * (l[i] + r[i]));
        inPeakL = std::max (inPeakL, std::abs (l[i]));
        inPeakR = std::max (inPeakR, std::abs (r[i]));
    }
    std::copy_n (l, n, dryL.data());
    std::copy_n (r, n, dryR.data());

    // The master.
    const auto epoch = st.outputEpoch.load();
    const auto settings = st.current();
    mst::ChainMeters m;
    m.punchMeter = &punchMeter;
    chain.process (l, r, n, settings, m);

    // The level-matched bypass: the mix at the master's loudness, through the same ceiling so it
    // never clips, with the master's latency (the same chain, every module off).
    const bool comparing = st.compare.load (std::memory_order_relaxed);
    compareMix.target = comparing ? 1 : 0;
    double matchDb = st.louderDb.load (std::memory_order_relaxed);
    if (! std::isfinite (matchDb))
        matchDb = liveMatchDb;
    st.compareGainDb.store (matchDb, std::memory_order_relaxed);
    if (comparing || compareMix.value > 1e-6)
    {
        mst::ChainSettings flat;
        flat.eqOn = flat.punchOn = flat.glueOn = flat.stereoOn = false;
        flat.limitOn = true;
        flat.gainDb = std::clamp (matchDb, -12.0, 30.0);
        flat.drive = 0;
        flat.ceilingDb = settings.ceilingDb;
        flat.truePeak = settings.truePeak;
        std::copy_n (dryL.data(), n, cmpL.data());
        std::copy_n (dryR.data(), n, cmpR.data());
        mst::ChainMeters ignored;
        compareChain.process (cmpL.data(), cmpR.data(), n, flat, ignored);
        auto mixR = compareMix;
        fadeTowards (l, cmpL.data(), n, compareMix);
        fadeTowards (r, cmpR.data(), n, mixR);
    }
    else
    {
        compareChain.reset();
        compareMix.snap (0);
    }

    // The host's bypass: the mix itself, delayed by the latency.
    bypassMix.target = st.params.bypass->load (std::memory_order_relaxed) >= 0.5f ? 1 : 0;
    const int lat = (int) bypassL.size();
    for (int i = 0; i < n; ++i)
    {
        const float dl = bypassL[(size_t) bypassPos], dr = bypassR[(size_t) bypassPos];
        bypassL[(size_t) bypassPos] = dryL[(size_t) i];
        bypassR[(size_t) bypassPos] = dryR[(size_t) i];
        bypassPos = (bypassPos + 1) % lat;
        const double b = bypassMix.next();
        if (b > 0)
        {
            l[i] = (float) (l[i] * (1 - b) + dl * b);
            r[i] = (float) (r[i] * (1 - b) + dr * b);
        }
    }

    // What goes out: meters and rings.
    if (peakEpoch.load() != epoch)
    {
        heldPeakDb = -240;
        // Exclude the outgoing settings in the delay, smoothing and TP filter.
        // The first block starts snapped to its settings, with no preceding chain.
        peakSettling = meteredAudio ? (int) (0.03 * rate) + st.latencySamples.load() + mst::TruePeak::kTaps : 0;
        peakEpoch = epoch;
    }
    meteredAudio = true;
    const int settling = std::min (n, peakSettling);
    if (settling > 0)
    {
        outputMeter.add (l, r, settling);
        outputMeter.takeRecentPeak();
        peakSettling -= settling;
    }
    if (settling < n)
    {
        outputMeter.add (l + settling, r + settling, n - settling);
        heldPeakDb = std::max (heldPeakDb.load(), outputMeter.takeRecentPeak());
    }
    float outPeakL = 0, outPeakR = 0;
    double lr = 0, ll = 0, rr = 0;
    for (int i = 0; i < n; ++i)
    {
        const float mid = 0.5f * (l[i] + r[i]), side = 0.5f * (l[i] - r[i]);
        outputRing.push (mid);
        midRing.push (mid);
        sideRing.push (side);
        if ((i & 7) == 0)
        {
            scopeMid.push (mid);
            scopeSide.push (side);
        }
        outPeakL = std::max (outPeakL, std::abs (l[i]));
        outPeakR = std::max (outPeakR, std::abs (r[i]));
        lr += (double) l[i] * r[i];
        ll += (double) l[i] * l[i];
        rr += (double) r[i] * r[i];
    }
    const auto raise = [] (std::atomic<float>& a, float v)
    {
        if (v > a.load (std::memory_order_relaxed))
            a.store (v, std::memory_order_relaxed);
    };
    raise (peaks[0], inPeakL);
    raise (peaks[1], inPeakR);
    raise (peaks[2], outPeakL);
    raise (peaks[3], outPeakR);
    raise (glueGr, m.glueGrDb);
    raise (limitGr, m.limitGrDb);
    raise (punchDb, m.punchDb);
    presenceDb.store (m.presenceDb, std::memory_order_relaxed);
    corrLR.store (corrLR.load (std::memory_order_relaxed) + lr, std::memory_order_relaxed);
    corrLL.store (corrLL.load (std::memory_order_relaxed) + ll, std::memory_order_relaxed);
    corrRR.store (corrRR.load (std::memory_order_relaxed) + rr, std::memory_order_relaxed);

    // Without an analysis, the bypass matches the live loudness difference, measured while the master plays.
    if (! comparing)
    {
        const double in = inputMeter.shortTerm(), out = outputMeter.shortTerm();
        if (std::isfinite (in) && std::isfinite (out) && in > -50)
        {
            const double k = 1 - std::exp (-n / (rate * 2.0));
            liveMatchDb += (out - in - liveMatchDb) * k;
        }
    }
}

mst::bridge::MetersView MasteristaProcessor::takeMeters()
{
    mst::bridge::MetersView v;
    const auto reading = [] (mst::LoudnessMeter& meter) -> mst::bridge::LoudnessReading
    {
        return { meter.momentary(), meter.shortTerm(), meter.integrated(), meter.truePeak(), meter.maxShortTerm() };
    };
    v.input = reading (inputMeter);
    v.output = reading (outputMeter);
    // A stopped host can change settings without supplying another audio block.
    v.output.truePeak = peakEpoch.load() == pluginState.outputEpoch.load() && ! resetRequested.load()
                            ? heldPeakDb.load() : -240;
    v.glueGr = glueGr.exchange (0);
    v.limitGr = limitGr.exchange (0);
    v.punch = punchDb.exchange (0);
    v.punchHit = punchMeter.latest();
    v.presenceDb = presenceDb.load (std::memory_order_relaxed);
    const double lr = corrLR.exchange (0), ll = corrLL.exchange (0), rr = corrRR.exchange (0);
    const double now = ll > 1e-9 && rr > 1e-9 ? lr / std::sqrt (ll * rr) : 1.0;
    corrHistory += (now - corrHistory) * 0.3;
    v.correlation = std::clamp (corrHistory, -1.0, 1.0);
    for (size_t c = 0; c < 2; ++c)
    {
        v.inputPeaks[c] = mst::toDb (peaks[c].exchange (0));
        v.outputPeaks[c] = mst::toDb (peaks[c + 2].exchange (0));
    }
    std::vector<float> mid ((size_t) mst::LiveSpectrum::kSize), side ((size_t) mst::LiveSpectrum::kSize);
    midRing.latest (mid.data(), mst::LiveSpectrum::kSize);
    sideRing.latest (side.data(), mst::LiveSpectrum::kSize);
    std::array<float, 4> ratio {};
    live.sideRatio (mid.data(), side.data(), ratio);
    for (size_t b = 0; b < 4; ++b)
        v.side[b] = ratio[b];
    return v;
}

juce::var MasteristaProcessor::takeSpectrum()
{
    mst::DisplayCurve now {};
    const auto smooth = [] (mst::DisplayCurve& acc, const mst::DisplayCurve& x, double k)
    {
        for (size_t i = 0; i < acc.size(); ++i)
        {
            // In power, so a quiet moment does not drag the average down in dB.
            const double a = std::pow (10.0, acc[i] / 10), b = std::pow (10.0, x[i] / 10);
            acc[i] = (float) (10 * std::log10 (a + (b - a) * k + 1e-30));
        }
    };
    outputRing.latest (fftIn.data(), mst::LiveSpectrum::kSize);
    live.compute (fftIn.data(), now);
    const bool sounding = *std::max_element (now.begin(), now.end()) > -100;
    if (! spectrumPrimed)
    {
        outFast = outAvg = now;
        inAvg = now;
    }
    smooth (outFast, now, 0.45);
    if (sounding)
        smooth (outAvg, now, 0.02);
    inputRing.latest (fftIn.data(), mst::LiveSpectrum::kSize);
    live.compute (fftIn.data(), now);
    if (! spectrumPrimed)
        inAvg = now;
    if (*std::max_element (now.begin(), now.end()) > -100)
        smooth (inAvg, now, 0.02);
    spectrumPrimed = true;

    constexpr int points = 128;
    std::array<float, points> m {}, s {};
    scopeMid.latest (m.data(), points);
    scopeSide.latest (s.data(), points);
    std::array<float, points * 2> scope {};
    for (int i = 0; i < points; ++i)
    {
        scope[(size_t) (2 * i)] = m[(size_t) i];
        scope[(size_t) (2 * i + 1)] = s[(size_t) i];
    }
    return mst::bridge::spectrumVar (outFast, outAvg, inAvg, scope.data(), points * 2);
}

juce::AudioProcessorParameter* MasteristaProcessor::getBypassParameter() const
{
    return pluginState.apvts.getParameter ("bypass");
}

void MasteristaProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    destData = pluginState.save();
}

void MasteristaProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    const juce::MemoryBlock block (data, (size_t) sizeInBytes);
    const auto apply = [this, block]
    {
        log (pluginState.restore (block.getData(), (int) block.getSize()) ? "state: restored" : "state: not a " JucePlugin_Name " state, ignored");
    };
    if (juce::MessageManager::existsAndIsCurrentThread())
        apply();
    else
        juce::MessageManager::callAsync ([weak = std::weak_ptr<bool> (alive), apply]
        {
            if (auto a = weak.lock(); a && *a)
                apply();
        });
}
