#include "MasterChain.h"
#include "LimiterPeak.h"

#include <algorithm>
#include <bit>
#include <cmath>

namespace mst
{

GlueShape glueShape (GlueMode mode) noexcept
{
    switch (mode)
    {
        // Mastering bus practice: 1.5-2:1, 30-50 ms attack, 100-300 ms release (docs/research.md § Dynamics).
        case GlueMode::light:   return { 1.5, 50, 300, 8 };
        case GlueMode::dynamic: return { 2.0, 30, 150, 6 };
        case GlueMode::tight:   return { 3.0, 10, 80, 4 };
    }
    return { 1.5, 50, 300, 8 };
}

double glueThreshold (double ref, double amount) noexcept
{
    // At 0 the threshold sits 3 dB over the section's loud level, so nothing moves; at 1, 9 dB under it.
    return ref + 3 - 12 * std::clamp (amount, 0.0, 1.0);
}

double glueGainDb (double level, double threshold, const GlueShape& shape) noexcept
{
    const double over = level - threshold, half = shape.kneeDb / 2;
    const double slope = 1.0 / shape.ratio - 1.0;
    if (over <= -half)
        return 0;
    if (over >= half)
        return slope * over;
    const double x = over + half;
    return slope * x * x / (2 * shape.kneeDb);
}

namespace
{
    constexpr int kChunk = 32;
    constexpr double kLookaheadMs = 1.5;
    constexpr double kFastReleaseMs = 30;

    double coeffFor (double sampleRate, double ms) { return std::exp (-1.0 / (sampleRate * ms * 0.001)); }

    // A linked bell made by subtracting a fraction of a unity-peak band-pass.
    // Two stages of power smoothing keep bass ripple out of the side chain.
    struct PresenceBand
    {
        struct Detector
        {
            std::array<Svf, 2> filters {};
            double first = 0, second = 0;

            void prepare (double freq, double q, double rate)
            {
                for (auto& f : filters)
                {
                    f.set (BandType::bell, freq, 0, q, rate);
                    f.m0 = 0;
                    f.m1 = 1 / q;
                }
            }

            void reset()
            {
                for (auto& f : filters)
                    f.reset();
                first = second = 0;
            }

            double update (double& l, double& r, double weight) noexcept
            {
                l = filters[0].process (l);
                r = filters[1].process (r);
                first += weight * (l * l + r * r - first);
                second += weight * (first - second);
                return second;
            }
        };

        Detector high, mid;
        double step = 0, attack = 0, release = 0, reduction = 0;
        bool running = false;

        void prepare (double rate)
        {
            high.prepare (kPresenceHz, kPresenceQ, rate);
            mid.prepare (kAnchorHz, kAnchorQ, rate);
            step = 1 - coeffFor (rate, 22);
            attack = coeffFor (rate, 5);
            release = coeffFor (rate, 50);
        }

        void reset()
        {
            high.reset();
            mid.reset();
            reduction = 0;
            running = false;
        }

        bool needed (bool armed) noexcept
        {
            if (armed)
                running = true;
            else if (running && reduction <= 1e-8)
                reset(); // discard detector history once the release finishes
            return running;
        }

        void process (float& l, float& r, double ratio, double amount) noexcept
        {
            double left = l, right = r, midL = l, midR = r;
            const double bright = high.update (left, right, step);
            const double anchor = mid.update (midL, midR, step);
            // Floor the stereo midrange power at -13 dBFS, and the threshold
            // at -16 dBFS even for goals with very little treble.
            const double threshold = std::max (0.025, ratio * std::max (anchor, 0.05));
            double request = 0;
            if (amount > 0 && ratio > 0 && bright > threshold)
                request = amount * std::min (1.5, 3.5 * std::log10 (bright / threshold));
            reduction = request + (reduction - request) * (request > reduction ? attack : release);
            if (reduction > 1e-8)
            {
                const double cut = 1 - fromDb (-reduction);
                l = (float) (l - cut * left);
                r = (float) (r - cut * right);
            }
        }
    };

