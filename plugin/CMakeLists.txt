cmake_minimum_required(VERSION 3.22)
project(Masterista VERSION 1.3.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# The product's visible name and ids live in shared/product.json: CMake, the scripts and the UI read it.
set(MST_PRODUCT_JSON "${CMAKE_CURRENT_SOURCE_DIR}/../shared/product.json")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${MST_PRODUCT_JSON}")
file(READ "${MST_PRODUCT_JSON}" MST_PRODUCT)
string(JSON MST_NAME GET "${MST_PRODUCT}" name)
string(JSON MST_VERSION GET "${MST_PRODUCT}" version)
string(JSON MST_COMPANY GET "${MST_PRODUCT}" company)
string(JSON MST_BUNDLE_ID GET "${MST_PRODUCT}" bundleId)
string(JSON MST_MANUFACTURER GET "${MST_PRODUCT}" manufacturerCode)
string(JSON MST_CODE GET "${MST_PRODUCT}" pluginCode)
if(NOT MST_VERSION STREQUAL PROJECT_VERSION)
    message(FATAL_ERROR "shared/product.json says ${MST_VERSION} but CMakeLists.txt says ${PROJECT_VERSION}")
endif()

if(APPLE)
    enable_language(OBJC OBJCXX)
    # Native arch by default (fast local builds); MST_UNIVERSAL=ON for arm64 + x86_64.
    option(MST_UNIVERSAL "Build a universal binary" OFF)
    if(MST_UNIVERSAL)
        set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "" FORCE)
    endif()
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "" FORCE)
endif()

if(MSVC)
    # The static C runtime: the plug-in needs no Visual C++ redistributable on the user's PC.
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

