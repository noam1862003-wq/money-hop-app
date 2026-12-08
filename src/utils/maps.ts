import { Linking } from 'react-native';

/** Used only if no localised query is passed (callers pass t('mapsExchangeQuery')). */
export const EXCHANGE_QUERY = 'currency exchange near me';

/** Google Maps universal search URL (works in the Android Maps app, iOS, and the web). */
export function exchangeMapsUrl(query: string = EXCHANGE_QUERY): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Opens Google Maps with a nearby-exchange-shops search. On Android the https maps URL is
 * handled by the Maps app (or the browser if it is missing); on web React Native's Linking
 * opens it in a new tab. Falls back to a `geo:` intent if the https URL cannot be opened.
 */
export async function openExchangeMap(query: string = EXCHANGE_QUERY): Promise<void> {
  try {
    await Linking.openURL(exchangeMapsUrl(query));
  } catch {
    try {
      await Linking.openURL(`geo:0,0?q=${encodeURIComponent(query)}`);
    } catch {
      // nothing else we can do
    }
  }
}
