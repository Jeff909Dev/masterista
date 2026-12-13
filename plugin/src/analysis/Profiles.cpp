#include "Profiles.h"

#include <BinaryData.h>
#include <juce_core/juce_core.h>

#include <cmath>
#include <stdexcept>

namespace mst
{

int nearestLoudness (double lufs) noexcept
{
    int best = 0;
    for (int i = 1; i < (int) kLoudnessTargets.size(); ++i)
        if (std::abs (kLoudnessTargets[(size_t) i] - lufs) < std::abs (kLoudnessTargets[(size_t) best] - lufs))
            best = i;
    return best;
}

double Library::tolerance (int third) noexcept
{
    const double f = thirdCentre (third);
    if (f < 40 || f > 14000)
        return 4.0;
    if (f < 80 || f > 9000)
        return 3.0;
    return 2.0;
}

const Preset* Library::find (const std::string& id) const
{
    for (const auto& p : presets)
        if (p.id == id)
            return &p;
    return nullptr;
}

namespace
{
    /** The six regions' anchors (log centres) and the curve between them, interpolated in log f. */
    ThirdCurve toneFromBands (const std::array<double, 6>& b)
    {
        // sub 20-60, bass 60-250, lowMid 250-500, mid 500-2k, hiMid 2-6k, air 6-20k.
        const std::array<double, 8> freq { 20, 35, 122, 354, 1000, 3464, 10954, 20000 };
        const std::array<double, 8> level { b[0] - 3, b[0], b[1], b[2], b[3], b[4], b[5], b[5] - 9 };
        ThirdCurve out {};
        for (int t = 0; t < kThirds; ++t)
        {
            const double f = std::clamp (thirdCentre (t), freq.front(), freq.back());
            size_t i = 0;
            while (i + 2 < freq.size() && f > freq[i + 1])
                ++i;
            const double x = (std::log (f) - std::log (freq[i])) / (std::log (freq[i + 1]) - std::log (freq[i]));
            out[(size_t) t] = level[i] + (level[i + 1] - level[i]) * std::clamp (x, 0.0, 1.0);
        }
        return normalised (out);
    }

    /** A smooth weight between 0 and 1 over log frequency: 0 below `from`, 1 above `to`. */
    double ramp (double f, double from, double to)
    {
        const double x = std::clamp ((std::log (f) - std::log (from)) / (std::log (to) - std::log (from)), 0.0, 1.0);
        return x * x * (3 - 2 * x);
    }

    /** A bump centred on `centre`, `octaves` wide at half height. */
    double bump (double f, double centre, double octaves)
    {
        const double d = std::log2 (f / centre) / octaves;
        return std::exp (-2.77 * d * d);
    }

    void bend (ThirdCurve& tone, const juce::var& shape)
    {
        const auto get = [&] (const char* key) { return shape.hasProperty (key) ? (double) shape[key] : 0.0; };
        const double sub = get ("sub"), low = get ("low"), lowMid = get ("lowMid"), presence = get ("presence"), air = get ("air");
        for (int t = 0; t < kThirds; ++t)
        {
            const double f = thirdCentre (t);
            tone[(size_t) t] += sub * bump (f, 45, 1.2) + low * (1 - ramp (f, 90, 250)) + lowMid * bump (f, 320, 1.5)
                              + presence * bump (f, 3200, 1.6) + air * ramp (f, 5000, 12000);
        }
        tone = normalised (tone);
    }

    GlueMode glueModeOf (const juce::String& s)
    {
        if (s == "tight") return GlueMode::tight;
        if (s == "dynamic") return GlueMode::dynamic;
        return GlueMode::light;
    }

