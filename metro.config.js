// Learn more https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// PERF (2.1.0): production bundles drop console.* calls (app code has none; this also
// silences chatty libraries). Dev builds are untouched — Metro only minifies for release.
config.transformer.minifierConfig = {
  ...config.transformer.minifierConfig,
  compress: {
    ...(config.transformer.minifierConfig && config.transformer.minifierConfig.compress),
    drop_console: true,
  },
};

module.exports = config;