    /** A sliding minimum over the last `length` values, O(1) amortised, allocation-free after prepare. */
    struct SlidingMin
    {
        std::vector<double> value;
        std::vector<std::int64_t> when;
        int head = 0, size = 0, mask = 0, length = 1;
        std::int64_t now = 0;

        void prepare (int windowLength)
        {
            length = windowLength;
            const auto capacity = std::bit_ceil ((unsigned int) windowLength + 1u);
            mask = (int) capacity - 1;
            value.assign ((size_t) capacity, 1.0);
            when.assign ((size_t) capacity, 0);
            reset();
        }
        void reset() { head = size = 0; now = 0; }

        double push (double v) noexcept
        {
            // Drop from the back every value not smaller than v, then drop expired ones from the front.
            while (size > 0)
            {
                const int back = (head + size - 1) & mask;
                if (value[(size_t) back] < v)
                    break;
                --size;
            }
            const int slot = (head + size) & mask;
            value[(size_t) slot] = v;
            when[(size_t) slot] = now;
            ++size;
            while (when[(size_t) head] <= now - length)
            {
                head = (head + 1) & mask;
                --size;
            }
            ++now;
            return value[(size_t) head];
        }
    };

    /** A moving average over `length` values. */
    struct BoxAverage
    {
        std::vector<double> ring;
        int pos = 0, length = 1;
        double sum = 0;

        void prepare (int windowLength) { length = windowLength; ring.assign ((size_t) windowLength, 1.0); reset(); }
        void reset() { std::fill (ring.begin(), ring.end(), 1.0); sum = length; pos = 0; }
        double push (double v) noexcept
        {
            sum += v - ring[(size_t) pos];
            ring[(size_t) pos] = v;
            pos = (pos + 1) % length;
            return sum / length;
        }
    };

    struct Delay
    {
        std::vector<float> ring;
        int pos = 0;
        void prepare (int samples) { ring.assign ((size_t) std::max (1, samples), 0.0f); pos = 0; }
        void reset() { std::fill (ring.begin(), ring.end(), 0.0f); pos = 0; }
        float push (float x) noexcept
        {
            const float out = ring[(size_t) pos];
            ring[(size_t) pos] = x;
            pos = (pos + 1) % (int) ring.size();
            return out;
        }
    };
}

struct MasterChain::Impl
{
    double rate = 44100;

    // EQ: per band and channel, coefficients recomputed per chunk from smoothed values.
    std::array<std::array<Svf, 2>, kEqBands> eq {};
    struct BandState { double logFreq = 0, gain = 0, logQ = 0; bool on = false; double onAmount = 0; };
    std::array<BandState, kEqBands> bandState {};
    // WARMTH: two bells ahead of the bands, gliding like them. At 0 they pass every sample unchanged.
    std::array<std::array<Svf, 2>, kWarmthBells> warm {};
    std::array<BandState, kWarmthBells> warmState {};
    double chunkCoeff = 0;
    Smoothed eqWet;

    // PUNCH.
    double fastEnv = 0, slowEnv = 0, punchGain = 1;
    double fastAtt = 0, fastRel = 0, slowAtt = 0, slowRel = 0, punchSmooth = 0;
    Smoothed punchAmount;

    // GLUE.
    Svf glueHp[1];
    double glueMs = 0, glueMsCoeff = 0, glueGr = 0;
    Smoothed glueMix, glueThresh, glueMakeup;

    // STEREO: a Linkwitz-Riley tree on the side, its all-passes on the mid and on the lower bands, so
    // every band and the mid share one phase and the image stays where it was at unity.
    std::array<Crossover, kStereoBands - 1> splits {};
    std::array<AllPass2, kStereoBands - 1> midPhase {};
    std::array<AllPass2, 2> lowPhase {};     // band 0 through the 600 Hz and 3 kHz all-passes
    AllPass2 lowMidPhase;                    // band 1 through the 3 kHz all-pass
    std::array<Smoothed, kStereoBands> side {};
    Smoothed stereoMix;

