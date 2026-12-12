#pragma once

// shared/contract.ts Command, as C++ types. bridge/Contract.cpp parses them from the page's JSON.

#include <array>
#include <string>
#include <variant>

namespace mst
{

enum class Module { eq, punch, glue, stereo, limit };
inline constexpr std::array<const char*, 5> kModuleIds { "eq", "punch", "glue", "stereo", "limit" };

namespace cmd
{
    struct UiReady {};
    struct ParamSet { std::string id; double value; };
    struct ParamGesture { std::string id; bool begin; };
    struct GainAuto {};
    struct AnalysisStart {};
    struct AnalysisCancel {};
    struct PresetLoad { std::string id; };
    struct LockSet { Module module; bool locked; };
    struct SlotSelect { bool b; };
    struct SlotCopy {};
    struct CompareSet { bool on; };
    struct MetersReset {};
    struct TransportSetPlaying { bool playing; };
    struct ReferenceChoose {};                 // the editor opens a file chooser
    struct ReferenceFile { std::string path; };
    struct HistoryUndo {};
    struct HistoryRedo {};
}

using Command = std::variant<cmd::UiReady, cmd::ParamSet, cmd::ParamGesture, cmd::AnalysisStart, cmd::AnalysisCancel,
                             cmd::PresetLoad, cmd::LockSet, cmd::SlotSelect, cmd::SlotCopy, cmd::CompareSet,
                             cmd::MetersReset, cmd::TransportSetPlaying, cmd::ReferenceChoose, cmd::ReferenceFile,
                             cmd::HistoryUndo, cmd::HistoryRedo, cmd::GainAuto>;

} // namespace mst
