#include "Params.h"

#include "../analysis/Profiles.h"

namespace mst
{

namespace
{
    const std::array<double, kEqBands> kDefaultFreq { 20, 100, 250, 800, 2500, 5000, 10000 };
    const std::array<const char*, kStereoBands> kStereoNames { "low", "low mid", "high mid", "high" };

    std::vector<ParamSpec> buildSpecs()
    {
        std::vector<ParamSpec> s;
        const auto toggle = [&] (std::string id, std::string name, double def) { s.push_back ({ std::move (id), std::move (name), ParamKind::boolean, 0, 1, def, 1, 0, {} }); };
        const auto number = [&] (std::string id, std::string name, double min, double max, double def, double step = 0, double centre = 0)
        { s.push_back ({ std::move (id), std::move (name), ParamKind::number, min, max, def, step, centre, {} }); };

        toggle ("bypass", "Bypass", 0);
        toggle ("eq.on", "EQ On", 1);
        number ("eq.mix", "EQ Amount", 0, 1.5, 1);
        for (int n = 1; n <= kEqBands; ++n)
        {
            const auto b = "eq." + std::to_string (n);
            const auto name = "EQ " + std::to_string (n);
            const bool shaped = kBandTypes[(size_t) n - 1] != BandType::lowCut;
            toggle (b + ".on", name + " On", 1);
            number (b + ".freq", name + " Frequency", 20, 20000, kDefaultFreq[(size_t) n - 1], 0, 632);
            number (b + ".gain", shaped ? name + " Gain" : name + " Gain (unused)", -12, 12, 0);
            number (b + ".q", name + " Q", 0.3, 6, n == 1 || n == 2 || n == 7 ? 0.7 : 1, 0, 1.34);
        }
        toggle ("punch.on", "Punch On", 1);
        number ("punch.amount", "Punch", -1, 1, 0);
        toggle ("glue.on", "Glue On", 1);
        s.push_back ({ "glue.mode", "Glue Mode", ParamKind::choice, 0, 2, 0, 1, 0, { "light", "dynamic", "tight" } });
        number ("glue.amount", "Glue", 0, 1, 0);
        toggle ("glue.schp", "Glue Sidechain HP", 1);
        toggle ("stereo.on", "Stereo On", 1);
        for (int b = 0; b < kStereoBands; ++b)
            number ("stereo." + std::to_string (b + 1), std::string ("Width ") + kStereoNames[(size_t) b], kSideMonoDb, kSideMaxDb, 0);
        toggle ("limit.on", "Limit On", 1);
        number ("limit.gain", "Gain", -12, 30, 0);
        number ("limit.drive", "Drive", 0, 1, 0);
        number ("limit.ceiling", "Ceiling", -3, 0, -1, 0.1);
        toggle ("limit.tp", "True Peak", 1);
        std::vector<std::string> targets;
        for (const double t : kLoudnessTargets)
            targets.push_back (std::to_string ((int) t));
        s.push_back ({ "limit.target", "Loudness", ParamKind::choice, 0, (double) targets.size() - 1, 3, 1, 0, targets });
        number ("eq.warmth", "Warmth", 0, 1, 0);
        return s;
    }

