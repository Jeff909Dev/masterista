#include "Assistant.h"
#include "Warmth.h"

#include <algorithm>
#include <cmath>
#include <future>
#include <map>
#include <numbers>
#include <numeric>

namespace mst
{

namespace
{
    // Mastering moves: 60 % of the way, never inside the goal's range, +3 / -4 dB per band at most.
    constexpr double kAlpha = 0.6, kMaxBoost = 3, kMaxCut = -4;

    double weightOf (int third)
    {
        const double f = thirdCentre (third);
        return f >= 40 && f <= 12000 ? 1.0 : 0.3;
    }

    double powerSum (const ThirdCurve& db, double lo, double hi)
    {
        double sum = 0;
        for (int t = 0; t < kThirds; ++t)
            if (const double f = thirdCentre (t); f >= lo && f < hi)
                sum += std::pow (10.0, db[(size_t) t] / 10);
        return sum;
    }

    // Approximate the power reaching a unity-peak band-pass from the goal's
    // thirds. Use the same frequency warping as the filters in the chain.
    double detectorPower (const ThirdCurve& tone, double f, double q, double rate)
    {
        const double g = std::tan (std::numbers::pi * f / rate);
        double sum = 0;
        for (int i = 0; i < kThirds && thirdCentre (i) < 0.5 * rate; ++i)
        {
            const double w = std::tan (std::numbers::pi * thirdCentre (i) / rate) / g;
            const double v = (w - 1 / w) * q;
            sum += std::pow (10.0, tone[(size_t) i] / 10) / (1 + v * v);
        }
        return sum;
    }

    // On the club captures the 50–79 Hz thirds average about 5 dB above
    // 100–200 Hz. Protect the body only when the upper bass is also too
    // strong in its own right. A missing fundamental alone is not enough.
    double bassFocus (const SectionAnalysis& a, const Preset& goal)
    {
        const auto upper = [] (const ThirdCurve& x) { return (x[7] + x[8] + x[9] + x[10]) / 4; };
        const auto& x = a.tone;
        const double excess = upper (x) - upper (goal.tone);
        const double gap = (x[4] + x[5] + x[6]) / 3 - upper (x);
        return std::clamp (std::min ((excess - 2) / 2, (4 - gap) / 1.5), 0.0, 1.0);
    }

    // At the top of a low-mid dip, move an existing boost down one third
    // to protect the adjacent, already balanced third.
    void refineLowMid (EqBand& band, size_t centre, const ThirdCurve& heard, const ThirdCurve& goal, double floor)
    {
        const auto error = [&] (size_t t) { return heard[t] - goal[t]; };
        if (error (13) > -1.5 || heard[centre - 1] < floor)
            return;
        const double dip = std::min (-error (centre - 1), -error (centre));
        if (dip > 1 && error (centre + 1) >= 0)
        {
            const double shift = std::clamp ((dip - 1) / 0.75, 0.0, 1.0);
            band.freq = std::round (std::lerp (band.freq, thirdCentre ((int) centre - 1), shift));
        }
        else if (dip > 1.5 && error (centre + 1) < -1.5)
            band.gain = std::min (kMaxBoost, band.gain + 0.3);
    }

    // Refine existing moves only. A hole at 2 kHz can coexist with too much
    // 4–5 kHz. A wide cut across both also lowers the normalising mean.
    void refineClubPresence (ChainSettings& s, const ThirdCurve& heard, const ThirdCurve& goal, double floor)
    {
        const auto error = [&] (size_t t) { return heard[t] - goal[t]; };
        const double excess = 0.5 * (error (23) + error (24));
        const double edge = std::clamp ((excess - 0.75) / 0.5, 0.0, 1.0);
        if (edge == 0 || error (23) <= 0 || error (24) <= 0)
            return;

        const auto move = [] (EqBand& b, double amount, double freq, double gain, double q)
        {
            b.freq = std::round (std::lerp (b.freq, freq, amount));
            b.gain = std::round (10 * std::clamp (b.gain + amount * gain, kMaxCut, kMaxBoost)) / 10;
            b.q = std::round (100 * std::lerp (b.q, q, amount)) / 100;
        };
        double fill = 0;
        bool hasCut = false;
        for (size_t i = 2; i <= 5; ++i)
        {
            auto& bell = s.bands[i];
            if (bell.freq >= 1900 && bell.freq <= 2600 && bell.gain > 0
                && heard[20] >= floor && heard[21] >= floor && error (20) < -2 && error (21) < -2)
            {
                const double deficit = -0.5 * (error (20) + error (21));
                fill = edge * std::clamp ((deficit - 3) / 3, 0.0, 1.0);
                move (bell, fill, 2200, 1.5, 1.5);
            }
            if (bell.freq >= 3900 && bell.freq <= 5100 && bell.gain < 0)
            {
                // Keep the cut off the hats and the lower part of the click.
                hasCut = true;
                if (bell.q < 1.35)
                    move (bell, edge, 4300, -0.7, 1.35);
                else if (fill > 0)
                    move (bell, fill, 4500, -1.0, 2.0);
            }
        }
        if (fill == 0)
            return;

        // The boost also feeds the presence detector's midrange reference.
        // Recover up to 1 dB of sensitivity, leaving the DSP floors intact.
        s.presenceRatio *= std::pow (10.0, -fill / 10);
        auto& shelf = s.bands.back();
        if (shelf.freq == 6000 && shelf.gain < 0 && error (25) > 0 && error (26) > 0)
        {
            // Confirm the excess above 10 kHz independently. A shallower
            // transition also reaches the edge when all four bells are busy.
            const double air = std::clamp (std::min (error (28), error (29)) - 1.5, 0.0, 1.0);
            move (shelf, fill * air, 8000, hasCut ? -1.6 : -1.8, hasCut ? 0.6 : 0.4);
        }
    }