    // GAIN, DRIVE, LIMIT.
    Smoothed gain, drive, ceiling, limitMix;
    std::unique_ptr<juce::dsp::Oversampling<float>> oversampling;
    int osLatency = 0;
    std::array<LimiterPeak, 2> peak {};
    LimiterPeak::Kernel peakKernel {};
    int driveFactor = 4, peakDelay = LimiterPeak::radius;
    bool compactDetector = false;
    std::array<TruePeak, 2> shortPeak {};
    std::array<Delay, 2> limitDelay {}, alignDelay {};
    SlidingMin bodyHold, attackHold;
    BoxAverage box;
    double body = 1, fast = 1, bodyAttack = 0, bodyRelease = 0, fastRelease = 0;
    PresenceBand presence;
    int lookahead = 1;
    Delay bypassDelayL, bypassDelayR;   // the limiter's path when LIMIT is off, so latency never moves

    std::array<float, kChunk> dryL {}, dryR {};
    int truePeakTail = 0, truePeakHold = 0;
    enum class State { empty, primed, running };
    State state = State::empty;
    int restart = 0;
    float lastL = 0, lastR = 0, tailL = 0, tailR = 0;

    int latency() const noexcept { return osLatency + peakDelay + lookahead; }

    void prepare (double sampleRate)
    {
        rate = sampleRate;
        chunkCoeff = coeffFor (sampleRate / kChunk, 30);
        eqWet.prepare (rate, 30);
        fastAtt = coeffFor (rate, 0.5); fastRel = coeffFor (rate, 40);
        slowAtt = coeffFor (rate, 20); slowRel = coeffFor (rate, 90);
        punchSmooth = coeffFor (rate, 1.0);
        punchAmount.prepare (rate, 30);
        glueMsCoeff = coeffFor (rate, 5);
        glueMix.prepare (rate, 30);
        glueThresh.prepare (rate, 50);
        glueMakeup.prepare (rate, 50);
        glueHp[0].set (BandType::lowCut, 250, 0, 0.707, rate);
        for (size_t b = 0; b < splits.size(); ++b)
        {
            splits[b].set (kStereoSplits[b], rate);
            midPhase[b].set (kStereoSplits[b], rate);
        }
        lowPhase[0].set (kStereoSplits[1], rate);
        lowPhase[1].set (kStereoSplits[2], rate);
        lowMidPhase.set (kStereoSplits[2], rate);
        for (auto& s : side)
            s.prepare (rate, 30);
        stereoMix.prepare (rate, 30);
        presence.prepare (rate);
        gain.prepare (rate, 30);
        drive.prepare (rate, 30);
        ceiling.prepare (rate, 30);
        limitMix.prepare (rate, 20);

        // Preserve the original linear-phase path's sample budget, including at unusual rates.
        // Spend part of the former lookahead on reconstruction. At low sample rates keep
        // the original filter and detector when the longer pair exceeds the budget.
        using Oversampler = juce::dsp::Oversampling<float>;
        constexpr auto fir = Oversampler::filterHalfBandFIREquiripple;
        const int legacyLookahead = std::max (1, (int) std::lround (rate * kLookaheadMs * 0.001));
        constexpr int legacyFirDelay = 49;
        const int budget = legacyFirDelay + TruePeak::kDelay + legacyLookahead;
        constexpr int innerFirDelay = 7; // (31 + 27 - 2) / 8 host samples
        compactDetector = budget - legacyFirDelay - innerFirDelay - LimiterPeak::radius < 8;
        // The extra pair carries unity audio through the same linear-phase filters as
        // DRIVE. This keeps both the original bypass response and its exact timing.
        oversampling = std::make_unique<Oversampler> (4, 1, fir, true, true);
        if (! compactDetector)
            // The 2x stream has no wanted content above host Nyquist. A broad transition
            // here gives an integer group delay with the original outer FIR untouched.
            oversampling->addOversamplingStage (fir, 0.18f, -80.0f, 0.20f, -75.0f);
        oversampling->initProcessing (kChunk);
        osLatency = (int) std::lround (oversampling->getLatencyInSamples());
        driveFactor = (int) oversampling->getOversamplingFactor();
        peakDelay = compactDetector ? TruePeak::kDelay : LimiterPeak::radius;
        peakKernel = LimiterPeak::makeKernel();
        lookahead = budget - osLatency - peakDelay;
        // Consecutive absolute crests are half a cycle apart. Bridge the gap
        // down to 25 Hz without increasing the audio delay.
        bodyHold.prepare (lookahead + 1 + (int) std::lround (rate * 0.020));
        attackHold.prepare (lookahead + 1);
        box.prepare (lookahead + 1);
        for (auto& d : limitDelay)
            d.prepare (lookahead);
        for (auto& d : alignDelay)
            d.prepare (peakDelay);
        bypassDelayL.prepare (lookahead + peakDelay);
        bypassDelayR.prepare (lookahead + peakDelay);
        // The longer hold covers sustained notes. Let go promptly once a
        // kick decays so the following bass note sees less linked reduction.
        bodyAttack = coeffFor (rate, 35);
        bodyRelease = coeffFor (rate, 25);
        fastRelease = coeffFor (rate, kFastReleaseMs);
        // Keep true-peak protection through the pending FIR audio and one
        // fast release when switching back to sample-peak detection.
        truePeakHold = osLatency + peakDelay + (int) std::lround (rate * kFastReleaseMs * 0.001);
        reset();
    }