    juce::String unitOf (const std::string& id)
    {
        if (id.ends_with (".freq")) return "Hz";
        if (id.ends_with (".gain") || id == "limit.gain" || id == "limit.ceiling" || id.starts_with ("stereo.")) return "dB";
        return {};
    }
}

const std::vector<ParamSpec>& paramSpecs()
{
    static const auto specs = buildSpecs();
    return specs;
}

const ParamSpec* findParam (const std::string& id)
{
    for (const auto& s : paramSpecs())
        if (s.id == id)
            return &s;
    return nullptr;
}

juce::AudioProcessorValueTreeState::ParameterLayout createLayout()
{
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    for (const auto& s : paramSpecs())
    {
        const juce::ParameterID pid { s.id, 1 };
        switch (s.kind)
        {
            case ParamKind::boolean:
                layout.add (std::make_unique<juce::AudioParameterBool> (pid, s.name, s.def >= 0.5));
                break;
            case ParamKind::choice:
            {
                juce::StringArray items;
                for (const auto& c : s.choices)
                    items.add (c);
                layout.add (std::make_unique<juce::AudioParameterChoice> (pid, s.name, items, (int) s.def));
                break;
            }
            case ParamKind::number:
            {
                juce::NormalisableRange<float> range ((float) s.min, (float) s.max, (float) s.step);
                if (s.centre > 0)
                    range.setSkewForCentre ((float) s.centre);
                const auto unit = unitOf (s.id);
                layout.add (std::make_unique<juce::AudioParameterFloat> (pid, s.name, range, (float) s.def,
                    juce::AudioParameterFloatAttributes().withLabel (unit)));
                break;
            }
        }
    }
    return layout;
}

void ParamAtomics::bind (juce::AudioProcessorValueTreeState& apvts)
{
    const auto raw = [&apvts] (const std::string& id)
    {
        auto* p = apvts.getRawParameterValue (id);
        jassert (p != nullptr);
        return p;
    };
    bypass = raw ("bypass");
    eqOn = raw ("eq.on");
    eqMix = raw ("eq.mix");
    for (int n = 1; n <= kEqBands; ++n)
    {
        const auto b = "eq." + std::to_string (n);
        eq[(size_t) n - 1] = { raw (b + ".on"), raw (b + ".freq"), raw (b + ".gain"), raw (b + ".q") };
    }
    punchOn = raw ("punch.on");
    punch = raw ("punch.amount");
    glueOn = raw ("glue.on");
    glueMode = raw ("glue.mode");
    glueAmount = raw ("glue.amount");
    glueScHp = raw ("glue.schp");
    stereoOn = raw ("stereo.on");
    for (int b = 0; b < kStereoBands; ++b)
        side[(size_t) b] = raw ("stereo." + std::to_string (b + 1));
    limitOn = raw ("limit.on");
    gain = raw ("limit.gain");
    drive = raw ("limit.drive");
    ceiling = raw ("limit.ceiling");
    truePeak = raw ("limit.tp");
    target = raw ("limit.target");
    warmth = raw ("eq.warmth");
}

ChainSettings ParamAtomics::read (double glueRef) const noexcept
{
    const auto on = [] (const std::atomic<float>* p) { return p->load (std::memory_order_relaxed) >= 0.5f; };
    const auto v = [] (const std::atomic<float>* p) { return (double) p->load (std::memory_order_relaxed); };
    ChainSettings s;
    s.eqOn = on (eqOn);
    s.eqMix = v (eqMix);
    s.warmth = v (warmth);
    for (size_t b = 0; b < (size_t) kEqBands; ++b)
        s.bands[b] = { on (eq[b][0]), v (eq[b][1]), v (eq[b][2]), v (eq[b][3]) };
    s.punchOn = on (punchOn);
    s.punch = v (punch);
    s.glueOn = on (glueOn);
    s.glueMode = (GlueMode) std::clamp ((int) std::lround (v (glueMode)), 0, 2);
    s.glueAmount = v (glueAmount);
    s.glueScHp = on (glueScHp);
    s.glueRef = glueRef;
    s.stereoOn = on (stereoOn);
    for (size_t b = 0; b < (size_t) kStereoBands; ++b)
        s.sideDb[b] = v (side[b]);
    s.limitOn = on (limitOn);
    s.gainDb = v (gain);
    s.drive = v (drive);
    s.ceilingDb = v (ceiling);
    s.truePeak = on (truePeak);
    return s;
}

std::vector<std::pair<std::string, double>> paramValues (const ChainSettings& s, bool eq, bool punch, bool glue, bool stereo, bool limit)
{
    std::vector<std::pair<std::string, double>> out;
    if (eq)
    {
        out.emplace_back ("eq.on", s.eqOn ? 1 : 0);
        out.emplace_back ("eq.mix", s.eqMix);
        out.emplace_back ("eq.warmth", s.warmth);
        for (int n = 1; n <= kEqBands; ++n)
        {
            const auto& band = s.bands[(size_t) n - 1];
            const auto b = "eq." + std::to_string (n);
            out.emplace_back (b + ".on", band.on ? 1 : 0);
            out.emplace_back (b + ".freq", band.freq);
            out.emplace_back (b + ".gain", band.gain);
            out.emplace_back (b + ".q", band.q);
        }
    }
    if (punch)
    {
        out.emplace_back ("punch.on", s.punchOn ? 1 : 0);
        out.emplace_back ("punch.amount", s.punch);
    }
    if (glue)
    {
        out.emplace_back ("glue.on", s.glueOn ? 1 : 0);
        out.emplace_back ("glue.mode", (double) (int) s.glueMode);
        out.emplace_back ("glue.amount", s.glueAmount);
        out.emplace_back ("glue.schp", s.glueScHp ? 1 : 0);
    }
    if (stereo)
    {
        out.emplace_back ("stereo.on", s.stereoOn ? 1 : 0);
        for (int b = 0; b < kStereoBands; ++b)
            out.emplace_back ("stereo." + std::to_string (b + 1), s.sideDb[(size_t) b]);
    }
    if (limit)
    {
        out.emplace_back ("limit.on", s.limitOn ? 1 : 0);
        out.emplace_back ("limit.drive", s.drive);
        out.emplace_back ("limit.ceiling", s.ceilingDb);
        out.emplace_back ("limit.tp", s.truePeak ? 1 : 0);
    }
    return out;
}

} // namespace mst