    /** The response of one band per dB of its gain, at every third (its shape for least squares). */
    ThirdCurve unitResponse (BandType type, double freq, double gain, double q, double rate)
    {
        const double g = std::abs (gain) < 0.5 ? 6.0 : gain;
        ThirdCurve u {};
        for (int t = 0; t < kThirds; ++t)
            u[(size_t) t] = bandResponseDb (type, freq, g, q, thirdCentre (t), rate) / g;
        return u;
    }

    /** Solves the small symmetric system a x = b in place (Gaussian elimination with pivoting). */
    std::vector<double> solve (std::vector<std::vector<double>> a, std::vector<double> b)
    {
        const size_t n = b.size();
        for (size_t c = 0; c < n; ++c)
        {
            size_t pivot = c;
            for (size_t r = c + 1; r < n; ++r)
                if (std::abs (a[r][c]) > std::abs (a[pivot][c]))
                    pivot = r;
            std::swap (a[c], a[pivot]);
            std::swap (b[c], b[pivot]);
            if (std::abs (a[c][c]) < 1e-12)
                continue;
            for (size_t r = c + 1; r < n; ++r)
            {
                const double k = a[r][c] / a[c][c];
                for (size_t j = c; j < n; ++j)
                    a[r][j] -= k * a[c][j];
                b[r] -= k * b[c];
            }
        }
        std::vector<double> x (n, 0);
        for (size_t c = n; c-- > 0;)
        {
            if (std::abs (a[c][c]) < 1e-12)
                continue;
            double s = b[c];
            for (size_t j = c + 1; j < n; ++j)
                s -= a[c][j] * x[j];
            x[c] = s / a[c][c];
        }
        return x;
    }