    void reset()
    {
        // If the host restarts a live stream, bridge the emptied delay lines.
        restart = 0;
        tailL = state == State::running ? lastL : 0;
        tailR = state == State::running ? lastR : 0;
        state = State::empty;
        truePeakTail = 0;
        for (auto& band : eq)
            for (auto& f : band)
                f.reset();
        for (auto& bell : warm)
            for (auto& f : bell)
                f.reset();
        fastEnv = slowEnv = 0;
        punchGain = 1;
        glueHp[0].reset();
        glueMs = 0;
        glueGr = 0;
        for (auto& s : splits)
            s.reset();
        for (auto& a : midPhase)
            a.reset();
        for (auto& a : lowPhase)
            a.reset();
        lowMidPhase.reset();
        oversampling->reset();
        for (auto& p : shortPeak)
            p.reset();
        for (auto& p : peak)
            p.reset();
        for (auto& d : limitDelay)
            d.reset();
        for (auto& d : alignDelay)
            d.reset();
        bypassDelayL.reset();
        bypassDelayR.reset();
        bodyHold.reset();
        box.reset();
        attackHold.reset();
        body = fast = 1;
        presence.reset();
    }

    static double sideGain (double db) { return db <= kSideMonoDb + 1e-6 ? 0.0 : std::pow (10.0, db / 20.0); }

