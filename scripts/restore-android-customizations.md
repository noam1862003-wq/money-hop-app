# After `npx expo prebuild --clean` (android/ is generated) re-apply:
1. android/app/build.gradle: release signingConfig from /workspace/money-hop-keys/keystore.properties (see PROGRESS-2.2.md).
2. android/app/proguard-rules.pro: worklets + WorkManager/Room keep rules (2.0.0 launch crash fix) + Firebase keep.
3. android/local.properties: sdk.dir=/home/box/tools/android

## Chat-sized APK
`expo-build-properties` in app.json already sets `android.useLegacyPackaging=true` (writes `expo.useLegacyPackaging=true` in gradle.properties). This compresses native libs and sets extractNativeLibs=true so the Galaxy APK stays under ~25 MB and installs. After a prebuild, confirm gradle.properties still has `expo.useLegacyPackaging=true`.
