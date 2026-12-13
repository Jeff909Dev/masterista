#include "../src/plugin/PluginProcessor.h"
#include "Test.h"

// The tests run the real processor without its editor (PluginEntry.cpp is the plug-in's only).
juce::AudioProcessorEditor* MasteristaProcessor::createEditor() { return nullptr; }

#include <juce_events/juce_events.h>

int runMasterCli (int argc, char** argv);
int runToneCli (int argc, char** argv);
int runMeasureCli (int argc, char** argv);
int runRelistenCli (int argc, char** argv);

int main (int argc, char** argv)
{
    const std::string mode = argc > 1 ? argv[1] : "";
    if (mode == "--master" || mode == "--tone" || mode == "--measure" || mode == "--relisten")
    {
        juce::MessageManager::getInstance();
        const int code = mode == "--master" ? runMasterCli (argc, argv)
                       : mode == "--tone" ? runToneCli (argc, argv)
                       : mode == "--relisten" ? runRelistenCli (argc, argv) : runMeasureCli (argc, argv);
        juce::MessageManager::deleteInstance();
        juce::DeletedAtShutdown::deleteAll();
        return code;
    }
    // The plug-in state runs a juce::Timer: it needs a message manager (the tests tick it by hand).
    juce::MessageManager::getInstance();
    const std::string only = argc > 1 ? argv[1] : "";
    int ran = 0;
    for (const auto& c : test::cases())
    {
        if (! only.empty() && c.name.find (only) == std::string::npos)
            continue;
        const int before = test::failures();
        c.run();
        ++ran;
        std::cout << (test::failures() == before ? "ok    " : "FAIL  ") << c.name << "\n";
    }
    std::cout << "\n" << ran << " tests, " << test::failures() << " failures\n";
    juce::MessageManager::deleteInstance();
    juce::DeletedAtShutdown::deleteAll();
    return test::failures() == 0 ? 0 : 1;
}
