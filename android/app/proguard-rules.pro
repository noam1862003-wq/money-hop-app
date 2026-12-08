# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# WorkManager is pulled in by expo-background-task and is initialized at process
# start via androidx.startup.InitializationProvider. Room looks up
# WorkDatabase_Impl by name and calls its no-arg constructor through reflection.
# Room's consumer rule (`-keep class * extends androidx.room.RoomDatabase`) keeps
# the class name but (with proguard-android-optimize / R8) still lets the no-arg
# constructor be stripped. That crashed v2.0.0 on launch:
#   Unable to get provider androidx.startup.InitializationProvider:
#   NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init> []
-keep class * extends androidx.room.RoomDatabase { <init>(); *; }
-keep class androidx.work.impl.WorkDatabase { *; }
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(); *; }
-keep class androidx.work.impl.** { *; }
-dontwarn androidx.work.**
-dontwarn androidx.room.**

# 2.2.0: Firebase Cloud Messaging (expo-notifications device push token).
-keep class com.google.firebase.messaging.** { *; }
-dontwarn com.google.firebase.**