    double percentile (std::vector<double> v, double p)
    {
        if (v.empty())
            return -60;
        const auto k = (size_t) std::clamp (p * (double) (v.size() - 1), 0.0, (double) (v.size() - 1));
        std::nth_element (v.begin(), v.begin() + (long) k, v.end());
        return v[k];
    }
}

SectionAnalysis analyseSection (const Section& s)
{
    SectionAnalysis a;
    const int n = s.size();
    a.seconds = s.seconds();
    a.sampleRate = s.sampleRate;
    if (n == 0)
        return a;
    auto loudness = std::async (std::launch::async, [&s, n] { return measure (s.left.data(), s.right.data(), n, s.sampleRate); });
    a.spectrum = analyseSpectrum (s.left.data(), s.right.data(), n, s.sampleRate);
    a.tone = normalised (a.spectrum.total);

    const auto loud = loudness.get();
    a.maxShortTerm = std::isfinite (loud.maxShortTerm) ? loud.maxShortTerm : loud.integrated;
    a.integrated = loud.integrated;
    a.truePeak = loud.truePeak;
    a.psr = a.truePeak - a.maxShortTerm;

    const std::array<double, kStereoBands + 1> edges { 20, kStereoSplits[0], kStereoSplits[1], kStereoSplits[2], 20001 };
    for (size_t b = 0; b < (size_t) kStereoBands; ++b)
    {
        const double m = powerSum (a.spectrum.mid, edges[b], edges[b + 1]), sd = powerSum (a.spectrum.side, edges[b], edges[b + 1]);
        a.side[b] = 10 * std::log10 ((sd + 1e-20) / (m + 1e-20));
    }

    double lr = 0, ll = 0, rr = 0;
    for (int i = 0; i < n; ++i)
    {
        lr += (double) s.left[(size_t) i] * s.right[(size_t) i];
        ll += (double) s.left[(size_t) i] * s.left[(size_t) i];
        rr += (double) s.right[(size_t) i] * s.right[(size_t) i];
    }
    a.correlation = ll > 0 && rr > 0 ? lr / std::sqrt (ll * rr) : 1;

    // The glue's detector, as MasterChain runs it (high-passed mid, 5 ms RMS, +3 dB), and its loud level.
    Svf hp;
    hp.set (BandType::lowCut, 250, 0, 0.707, s.sampleRate);
    const double coeff = std::exp (-1.0 / (s.sampleRate * 0.005));
    double ms = 0;
    std::vector<double> frames;
    const int frame = std::max (1, (int) (s.sampleRate * 0.01));
    double frameMax = -120;
    for (int i = 0; i < n; ++i)
    {
        const double x = hp.process (0.5 * (s.left[(size_t) i] + s.right[(size_t) i]));
        ms = x * x + (ms - x * x) * coeff;
        frameMax = std::max (frameMax, 10 * std::log10 (ms + 1e-12) + 3);
        if ((i + 1) % frame == 0)
        {
            if (frameMax > -60)
                frames.push_back (frameMax);
            frameMax = -120;
        }
    }
    a.glueRef = percentile (frames, 0.9);
    return a;
}

std::array<EqBand, kEqBands> fitEq (const ThirdCurve& measured, const ThirdCurve& target, double rate)
{
    // The correction curve.
    ThirdCurve c {};
    const double loudest = *std::max_element (measured.begin(), measured.end());
    for (int t = 0; t < kThirds; ++t)
    {
        // 60 % of the whole error once the balance leaves the goal's range (research § The assistant's
        // EQ), faded in from half the range so the move never jumps at its edge.
        const double e = target[(size_t) t] - measured[(size_t) t];
        const double tol = Library::tolerance (t);
        double v = kAlpha * e * std::clamp ((std::abs (e) - 0.5 * tol) / (0.5 * tol), 0.0, 1.0);
        if (measured[(size_t) t] < loudest - 40)
            v = std::min (v, 0.0);   // nothing there to lift
        c[(size_t) t] = std::clamp (v, kMaxCut, kMaxBoost);
    }
    ThirdCurve smooth {};
    const auto at = [&c] (int t) { return c[(size_t) std::clamp (t, 0, kThirds - 1)]; };
    for (int t = 0; t < kThirds; ++t)
        smooth[(size_t) t] = 0.1 * at (t - 2) + 0.2 * at (t - 1) + 0.4 * at (t) + 0.2 * at (t + 1) + 0.1 * at (t + 2);
    ThirdCurve residual = smooth;

    struct Fit { BandType type; double freq, q, gain; };
    std::vector<Fit> fits;

    const auto bestShelf = [&] (BandType type, std::initializer_list<double> freqs)
    {
        Fit best { type, *freqs.begin(), 0.7, 0 };
        double bestGain = 0;
        for (const double f : freqs)
        {
            const auto u = unitResponse (type, f, 6, 0.7, rate);
            double num = 0, den = 0;
            for (int t = 0; t < kThirds; ++t)
            {
                const double w = weightOf (t);
                num += w * u[(size_t) t] * residual[(size_t) t];
                den += w * u[(size_t) t] * u[(size_t) t];
            }
            if (den <= 0)
                continue;
            const double reduction = num * num / den;
            if (reduction > bestGain)
            {
                bestGain = reduction;
                best = { type, f, 0.7, num / den };
            }
        }
        const auto u = unitResponse (type, best.freq, best.gain, best.q, rate);
        for (int t = 0; t < kThirds; ++t)
            residual[(size_t) t] -= best.gain * u[(size_t) t];
        fits.push_back (best);
    };
    bestShelf (BandType::lowShelf, { 60, 80, 100, 125, 160, 200 });
    bestShelf (BandType::highShelf, { 6000, 8000, 10000, 12000 });

    // Up to four bells, greedily on the largest weighted residual, at least an octave apart.
    std::vector<int> used;
    for (int k = 0; k < 4; ++k)
    {
        int peak = -1;
        double peakValue = 0.5;
        for (int t = 0; t < kThirds; ++t)
        {
            const double f = thirdCentre (t);
            if (f < 40 || f > 12000)
                continue;
            if (std::any_of (used.begin(), used.end(), [t] (int u) { return std::abs (u - t) < 3; }))
                continue;
            if (std::abs (residual[(size_t) t]) > peakValue)
            {
                peakValue = std::abs (residual[(size_t) t]);
                peak = t;
            }
        }
        if (peak < 0)
            break;
        const double g = residual[(size_t) peak];
        int lo = peak, hi = peak;
        while (lo > 0 && residual[(size_t) lo - 1] * g > 0 && std::abs (residual[(size_t) lo - 1]) >= std::abs (g) / 2)
            --lo;
        while (hi < kThirds - 1 && residual[(size_t) hi + 1] * g > 0 && std::abs (residual[(size_t) hi + 1]) >= std::abs (g) / 2)
            ++hi;
        const double fc = thirdCentre (peak);
        const double fLo = thirdCentre (lo) * std::pow (10.0, -0.05), fHi = thirdCentre (hi) * std::pow (10.0, 0.05);
        const double q = std::clamp (fc / (fHi - fLo), 0.5, 2.0);
        const auto u = unitResponse (BandType::bell, fc, g, q, rate);
        for (int t = 0; t < kThirds; ++t)
            residual[(size_t) t] -= g * u[(size_t) t];
        fits.push_back ({ BandType::bell, fc, q, g });
        used.push_back (peak);
    }

    // Refine every gain together by weighted least squares on the exact responses, twice.
    for (int pass = 0; pass < 2; ++pass)
    {
        const size_t n = fits.size();
        std::vector<ThirdCurve> u (n);
        for (size_t k = 0; k < n; ++k)
            u[k] = unitResponse (fits[k].type, fits[k].freq, fits[k].gain, fits[k].q, rate);
        std::vector<std::vector<double>> a (n, std::vector<double> (n, 0));
        std::vector<double> b (n, 0);
        for (int t = 0; t < kThirds; ++t)
        {
            const double w = weightOf (t);
            for (size_t i = 0; i < n; ++i)
            {
                b[i] += w * u[i][(size_t) t] * smooth[(size_t) t];
                for (size_t j = 0; j < n; ++j)
                    a[i][j] += w * u[i][(size_t) t] * u[j][(size_t) t];
            }
        }
        // A ridge, so two overlapping bands never fight each other into a zig-zag of big moves.
        double wsum = 0;
        for (int t = 0; t < kThirds; ++t)
            wsum += weightOf (t);
        for (size_t i = 0; i < n; ++i)
            a[i][i] += 0.05 * wsum;
        const auto g = solve (a, b);
        for (size_t k = 0; k < n; ++k)
            fits[k].gain = std::clamp (g[k], kMaxCut, kMaxBoost);
    }

    std::array<EqBand, kEqBands> bands {};
    bands[0] = { true, 20, 0, 0.7 };
    std::array<double, 4> spare { 250, 800, 2500, 5000 };
    std::vector<Fit> bells;
    for (const auto& f : fits)
    {
        const double gain = std::abs (f.gain) < 0.3 ? 0.0 : std::round (f.gain * 10) / 10;
        if (f.type == BandType::lowShelf)
            bands[1] = { true, f.freq, gain, 0.7 };
        else if (f.type == BandType::highShelf)
            bands[6] = { true, f.freq, gain, 0.7 };
        else
            bells.push_back ({ f.type, f.freq, f.q, gain });
    }
    std::sort (bells.begin(), bells.end(), [] (const Fit& x, const Fit& y) { return x.freq < y.freq; });
    for (size_t k = 0; k < 4; ++k)
    {
        if (k < bells.size())
            bands[k + 2] = { true, std::round (bells[k].freq), bells[k].gain, std::round (bells[k].q * 100) / 100 };
        else
            bands[k + 2] = { true, spare[k], 0, 1 };
    }
    // Spare bells must stay in frequency order with the fitted ones.
    std::sort (bands.begin() + 2, bands.begin() + 6, [] (const EqBand& x, const EqBand& y) { return x.freq < y.freq; });
    // Rumble far above the goal moves the low cut up.
    if (measured[0] - target[0] > 6)
        bands[0].freq = 28;
    return bands;
}

ChainSettings suggest (const SectionAnalysis& a, const Preset& goal, const ChainSettings& current, const Locks& locks)
{
    ChainSettings s = current;
    const double rate = a.sampleRate;

    if (! locks.eq)
    {
        s.eqOn = true;
        s.eqMix = 1;
        s.warmthBells = kFlatWarmth;   // the amount is the producer's taste and stays; tailor refits the bells
        s.presenceRatio = 0;
        s.bands = a.spectrum.valid ? fitEq (a.tone, goal.tone, rate) : std::array<EqBand, kEqBands> {};
        if (! a.spectrum.valid)
        {
            const std::array<double, kEqBands> freqs { 20, 100, 250, 800, 2500, 5000, 10000 };
            for (size_t b = 0; b < (size_t) kEqBands; ++b)
                s.bands[b] = { true, freqs[b], 0, b == 0 || b == 1 || b == 6 ? 0.7 : 1.0 };
        }
    }

    if (! locks.punch)
    {
        // An open mix may lose much of its peak contrast at the requested
        // loudness. Discount up to 4 dB of that openness once the expected
        // reduction exceeds 3 dB. A locked LIMIT need not follow this goal.
        s.punchOn = true;
        double psr = a.psr;
        double support = 0;
        if (a.spectrum.valid && ! locks.limit && goal.punch > 0)
        {
            const double target = kLoudnessTargets[(size_t) nearestLoudness (goal.loudness)];
            const double available = goal.ceiling - target;
            const double loss = a.psr - available;
            psr -= std::clamp (loss - 3.0, 0.0, 4.0);
            // A more selective bass cut leaves more body behind each hit.
            if (goal.usesClubCurve && target >= -8 && ! locks.eq)
                support = 0.15 * bassFocus (a, goal) * std::clamp ((loss - 3) / 2, 0.0, 1.0);
        }
        s.punch = std::clamp (goal.punch + std::clamp ((12 - psr) * 0.05, -0.15, 0.25) + support, -1.0, 1.0);
        s.punch = std::round (s.punch * 100) / 100;
    }

    if (! locks.glue)
    {
        s.glueOn = goal.glueGr > 0.05;
        s.glueMode = goal.glueMode;
        s.glueScHp = true;
        s.glueRef = a.glueRef;
        // The amount whose static curve takes the goal's gain reduction off the section's loud level.
        const auto shape = glueShape (goal.glueMode);
        double lo = 0, hi = 1;
        for (int i = 0; i < 30; ++i)
        {
            const double mid = 0.5 * (lo + hi);
            const double gr = -glueGainDb (a.glueRef + 2, glueThreshold (a.glueRef, mid), shape);
            (gr < goal.glueGr ? lo : hi) = mid;
        }
        s.glueAmount = std::round (0.5 * (lo + hi) * 100) / 100;
    }

    if (! locks.stereo)
    {
        s.stereoOn = true;
        for (size_t b = 0; b < (size_t) kStereoBands; ++b)
        {
            const double want = goal.stereo[b];
            double v = 0;
            if (want <= -50)
                v = kSideMonoDb;
            else if (std::isfinite (want) && a.spectrum.valid)   // nothing measured: leave the width alone
            {
                // The low bands only ever narrow; the upper ones open or narrow, gently.
                const double move = 0.6 * (want - a.side[b]);
                const double narrow = b == 2 && goal.usesClubCurve && goal.loudness >= -8 ? -4.5 : -3.0;
                v = b < 2 ? std::clamp (move, -6.0, 0.0) : std::clamp (move, narrow, 3.0);
                v = std::round (v * 2) / 2;
            }
            s.sideDb[b] = v;
        }
    }

    if (! locks.limit)
    {
        s.limitOn = true;
        s.drive = std::round (goal.drive * 100) / 100;
        s.ceilingDb = goal.ceiling;
        s.truePeak = true;
    }
    return s;
}

namespace
{
    // One workspace per solve, never touched by processBlock. Keep both trips through the
    // section: the stateful filters at the start of the second trip differ from the first.
    struct Render
    {
        explicit Render (const Section& input) : section (input), left (input.left.size()), right (input.right.size()) {}