if(NOT EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/JUCE/CMakeLists.txt")
    message(FATAL_ERROR "plugin/JUCE is missing. Run 'npm run plugin:setup' first.")
endif()
add_subdirectory(JUCE)

# The web UI, zipped by scripts/build-plugin.mjs (ui/dist, or the placeholder page), and the genre
# profiles. Both are compiled in, so every format on every OS finds them without a resources folder.
set(MST_WEBAPP_ZIP "${CMAKE_BINARY_DIR}/webapp.zip" CACHE FILEPATH "The zipped web UI (written by scripts/build-plugin.mjs)")
juce_add_binary_data(MasteristaData SOURCES "${MST_WEBAPP_ZIP}" ../shared/profiles.json)
set_target_properties(MasteristaData PROPERTIES POSITION_INDEPENDENT_CODE ON)

# DSP, analysis and state: shared by the plug-in and the test binary.
set(MST_CORE_SOURCES
    src/dsp/Loudness.cpp
    src/dsp/MasterChain.cpp
    src/analysis/Profiles.cpp
    src/analysis/Spectrum.cpp
    src/analysis/Assistant.cpp
    src/analysis/Warmth.cpp
    src/analysis/Reference.cpp
    src/domain/Params.cpp
    src/domain/PluginState.cpp
    src/bridge/Contract.cpp
    src/plugin/Demo.cpp
)

set(MST_JUCE_DEFINES
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
    JUCE_DISPLAY_SPLASH_SCREEN=0
    JUCE_REPORT_APP_USAGE=0
    JUCE_USE_MP3AUDIOFORMAT=1
)

add_library(mst_warnings INTERFACE)
if(NOT MSVC)
    target_compile_options(mst_warnings INTERFACE -Wno-float-equal)
endif()

set(MST_BUILD_NUMBER "0" CACHE STRING "Commits up to the commit built")
set(MST_COMMIT "unknown" CACHE STRING "Short hash of the commit built")

set(MST_FORMATS VST3 Standalone)
if(APPLE)
    list(APPEND MST_FORMATS AU)
endif()

juce_add_plugin(Masterista
    BUILD_VERSION "${MST_BUILD_NUMBER}"
    COMPANY_NAME "${MST_COMPANY}"
    PRODUCT_NAME "${MST_NAME}"
    DESCRIPTION "Analysis-driven mastering"
    BUNDLE_ID "${MST_BUNDLE_ID}"
    ICON_BIG "${CMAKE_CURRENT_SOURCE_DIR}/resources/icon/icon-1024.png"
    PLUGIN_MANUFACTURER_CODE ${MST_MANUFACTURER}
    PLUGIN_CODE ${MST_CODE}
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    AU_MAIN_TYPE kAudioUnitType_Effect
    VST3_CATEGORIES Fx Mastering
    NEEDS_WEBVIEW2 TRUE
    FORMATS ${MST_FORMATS}
)

target_sources(Masterista PRIVATE
    ${MST_CORE_SOURCES}
    src/plugin/PluginProcessor.cpp
    src/plugin/PluginEditor.cpp
    src/plugin/PluginEntry.cpp
)
if(APPLE)
    target_sources(Masterista PRIVATE src/plugin/MacSupport.mm src/plugin/SelfCheck.cpp)
endif()

set_source_files_properties(src/plugin/PluginEditor.cpp src/plugin/PluginProcessor.cpp PROPERTIES COMPILE_DEFINITIONS
    "MST_BUILD_NUMBER=${MST_BUILD_NUMBER};MST_COMMIT=\"${MST_COMMIT}\"")

target_compile_definitions(Masterista PUBLIC
    ${MST_JUCE_DEFINES}
    JUCE_WEB_BROWSER=1
)

if(WIN32)
    # WebView2 loads DYNAMICALLY, through the WebView2Loader.dll that ships next to the binary
    # (Stepista's lesson: the statically linked loader cannot find the Edge runtime inside FL Studio,
    # Cubase or Studio One, JUCE falls back to IE and the page stays blank). NEEDS_WEBVIEW2 above
    # still brings the SDK headers. The editor points JUCE at the DLL with withDLLLocation().
    target_compile_definitions(Masterista PUBLIC JUCE_USE_WIN_WEBVIEW2=1)
    if(NOT WebView2_root_dir)
        message(FATAL_ERROR "The Microsoft.Web.WebView2 NuGet package was not found (see plugin/scripts/build-plugin.mjs --webview2)")
    endif()
    set(MST_WEBVIEW2_LOADER "${WebView2_root_dir}/build/native/x64/WebView2Loader.dll")
    foreach(format VST3 Standalone)
        add_custom_command(TARGET Masterista_${format} POST_BUILD
            COMMAND ${CMAKE_COMMAND} -E copy_if_different "${MST_WEBVIEW2_LOADER}" "$<TARGET_FILE_DIR:Masterista_${format}>"
            COMMENT "WebView2Loader.dll next to the ${format} binary")
    endforeach()
endif()

target_link_libraries(Masterista
    PRIVATE
        MasteristaData
        juce::juce_audio_utils
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
        mst_warnings
)

# ==============================================================================
# Tests (npm run plugin:test): the DSP, the analysis and the real processor, without the editor.
juce_add_console_app(MasteristaTests PRODUCT_NAME "MasteristaTests")
set_target_properties(MasteristaTests PROPERTIES EXCLUDE_FROM_ALL TRUE)
target_sources(MasteristaTests PRIVATE
    ${MST_CORE_SOURCES}
    src/plugin/PluginProcessor.cpp
    tests/TestMain.cpp
    tests/DspTests.cpp
    tests/AnalysisTests.cpp
    tests/ProcessorTests.cpp
    tests/Cli.cpp
)
target_compile_definitions(MasteristaTests PRIVATE
    ${MST_JUCE_DEFINES}
    JUCE_WEB_BROWSER=0
    MST_SOURCE_DIR="${CMAKE_CURRENT_SOURCE_DIR}"
    JucePlugin_Name="${MST_NAME}"
    JucePlugin_VersionString="${PROJECT_VERSION}"
)
target_link_libraries(MasteristaTests PRIVATE
    MasteristaData
    juce::juce_core
    juce::juce_audio_basics
    juce::juce_audio_formats
    juce::juce_audio_processors
    juce::juce_dsp
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags
    mst_warnings
)
set_target_properties(MasteristaTests PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/tests")