    void snapTo (const ChainSettings& s)
    {
        // A live preset change must go through the ramps in process(), including
        // when there is still audio from the previous preset in the delay lines.
        if (state == State::running)
            return;
        state = State::primed;
        presence.reset();
        for (size_t b = 0; b < (size_t) kEqBands; ++b)
        {
            const auto& band = s.bands[b];
            bandState[b] = { std::log (band.freq), band.gain, std::log (band.q), band.on, band.on ? 1.0 : 0.0 };
        }
        eqWet.snap (s.eqOn ? 1 : 0);
        punchAmount.snap (s.punchOn ? s.punch : 0);
        glueMix.snap (s.glueOn && s.glueAmount > 0 ? 1 : 0);
        glueThresh.snap (glueThreshold (s.glueRef, s.glueAmount));
        glueMakeup.snap (glueGainDb (s.glueRef, glueThresh.target, glueShape (s.glueMode)));
        for (size_t b = 0; b < side.size(); ++b)
            side[b].snap (s.stereoOn ? sideGain (s.sideDb[b]) : 1.0);
        stereoMix.snap (s.stereoOn ? 1 : 0);
        gain.snap (fromDb (s.gainDb));
        drive.snap (s.drive);
        ceiling.snap (fromDb (s.ceilingDb - 0.05));
        limitMix.snap (s.limitOn ? 1 : 0);
        updateEq (s, true);
    }

    void updateEq (const ChainSettings& s, bool snap)
    {
        const double k = snap ? 0.0 : chunkCoeff;
        for (size_t b = 0; b < (size_t) kWarmthBells; ++b)
        {
            const auto& bell = s.warmthBells[b];
            auto& st = warmState[b];
            const double targetGain = bell.gain * std::clamp (s.warmth, 0.0, 1.0);
            st.logFreq = std::log (bell.freq) + (st.logFreq - std::log (bell.freq)) * k;
            st.gain = targetGain + (st.gain - targetGain) * k;
            st.logQ = std::log (bell.q) + (st.logQ - std::log (bell.q)) * k;
            for (auto& f : warm[b])
                f.set (BandType::bell, std::exp (st.logFreq), st.gain, std::exp (st.logQ), rate);
        }
        for (size_t b = 0; b < (size_t) kEqBands; ++b)
        {
            const auto& band = s.bands[b];
            auto& st = bandState[b];
            const auto type = kBandTypes[b];
            const bool shaped = type != BandType::lowCut && type != BandType::highCut;
            const double targetGain = shaped ? band.gain * s.eqMix : 0.0;
            st.logFreq = std::log (band.freq) + (st.logFreq - std::log (band.freq)) * k;
            st.gain = targetGain + (st.gain - targetGain) * k;
            st.logQ = std::log (band.q) + (st.logQ - std::log (band.q)) * k;
            const double onTarget = band.on ? 1.0 : 0.0;
            st.onAmount = onTarget + (st.onAmount - onTarget) * k;
            if (std::abs (st.onAmount - onTarget) < 1e-4)
                st.onAmount = onTarget;
            const double amount = st.onAmount;
            for (auto& f : eq[b])
            {
                if (shaped)
                    f.set (type, std::exp (st.logFreq), st.gain * amount, std::exp (st.logQ), rate);
                else if (amount > 1e-4)
                {
                    // Even at 10 Hz the cut has phase shift. Fade its contribution
                    // as well as sliding the frequency, avoiding a step at bypass.
                    f.set (type, type == BandType::lowCut ? std::exp (std::log (10.0) + (st.logFreq - std::log (10.0)) * amount)
                                                         : std::exp (std::log (rate * 0.49) + (st.logFreq - std::log (rate * 0.49)) * amount),
                           0, std::exp (st.logQ), rate);
                    f.m1 *= amount;
                    f.m2 *= amount;
                }
                else
                    f.setFlat();
            }
        }
    }

    enum class Input { live, record, replay };