        const Section& section;
        std::vector<float> left, right;
        std::vector<MasterChain::PreGain> cache;
        BufferLoudness levels;
        int latency = 0;

        double run (const ChainSettings& settings, bool reuse = false)
        {
            constexpr int block = 1024;
            const bool replay = reuse && ! cache.empty();
            if (reuse && ! replay)
                cache.resize (2 * left.size());
            MasterChain chain;
            chain.prepare (section.sampleRate, block);
            chain.snapTo (settings);
            latency = chain.latency();
            ChainMeters meters;
            for (int pass = 0; pass < 2; ++pass)
                for (int i = 0; i < section.size(); i += block)
                {
                    const int k = std::min (block, section.size() - i);
                    auto* l = left.data() + i;
                    auto* r = right.data() + i;
                    if (! replay)
                    {
                        std::copy_n (section.left.data() + i, k, l);
                        std::copy_n (section.right.data() + i, k, r);
                    }
                    if (reuse)
                        chain.processOffline (l, r, k, settings, cache.data() + pass * section.size() + i, replay);
                    else
                        chain.process (l, r, k, settings, meters);
                }
            levels = measure (left.data(), right.data(), section.size(), section.sampleRate);
            return std::isfinite (levels.maxShortTerm) ? levels.maxShortTerm : levels.integrated;
        }

