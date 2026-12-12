// The plug-in's entry points. They live apart from PluginProcessor.cpp so MasteristaTests links the
// real processor without the editor and its WebView.

#include "PluginEditor.h"

juce::AudioProcessorEditor* MasteristaProcessor::createEditor()
{
    return new MasteristaEditor (*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new MasteristaProcessor();
}