    template<Input input>
    void process (float* l, float* r, int n, const ChainSettings& s, ChainMeters& meters, PreGain* cache)
    {
        if (n <= 0)
            return;
        if (state == State::empty)
        {
            // Live playback has no explicit snapTo. Start with the requested
            // protection already engaged, fading in as the delay fills.
            snapTo (s);
            restart = 2 * latency();
        }
        state = State::running;
        if (s.truePeak)
            truePeakTail = truePeakHold;
        // Targets for the per-sample smoothers.
        eqWet.target = s.eqOn ? 1 : 0;
        punchAmount.target = s.punchOn ? s.punch : 0;
        glueMix.target = s.glueOn && s.glueAmount > 0 ? 1 : 0;
        glueThresh.target = glueThreshold (s.glueRef, s.glueAmount);
        // A/B can change the reference and ratio at once. Smooth the makeup
        // computed with the matching threshold instead of pairing a new
        // reference with the previous slot's moving threshold.
        const auto shape = glueShape (s.glueMode);
        glueMakeup.target = glueGainDb (s.glueRef, glueThresh.target, shape);
        for (size_t b = 0; b < side.size(); ++b)
            side[b].target = sideGain (s.sideDb[b]);
        stereoMix.target = s.stereoOn ? 1 : 0;
        gain.target = fromDb (s.gainDb);
        drive.target = s.drive;
        ceiling.target = fromDb (s.ceilingDb - 0.05);
        limitMix.target = s.limitOn ? 1 : 0;
        const double glueAtt = coeffFor (rate, shape.attackMs), glueRel = coeffFor (rate, shape.releaseMs);

        float glueMax = 0, limitMax = 0;
        double leastGain = 1, punchMaxRatio = 1;
        for (int start = 0; start < n; start += kChunk)
        {
            const int m = std::min (kChunk, n - start);
            float* L = l + start;
            float* R = r + start;
            if constexpr (input != Input::replay)
                updateEq (s, false);

            for (int i = 0; i < m; ++i)
            {
                if constexpr (input == Input::replay)
                {
                    const auto& sample = cache[start + i];
                    // The bypass pair stays at unity, as on the live path.
                    dryL[(size_t) i] = (float) sample[0];
                    dryR[(size_t) i] = (float) sample[1];
                    const double gg = gain.next();
                    L[i] = (float) (sample[0] * gg);
                    R[i] = (float) (sample[1] * gg);
                    continue;
                }
                double x0 = L[i], x1 = R[i];

                // EQ. Keep filter history warm and fade the module per sample.
                // Switching a cut by frequency alone would jump in phase at 10 Hz.
                for (size_t b = 0; b < (size_t) kWarmthBells; ++b)
                {
                    x0 = warm[b][0].process (x0);
                    x1 = warm[b][1].process (x1);
                }
                for (size_t b = 0; b < (size_t) kEqBands; ++b)
                {
                    x0 = eq[b][0].process (x0);
                    x1 = eq[b][1].process (x1);
                }
                const double em = eqWet.next();
                if (em != 1)
                {
                    x0 = em * x0 + (1 - em) * L[i];
                    x1 = em * x1 + (1 - em) * R[i];
                }

                // PUNCH: the gap between a fast and a slow envelope marks the attacks.
                const double p = punchAmount.next();
                const double level = std::max (std::abs (x0), std::abs (x1));
                fastEnv = level + (fastEnv - level) * (level > fastEnv ? fastAtt : fastRel);
                slowEnv = level + (slowEnv - level) * (level > slowEnv ? slowAtt : slowRel);
                double punchTarget = 1;
                if (std::abs (p) > 1e-4 && fastEnv > 1e-5)
                {
                    const double attack = std::clamp (20 * std::log10 ((fastEnv + 1e-9) / (slowEnv + 1e-9)), 0.0, 12.0);
                    // Even stationary sines leave a 1-1.8 dB gap between these two
                    // asymmetric followers. Open the detector gradually above that floor.
                    const double onset = std::clamp ((attack - 1.8) / 2.0, 0.0, 1.0);
                    punchTarget = fromDb (p * 0.75 * attack * onset);
                }
                punchGain = punchTarget + (punchGain - punchTarget) * punchSmooth;
                x0 *= punchGain;
                x1 *= punchGain;
                if (meters.punchMeter != nullptr)
                    meters.punchMeter->push ((float) level, (float) (level * punchGain));
                punchMaxRatio = std::max (punchMaxRatio, std::max (punchGain, 1 / punchGain));

                // GLUE: a stereo-linked RMS compressor whose threshold follows the section's level.
                const double gm = glueMix.next();
                const double th = glueThresh.next();
                const double mid = 0.5 * (x0 + x1);
                const double hp = glueHp[0].process (mid);
                const double det = s.glueScHp ? hp : mid;
                glueMs = det * det + (glueMs - det * det) * glueMsCoeff;
                const double levelDb = 10 * std::log10 (glueMs + 1e-12) + 3.0;
                const double target = gm * glueGainDb (levelDb, th, shape);
                glueGr = target + (glueGr - target) * (target < glueGr ? glueAtt : glueRel);
                const double makeup = -gm * 0.6 * glueMakeup.next();
                const double g = fromDb (glueGr + makeup);
                x0 *= g;
                x1 *= g;
                glueMax = std::max (glueMax, (float) -glueGr);

                // STEREO: the side in four bands, each with its own gain; off, a clean path (no phase).
                {
                    const double M = 0.5 * (x0 + x1), S = 0.5 * (x0 - x1);
                    double b0, h0, b1, h1, b2, b3;
                    splits[0].split (S, b0, h0);
                    splits[1].split (h0, b1, h1);
                    splits[2].split (h1, b2, b3);
                    b0 = lowPhase[1].process (lowPhase[0].process (b0));
                    b1 = lowMidPhase.process (b1);
                    const double M2 = midPhase[2].process (midPhase[1].process (midPhase[0].process (M)));
                    const double S2 = b0 * side[0].next() + b1 * side[1].next() + b2 * side[2].next() + b3 * side[3].next();
                    const double sm = stereoMix.next();
                    // The clean path waits as long as nothing: the all-passes delay no sample, so the two
                    // paths only differ in phase, and the switch fades over 30 ms.
                    x0 = sm * (M2 + S2) + (1 - sm) * x0;
                    x1 = sm * (M2 - S2) + (1 - sm) * x1;
                }

                if constexpr (input == Input::record)
                    cache[start + i] = { x0, x1 };

                // Only the wet pair sees GAIN and DRIVE. Keep the limiter warm
                // even in bypass so either direction can fade from any sample.
                dryL[(size_t) i] = (float) x0;
                dryR[(size_t) i] = (float) x1;
                const double gg = gain.next();
                L[i] = (float) (x0 * gg);
                R[i] = (float) (x1 * gg);
            }

            // DRIVE: oversampled tanh. Always through the oversampler, so the latency never moves.
            {
                float* channels[] = { L, R, dryL.data(), dryR.data() };
                juce::dsp::AudioBlock<float> block (channels, 4, (size_t) m);
                auto up = oversampling->processSamplesUp (block);
                const int um = (int) up.getNumSamples();
                for (int i = 0; i < um; ++i)
                {
                    // The smoother advances once per host sample.
                    const double h = 1.25 * ((i & (driveFactor - 1)) == 0 ? drive.next() : drive.value);
                    for (size_t c = 0; c < 2; ++c)
                    {
                        float* ch = up.getChannelPointer (c);
                        if (h > 1e-4)
                            ch[i] = (float) (std::tanh (h * ch[i]) / h);
                    }
                }
                oversampling->processSamplesDown (block);
            }

            // Detect after DRIVE. Reconstruct and limit only the wet pair.
            const double amount = s.eqOn && s.limitOn ? std::min (1.0, s.eqMix) : 0;
            const bool detect = presence.needed (s.presenceRatio > 0 && rate >= 16000);
            // LIMIT: lookahead brickwall on the (true) peaks, instant attack, smooth release.
            for (int i = 0; i < m; ++i)
            {
                const double lm = limitMix.next();
                const double c = ceiling.next();
                const float by0 = bypassDelayL.push (dryL[(size_t) i]), by1 = bypassDelayR.push (dryR[(size_t) i]);
                float in0 = L[i], in1 = R[i];
                if (detect)
                    presence.process (in0, in1, s.presenceRatio, amount);
                // Align both detector modes to the same sample of audio.
                const double truePk = compactDetector
                    ? std::max (shortPeak[0].push (in0), shortPeak[1].push (in1))
                    : std::max (peak[0].push (in0, peakKernel), peak[1].push (in1, peakKernel));
                const float a0 = alignDelay[0].push (in0), a1 = alignDelay[1].push (in1);
                const double pk = truePeakTail > 0 ? truePk : std::max (std::abs (a0), std::abs (a1));
                if (! s.truePeak && truePeakTail > 0)
                    --truePeakTail;
                // On a drop start the lookahead ramp immediately, but leave the
                // output clamp smooth for samples already in the audio delay.
                const double threshold = std::min (c, ceiling.target);
                const double required = pk > threshold ? threshold / pk : 1.0;
                // A short peak takes the fast path. Repeated bass crests charge the slower
                // envelope, keeping gain steady through the intervening zero crossings.
                const double held = bodyHold.push (required);
                body = held + (body - held) * (held < body ? bodyAttack : bodyRelease);
                fast = std::min (required, fast + (1 - fast) * (1 - fastRelease));
                const double g = box.push (attackHold.push (std::min (fast, body)));
                // The box ramp reaches the requested gain as that sample exits the delay.
                const float d0 = limitDelay[0].push (a0);
                const float d1 = limitDelay[1].push (a1);
                double y0 = d0 * g, y1 = d1 * g;
                y0 = std::clamp (y0, -c, c);
                y1 = std::clamp (y1, -c, c);
                L[i] = (float) (lm * y0 + (1 - lm) * by0);
                R[i] = (float) (lm * y1 + (1 - lm) * by1);
                if (restart > 0)
                {
                    // Fade the last output to zero while the delay refills, then
                    // bring in the first new samples. Never replay buffered audio.
                    const double t = (double) --restart / latency() - 1;
                    const double fade = t * t * (3 - 2 * std::abs (t));
                    L[i] = (float) (fade * (t > 0 ? tailL : L[i]));
                    R[i] = (float) (fade * (t > 0 ? tailR : R[i]));
                }
                if (lm == 1)
                    leastGain = std::min (leastGain, g);
                else if (lm > 0)
                    limitMax = std::max (limitMax, (float) (-toDb (std::max (g, 1e-6)) * lm));
            }
        }
        lastL = l[n - 1];
        lastR = r[n - 1];
        meters.presenceDb = (float) presence.reduction;
        meters.glueGrDb = std::max (meters.glueGrDb, glueMax);
        meters.limitGrDb = std::max ({ meters.limitGrDb, limitMax, (float) -toDb (std::max (leastGain, 1e-6)) });
        meters.punchDb = std::max (meters.punchDb, (float) toDb (punchMaxRatio));
    }
};

MasterChain::MasterChain() : impl (std::make_unique<Impl>()) {}
MasterChain::~MasterChain() = default;

void MasterChain::prepare (double sampleRate, int /*maxBlock*/)
{
    impl->prepare (sampleRate);
    latencySamples = impl->latency();
}

void MasterChain::reset()
{
    impl->reset();
}

void MasterChain::snapTo (const ChainSettings& s) { impl->snapTo (s); }

void MasterChain::process (float* left, float* right, int n, const ChainSettings& s, ChainMeters& meters) noexcept
{
    impl->process<Impl::Input::live> (left, right, n, s, meters, nullptr);
}

void MasterChain::processOffline (float* left, float* right, int n, const ChainSettings& s, PreGain* cache, bool replay)
{
    ChainMeters unused;
    if (replay)
        impl->process<Impl::Input::replay> (left, right, n, s, unused, cache);
    else
        impl->process<Impl::Input::record> (left, right, n, s, unused, cache);
}

} // namespace mst