        ThirdCurve tone() const
        {
            return normalised (analyseSpectrum (left.data(), right.data(), section.size(), section.sampleRate).total);
        }

        /** The master of the section sample for sample: the second trip lags its input by the chain's
            latency, and its first samples are the section's end from the first trip. */
        std::array<std::vector<float>, 2> aligned() const
        {
            std::array<std::vector<float>, 2> out;
            for (auto [from, to] : { std::pair { &left, &out[0] }, std::pair { &right, &out[1] } })
            {
                to->resize (from->size());
                std::rotate_copy (from->begin(), from->begin() + std::min (latency, (int) from->size()), from->end(), to->begin());
            }
            return out;
        }
    };

    // The knee: one more dB of GAIN must still buy 0.1 LU at the loudest 3 s. On the lab mixes every goal
    // at its own DRIVE solves steeper than that (0.14 LU at the least with club goals at -7, 0.47 at -9);
    // with DRIVE off they reach it near 6 dB of average reduction, the most mastering guides allow.
    constexpr double kKneeLu = 0.1;

    GainSolution solve (Render& render, ChainSettings s, double target, FitStage stage, const FitProgress& progress)
    {
        GainSolution out;
        if (render.section.size() == 0)
            return out;
        int passes = 0;
        double previous = std::numeric_limits<double>::quiet_NaN(), achieved = -70;
        const auto at = [&] (double g)
        {
            s.gainDb = std::clamp (g, -12.0, 30.0);
            if (s.gainDb != previous)
            {
                achieved = render.run (s, true);
                previous = s.gainDb;
                if (progress)
                    progress (stage, ++passes);
            }
            return achieved;
        };
        // A locked, bypassed LIMIT still permits fitting EQ. Measure the unity
        // branch once, without looking for a gain that cannot affect its output.
        if (! s.limitOn)
        {
            const double level = at (s.gainDb);
            return { s.gainDb, level, std::abs (level - target) <= 0.1 };
        }
        const double flat = at (0);
        double g0 = std::clamp (target - flat, -12.0, 30.0), f0 = at (g0) - target;
        double g1 = std::clamp (g0 - f0, -12.0, 30.0), f1 = at (g1) - target;
        for (int i = 0; i < 8 && std::abs (f1) > 0.05; ++i)
        {
            double next = std::abs (f1 - f0) > 1e-6 ? g1 - f1 * (g1 - g0) / (f1 - f0) : g1 - f1;
            // The limiter flattens the curve near the ceiling: never step more than 6 dB at once.
            next = std::clamp (next, g1 - 6, g1 + 6);
            next = std::clamp (next, -12.0, 30.0);
            g0 = g1;
            f0 = f1;
            g1 = next;
            f1 = at (g1) - target;
            if (g1 >= 30.0 && f1 < 0)
                break;
        }
        out.gainDb = std::round (g1 * 100) / 100;
        // Past the knee LIMIT takes nearly all of each dB and only crushes the master: stop there, a
        // quarter dB (0.025 LU) under it, and let the goal read as missed.
        const auto buys = [&] (double g) { const double below = at (g - 1); return at (g) - below >= kKneeLu; };
        if (out.gainDb > -11 && ! buys (out.gainDb))
        {
            double lo = -11, hi = out.gainDb;
            while (hi - lo > 0.25)
                (buys (0.5 * (lo + hi)) ? lo : hi) = 0.5 * (lo + hi);
            out.gainDb = std::round (lo * 100) / 100;
        }
        // The last trial can differ from the gain actually applied by up to 0.005 dB.
        // Measure the rounded setting, and reuse its output for the spectrum.
        out.achieved = at (out.gainDb);
        out.reached = std::abs (out.achieved - target) <= 0.1;
        return out;
    }
}

double masterLoudness (const Section& section, const ChainSettings& settings)
{
    return Render (section).run (settings);
}

GainSolution solveGain (const Section& section, ChainSettings settings, double target)
{
    Render render (section);
    return solve (render, settings, target, FitStage::loudness, {});
}

ThirdCurve masterTone (const Section& section, const ChainSettings& settings)
{
    Render render (section);
    render.run (settings);
    return render.tone();
}

Tailored tailor (const Section& section, const SectionAnalysis& a, const Preset& goal, ChainSettings s, double target,
                 bool refineEq, const FitProgress& progress, bool measureOnly)
{
    Tailored out;
    const bool fitting = refineEq && a.spectrum.valid && ! measureOnly;
    if (fitting)
    {
        s.presenceRatio = 0;
        // The master is fitted as it plays without WARMTH: the bells are fitted on it afterwards.
        s.warmthBells = kFlatWarmth;
        Render first (section);
        s.gainDb = solve (first, s, target, FitStage::eq, progress).gainDb;
        if (progress)
            progress (FitStage::dynamics, 0);
        // What the rest of the chain does to the balance (glue, punch, drive and limiter move it too):
        // the master's balance minus the mix's and the EQ's own curve. The EQ is fitted again for the
        // mix as the chain will leave it, then the gain solved again.
        const auto heard = first.tone();
        ThirdCurve predicted {};
        for (int t = 0; t < kThirds; ++t)
        {
            double eq = 0;
            for (size_t b = 0; b < (size_t) kEqBands; ++b)
                if (s.eqOn && s.bands[b].on)
                    eq += bandResponseDb (kBandTypes[b], s.bands[b].freq, kBandTypes[b] == BandType::lowCut ? 0 : s.bands[b].gain * s.eqMix,
                                          s.bands[b].q, thirdCentre (t), a.sampleRate);
            const double shift = heard[(size_t) t] - (a.tone[(size_t) t] + eq);
            predicted[(size_t) t] = a.tone[(size_t) t] + shift;
        }
        s.bands = fitEq (normalised (predicted), goal.tone, a.sampleRate);
        const double floor = *std::max_element (heard.begin(), heard.end()) - 40;
        for (size_t b = 1; b < s.bands.size(); ++b)
        {
            auto& band = s.bands[b];
            if (band.gain == 0)
                continue;
            const int centre = std::clamp ((int) std::lround (17 + 10 * std::log10 (band.freq / 1000)), 2, kThirds - 3);
            const auto excess = [&] (int radius)
            {
                double sum = 0;
                for (int t = centre - radius; t <= centre + radius; ++t)
                    sum += (heard[(size_t) t] - goal.tone[(size_t) t]) / (2 * radius + 1);
                return sum;
            };
            // Confirm broad cuts over five thirds. Keep the extra trim small
            // on sub fundamentals to protect the body of the note.
            if (band.gain < 0)
            {
                const double trim = std::clamp (0.5 * (excess (2) - 0.5), 0.0, band.freq < 100 ? 0.2 : 0.8);
                band.gain = std::max (kMaxCut, std::round (10 * (band.gain - trim)) / 10);
            }

            // A nearby peak can hide a dip in that wide average. Check one
            // octave locally, reinforcing only a move the fitter already made.
            if (kBandTypes[b] != BandType::bell || band.freq < 100 || band.freq > 3000)
                continue;
            const double error = excess (1);
            const double move = std::clamp (0.75 * (std::abs (error) - 0.75), 0.0, 1.0);
            if (band.gain > 0 && error < 0 && heard[(size_t) centre] >= floor)
            {
                band.gain = std::min (kMaxBoost, std::round (10 * (band.gain + move)) / 10);
                if (goal.usesClubCurve && target >= -8 && s.eqOn && centre >= 14 && centre <= 17)
                    refineLowMid (band, (size_t) centre, heard, goal.tone, floor);
            }
            else if (band.gain < 0 && error > 0 && band.freq < 500)
            {
                band.gain = std::max (kMaxCut, std::round (10 * (band.gain - 0.5 * move)) / 10);
                // When a shelf and a bell both cut the bass, concentrate the
                // second cut on the surplus. Spare more of the neighbouring
                // notes when there is more headroom at the selected target.
                if (goal.usesClubCurve && target >= -8 && s.eqOn && s.limitOn && s.punchOn && s.punch > 0
                    && band.freq >= 125 && band.freq <= 200 && s.bands[1].gain < 0)
                {
                    const double focus = bassFocus (a, goal) * std::clamp ((error - 2) / 1.5, 0.0, 1.0);
                    const double q = 2 + std::clamp ((s.ceilingDb - target - 5.5) / 2, 0.0, 1.0);
                    band.q = std::round (100 * std::lerp (band.q, q, focus)) / 100;
                    band.gain = std::max (kMaxCut, std::round (10 * (band.gain - 0.5 * focus)) / 10);
                }
            }
        }
        // Fit the static curve first, so that it cannot boost against a moving
        // cut. Only arm it on loud masters with excess across 3.16–5.01 kHz.
        if (s.eqOn && s.limitOn && target >= -8 && a.sampleRate >= 16000)
        {
            double excess = 0;
            for (size_t t = 22; t <= 24; ++t)
                excess += (heard[t] - goal.tone[t]) / 3;
            if (excess > 1.5)
            {
                const double high = detectorPower (goal.tone, kPresenceHz, kPresenceQ, a.sampleRate);
                const double mid = detectorPower (goal.tone, kAnchorHz, kAnchorQ, a.sampleRate);
                if (mid > 0 && std::isfinite (high / mid))
                    s.presenceRatio = std::pow (10.0, 2.0 / 10) * (high / mid); // 2 dB above the goal
                if (goal.usesClubCurve && s.presenceRatio > 0 && a.sampleRate >= 32000)
                    refineClubPresence (s, heard, goal.tone, floor);
            }
        }
        // A retuned bell can cross a spare in the same octave.
        if (goal.usesClubCurve && target >= -8)
            std::sort (s.bands.begin() + 2, s.bands.begin() + 6, [] (const EqBand& x, const EqBand& y) { return x.freq < y.freq; });
    }

    auto render = std::make_unique<Render> (section);
    if (measureOnly)
    {
        const double achieved = render->run (s);
        out.solution = { s.gainDb, achieved, std::abs (achieved - target) <= 0.1 };
    }
    else
    {
        out.solution = solve (*render, s, target, FitStage::loudness, progress);
        s.gainDb = out.solution.gainDb;
        if (fitting)
        {
            // WARMTH reads the master just solved. Its bells then play at the knob's amount, and the
            // gain is solved again with them, on a new render: the old one holds audio without them.
            const auto master = render->aligned();
            s.warmthBells = fitWarmth (readWarmth (master[0].data(), master[1].data(), section.size(), section.sampleRate));
            if (s.warmth > 0 && s.warmthBells != kFlatWarmth)
            {
                render = std::make_unique<Render> (section);
                out.solution = solve (*render, s, target, FitStage::loudness, progress);
                s.gainDb = out.solution.gainDb;
            }
        }
    }
    auto& finalRender = *render;
    out.settings = s;
    auto& m = out.measured;
    m.maxShortTerm = out.solution.achieved;
    m.target = target;
    m.truePeak = finalRender.levels.truePeak;
    m.ceiling = s.ceilingDb;
    m.psr = m.truePeak - m.maxShortTerm;
    m.tone = finalRender.tone();
    // Only a miss needs a fallback. Reuse the final pre-gain samples, keep the
    // selected render intact and verify each candidate before offering it.
    if (! measureOnly && s.limitOn && m.maxShortTerm < target - 0.1)
    {
        // The miss is the loudest AUTO goes: the top of GAIN or the knee.
        for (auto it = kLoudnessTargets.rbegin(); it != kLoudnessTargets.rend(); ++it)
        {
            const double candidate = *it;
            if (candidate >= target || candidate > m.maxShortTerm + 0.1)
                continue;
            const auto trial = solve (finalRender, s, candidate, FitStage::loudness, progress);
            const double peak = finalRender.levels.truePeak;
            if (trial.reached && peak <= s.ceilingDb + 0.1
                && peak - trial.achieved >= std::min (6.0, s.ceilingDb - candidate) - 1)
            {
                m.reachableTarget = candidate;
                break;
            }
        }
    }
    return out;
}

Verdict assessMaster (MasterMeasurement master, const SectionAnalysis& mix, const Preset& goal,
                      const ChainSettings& s, const std::optional<MasterMeasurement>& fit)
{
    // Use the goal's own thirds. The nominal 40 Hz centre is actually 39.81 Hz.
    // As in the offline report, average five neighbouring thirds so an individual
    // bass note doesn't decide the verdict. Smooth both sides, including references.
    int end = 3;
    while (end < kThirds && thirdCentre (end) <= 12000 && thirdCentre (end) < mix.sampleRate / 2)
        ++end;
    const auto error = [&] (const ThirdCurve& curve, int t)
    {
        const int lo = std::max (3, t - 2), hi = std::min (end, t + 3);
        double total = 0;
        for (int i = lo; i < hi; ++i)
            total += curve[(size_t) i] - goal.tone[(size_t) i];
        return total / (hi - lo);
    };
    int inside = 0, count = 0, worst = -1;
    double excess = 0;
    for (int t = 3; t < end; ++t)
    {
        const double difference = error (master.tone, t);
        const double outside = std::abs (difference) - Library::tolerance (t);
        ++count;
        if (outside <= 0)
            ++inside;
        else if (outside > std::abs (excess))
        {
            worst = t;
            excess = std::copysign (outside, difference);
        }
    }
    master.toneMatch = 100.0 * inside / std::max (count, 1);
    Verdict verdict { master, {}, fit };
    if (worst < 0)
        return verdict;

    const auto index = (size_t) worst;
    const auto hz = thirdCentre (worst);
    // Pick the control with the strongest response here, including shelves whose
    // corner may be far away. A flat EQ still has a useful nearest shaped band.
    size_t band = 1;
    double strength = 0, response = 0;
    for (size_t b = 1; b < s.bands.size(); ++b)
    {
        const auto& node = s.bands[b];
        const double change = node.on && s.eqOn ? bandResponseDb (kBandTypes[b], node.freq, node.gain * s.eqMix,
                                                                  node.q, hz, mix.sampleRate) : 0;
        const double score = std::max (std::abs (change), 0.1 / (1 + std::abs (std::log2 (node.freq / hz))));
        if (score > strength)
        {
            strength = score;
            band = b;
            response = change;
        }
    }
    const double gain = s.bands[band].gain;
    const double direction = excess < 0 ? -1 : 1;
    const bool cap = excess < 0 ? std::abs (gain - kMaxBoost) < 0.01 : std::abs (gain - kMaxCut) < 0.01;
    const double inputError = error (mix.tone, worst);
    std::string cause = "balance";
    if (fit && (error (master.tone, worst) - error (fit->tone, worst)) * direction > 0.25)
        cause = "edit";
    else if (master.eqLocked)
        cause = "locked";
    else if (! s.eqOn || s.eqMix == 0)
        cause = "off";
    else if (cap && response * direction < -0.5 && s.eqMix == 1)
        cause = "limit";
    else if (excess < 0 && (inputError < -Library::tolerance (worst) - 3
                            || mix.tone[index] < *std::max_element (mix.tone.begin(), mix.tone.end()) - 40))
        cause = "sparse";
    else if (inputError * direction > Library::tolerance (worst))
        cause = "mix";
    verdict.worst = ToneDeviation { hz, excess, (int) band + 1, gain, cause };
    return verdict;
}

std::vector<std::string> rankPresets (const SectionAnalysis& a, const Library& lib, int count)
{
    std::vector<std::pair<double, const Preset*>> scored;
    for (const auto& p : lib.presets)
    {
        double err = 0, wsum = 0;
        for (int t = 0; t < kThirds; ++t)
        {
            const double e = std::abs (p.tone[(size_t) t] - a.tone[(size_t) t]);
            const double over = std::max (0.0, e - 0.5 * Library::tolerance (t));
            err += weightOf (t) * over * over;
            wsum += weightOf (t);
        }
        double d = std::sqrt (err / wsum);
        for (size_t b = 1; b < (size_t) kStereoBands; ++b)
            if (std::isfinite (p.stereo[b]) && p.stereo[b] > -50)
                d += 0.1 * std::abs (p.stereo[b] - a.side[b]);
        d += 0.05 * std::abs ((p.plr + 4) - a.psr);   // a mix sits about 4 dB above its master's PSR
        scored.emplace_back (d, &p);
    }
    std::stable_sort (scored.begin(), scored.end(), [] (const auto& x, const auto& y) { return x.first < y.first; });
    std::vector<std::string> out;
    std::map<std::string, int> perFamily;
    for (const auto& [score, p] : scored)
    {
        if ((int) out.size() >= count)
            break;
        if (perFamily[p->family]++ >= 3)
            continue;
        out.push_back (p->id);
    }
    return out;
}

} // namespace mst
