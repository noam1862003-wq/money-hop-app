import * as Font from 'expo-font';

export const FONT_DISPLAY = 'Outfit-ExtraBold';
export const FONT_UI = 'Outfit-SemiBold';

let loaded = false;

/** Load the logo display fonts. Safe to call more than once; failures fall back to the system font. */
export async function loadBrandFonts(): Promise<void> {
  if (loaded) return;
  try {
    await Font.loadAsync({
      [FONT_DISPLAY]: require('../../assets/fonts/Outfit-ExtraBold.ttf'),
      [FONT_UI]: require('../../assets/fonts/Outfit-SemiBold.ttf'),
    });
    loaded = true;
  } catch {
    // System fallback: fontFamily is simply ignored if the face isn't present.
  }
}