    double number (const juce::var& v, const char* key, double fallback)
    {
        return v.hasProperty (key) ? (double) v[key] : fallback;
    }
}

Library parseLibrary (const std::string& json)
{
    const auto root = juce::JSON::parse (juce::String (json));
    const auto* families = root["families"].getArray();
    const auto* characters = root["characters"].getArray();
    if (families == nullptr || characters == nullptr)
        throw std::runtime_error ("profiles.json: families and characters must be arrays");

    Library lib;
    for (const auto& f : *families)
    {
        Family fam;
        fam.id = f["id"].toString().toStdString();
        fam.name = f["name"].toString().toStdString();
        const auto* bands = f["bands"].getArray();
        const auto* side = f["side"].getArray();
        if (bands == nullptr || bands->size() != 6 || side == nullptr || side->size() != kStereoBands)
            throw std::runtime_error ("profiles.json: " + fam.id + " needs 6 bands and 4 side levels");
        std::array<double, 6> b {};
        for (size_t i = 0; i < 6; ++i)
            b[i] = (*bands)[(int) i];
        fam.tone = toneFromBands (b);
        // A measured balance, when the family names one, replaces the six bands.
        if (const auto* curve = root["curves"][juce::Identifier (f["curve"].toString())].getArray(); f["curve"].isString() && curve != nullptr)
        {
            if (curve->size() != kThirds)
                throw std::runtime_error ("profiles.json: curve " + f["curve"].toString().toStdString() + " needs 31 values");
            for (int t = 0; t < kThirds; ++t)
                fam.tone[(size_t) t] = (*curve)[t];
            fam.tone = normalised (fam.tone);
        }
        if (f.hasProperty ("shape"))
            bend (fam.tone, f["shape"]);
        for (size_t i = 0; i < (size_t) kStereoBands; ++i)
        {
            const auto& s = (*side)[(int) i];
            // "mono" folds the band; null leaves it as it is (NaN: no goal).
            fam.stereo[i] = s.isString() ? -100.0 : s.isVoid() ? std::numeric_limits<double>::quiet_NaN() : (double) s;
        }
        fam.plr = number (f, "psr", 9);
        fam.loudness = number (f, "loudness", -8);
        fam.goal = number (f, "goal", fam.loudness);
        fam.ceiling = number (f, "ceiling", -1);
        lib.families.push_back (fam);

        const auto* list = f["characters"].getArray();
        if (list == nullptr)
            continue;
        for (const auto& cid : *list)
        {
            const juce::var* character = nullptr;
            for (const auto& c : *characters)
                if (c["id"] == cid)
                    character = &c;
            if (character == nullptr)
                throw std::runtime_error ("profiles.json: unknown character " + cid.toString().toStdString());
            const auto& c = *character;
            Preset p;
            p.id = fam.id + "/" + c["id"].toString().toStdString();
            p.family = fam.id;
            p.name = c["name"].toString().toStdString();
            p.usesClubCurve = f["curve"].toString() == "club";
            p.tone = fam.tone;
            bend (p.tone, c["tone"]);
            p.stereo = fam.stereo;
            if (const auto* width = c["width"].getArray(); width != nullptr && width->size() == kStereoBands)
                for (size_t i = 0; i < (size_t) kStereoBands; ++i)
                    if (std::isfinite (p.stereo[i]) && p.stereo[i] > -50)
                        p.stereo[i] += (double) (*width)[(int) i];
            p.monoLow = p.stereo[0] <= -50;
            p.plr = fam.plr + number (c, "psr", 0);
            p.punch = std::clamp (number (f, "punch", 0) + number (c, "punch", 0), -1.0, 1.0);
            p.glueMode = glueModeOf (c.hasProperty ("glueMode") ? c["glueMode"].toString() : f["glueMode"].toString());
            p.glueGr = std::max (0.0, number (f, "glueGr", 1.5) + number (c, "glue", 0));
            p.drive = std::clamp (number (f, "clip", 0.2) + number (c, "drive", 0), 0.0, 1.0);
            p.loudness = fam.loudness + number (c, "loudness", 0);
            p.goal = fam.goal + number (c, "loudness", 0);
            p.ceiling = fam.ceiling;
            lib.presets.push_back (p);
        }
    }
    return lib;
}

const Library& library()
{
    static const Library lib = parseLibrary (std::string (BinaryData::profiles_json, (size_t) BinaryData::profiles_jsonSize));
    return lib;
}

} // namespace mst
