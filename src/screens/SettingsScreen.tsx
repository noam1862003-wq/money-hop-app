/**
 * PERF (2.1.0): voice / voice-language sections removed (28 extra pressable rows and the
 * TTS install flow are gone), the About image is a 160px asset instead of a 538x900 PNG
 * shown at 66x110, and the screen is React.memo'd.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import appJson from '../../app.json';
import AlertTimePicker from '../components/AlertTimePicker';
import CurrencyPicker from '../components/CurrencyPicker';
import GlassCard from '../components/GlassCard';
import PressableScale from '../components/PressableScale';
import Txt from '../components/Txt';
import { LANGUAGES } from '../i18n';
import { useApp, useAppStatus } from '../state/AppContext';
import { colors, radius } from '../theme';
import { currencyName, flagOf } from '../utils/currencies';
import { fmtDateTime } from '../utils/format';
import { tap } from '../utils/haptics';
import {
  formatNextWhen,
  getExactAlarmAccess,
  getNextScheduledAt,
  openAppNotificationSettings,
  reminderCurrencyLabel,
  requestExactAlarms,
  requestPermission,
  scheduleReminderInOneMinute,
  sendTestNotification,
} from '../utils/notifications';
import { upcomingSunFriOccurrences } from '../utils/dailyReminders';
import { isBatteryOptimized, openBatterySettings } from '../utils/batteryOptimization';
import { requestServerTestPush } from '../utils/pushServer';
import { pushInputFrom } from '../utils/reminderSync';

const HAT = require('../../assets/hoppy-hat.png');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt style={styles.section}>{title}</Txt>
      <GlassCard style={{ padding: 6 }}>{children}</GlassCard>
    </View>
  );
}

function SettingsScreen(_props: { active: boolean }) {
  const { t, settings, update, locale, rates, refresh, isRTL, targets, reminderMode, syncRemindersNow } = useApp();
  const { refreshing } = useAppStatus();
  const [picker, setPicker] = useState<null | 'base' | 'featured'>(null);
  const [exactGranted, setExactGranted] = useState(true);
  const [batteryOptimized, setBatteryOptimized] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [minuteBusy, setMinuteBusy] = useState(false);
  const [nextLine, setNextLine] = useState<string>('');

  const refreshExact = useCallback(() => {
    void getExactAlarmAccess().then((a) => setExactGranted(a.granted));
    void isBatteryOptimized().then(setBatteryOptimized);
  }, []);

  const refreshNext = useCallback(() => {
    if (reminderMode === 'server') {
      // Server push: the next Sun–Fri occurrence of the chosen time (nothing is queued locally).
      const d = upcomingSunFriOccurrences({ hour: settings.alertHour, minute: settings.alertMinute }, new Date(), 1)[0];
      void Promise.resolve().then(() =>
        setNextLine(d ? t('notifyNext', { when: formatNextWhen(d, locale) }) : t('notifyNextNone')),
      );
      return;
    }
    void getNextScheduledAt().then((d) => {
      setNextLine(d ? t('notifyNext', { when: formatNextWhen(d, locale) }) : t('notifyNextNone'));
    });
  }, [t, locale, reminderMode, settings.alertHour, settings.alertMinute]);

  useEffect(() => {
    refreshExact();
    refreshNext();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        refreshExact();
        refreshNext();
      }
    });
    return () => sub.remove();
  }, [refreshExact, refreshNext]);

  useEffect(() => {
    refreshNext();
  }, [settings.alertHour, settings.alertMinute, settings.notifications, refreshNext]);

  const currencyRow = (kind: 'base' | 'featured') => {
    const code = settings[kind];
    return (
      <PressableScale onPress={() => setPicker(kind)} style={styles.row} scaleTo={0.98} testID={`settings-${kind}`}>
        <Text style={styles.rowIcon}>{flagOf(code)}</Text>
        <View style={{ flex: 1 }}>
          <Txt style={styles.rowTitle}>{kind === 'base' ? t('homeCurrency') : t('featured')}</Txt>
          <Txt dim style={styles.rowSub} numberOfLines={1}>
            {code} · {currencyName(code, locale)}
          </Txt>
        </View>
        <Text style={styles.chev}>{isRTL ? '‹' : '›'}</Text>
      </PressableScale>
    );
  };

  const version = appJson.expo.version;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt style={styles.title}>⚙️ {t('tabSettings')}</Txt>

        <Section title={`🌍 ${t('language')}`}>
          {LANGUAGES.map((l) => {
            const active = l.code === settings.lang;
            return (
              <Pressable
                key={l.code}
                onPress={() => {
                  tap('select');
                  update({ lang: l.code });
                }}
                style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && { opacity: 0.7 }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                testID={`lang-${l.code}`}
              >
                <Text style={styles.rowIcon}>{l.flag}</Text>
                <View style={{ flex: 1 }}>
                  <Txt style={styles.rowTitle}>{l.nativeName}</Txt>
                </View>
                {active && <Text style={styles.check}>✓</Text>}
              </Pressable>
            );
          })}
        </Section>

        <Section title={`💵 ${t('chooseCurrency')}`}>
          {currencyRow('base')}
          <View style={styles.sep} />
          {currencyRow('featured')}
        </Section>

        <Section title={`🔔 ${t('notifications')}`}>
          <View style={styles.row}>
            <Text style={styles.rowIcon}>🔔</Text>
            <View style={{ flex: 1 }}>
              <Txt style={styles.rowTitle}>{t('notifications')}</Txt>
              <Txt dim style={styles.rowSub}>
                {t('notificationsHint')}
              </Txt>
            </View>
            <Switch
              value={settings.notifications}
              onValueChange={(v) => {
                tap('select');
                if (v) {
                  void requestPermission().then((ok) => update({ notifications: ok }));
                } else {
                  update({ notifications: false });
                }
              }}
              trackColor={{ false: 'rgba(255,255,255,0.2)', true: colors.emeraldBright }}
              thumbColor={settings.notifications ? colors.gold : '#ccd'}
              testID="settings-notifications"
            />
          </View>
          <View style={styles.sep} />
          <View style={styles.sep} />
          <AlertTimePicker variant="row" />
          <View style={styles.sep} />
          <View style={styles.row} testID="settings-notify-next">
            <Text style={styles.rowIcon}>📅</Text>
            <View style={{ flex: 1 }}>
              <Txt style={styles.rowTitle}>{nextLine || t('notifyNextNone')}</Txt>
            </View>
          </View>
          <View style={styles.sep} />
          <PressableScale
            onPress={() => {
              if (testBusy) return;
              tap('select');
              setTestBusy(true);
              void (async () => {
                try {
                  // 2.2.0: through the push server when it owns the reminder (proves FCM end to end),
                  // otherwise (or if that fails) a local notification as before.
                  let ok = false;
                  if (reminderMode === 'server') {
                    ok = await requestServerTestPush(pushInputFrom({ ...settings, targets, rates }, true));
                  }
                  if (!ok) ok = await sendTestNotification(settings.lang);
                  if (!ok) await openAppNotificationSettings();
                  refreshNext();
                } finally {
                  setTestBusy(false);
                }
              })();
            }}
            style={styles.row}
            scaleTo={0.98}
            disabled={testBusy}
            accessibilityRole="button"
            accessibilityLabel={t('notifyTest')}
            testID="settings-notify-test"
          >
            <Text style={styles.rowIcon}>📬</Text>
            <View style={{ flex: 1 }}>
              <Txt style={styles.rowTitle}>{t('notifyTest')}</Txt>
            </View>
          </PressableScale>
          <View style={styles.sep} />
          <PressableScale
            onPress={() => {
              if (minuteBusy) return;
              tap('select');
              setMinuteBusy(true);
              void (async () => {
                try {
                  const when = await scheduleReminderInOneMinute(settings.lang, {
                    locale,
                    currencyLabel: reminderCurrencyLabel(settings.featured, settings.base, locale, targets),
                    targets,
                    rates,
                    online: !!rates,
                  });
                  if (!when) await openAppNotificationSettings();
                  refreshNext();
                } finally {
                  setMinuteBusy(false);
                }
              })();
            }}
            style={styles.row}
            scaleTo={0.98}
            disabled={minuteBusy}
            accessibilityRole="button"
            accessibilityLabel={t('notifyInOneMinute')}
            testID="settings-notify-minute"
          >
            <Text style={styles.rowIcon}>⏱️</Text>
            <View style={{ flex: 1 }}>
              <Txt style={styles.rowTitle}>{t('notifyInOneMinute')}</Txt>
            </View>
          </PressableScale>
          {!exactGranted && reminderMode === 'local' && (
            <>
              <View style={styles.sep} />
              <PressableScale
                onPress={() => {
                  tap('select');
                  void requestExactAlarms().then((ok) => {
                    setExactGranted(ok);
                    update({ exactAlarmAsked: true });
                    if (ok) void syncRemindersNow().then(() => refreshNext());
                  });
                }}
                style={styles.row}
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={t('notifyExactEnable')}
                testID="settings-notify-exact"
              >
                <Text style={styles.rowIcon}>⏰</Text>
                <View style={{ flex: 1 }}>
                  <Txt style={styles.rowTitle}>{t('notifyExactEnable')}</Txt>
                  <Txt dim style={styles.rowSub}>
                    {t('notifyExactHint')}
                  </Txt>
                </View>
                <Text style={styles.chev}>{isRTL ? '‹' : '›'}</Text>
              </PressableScale>
            </>
          )}
          {batteryOptimized && <View style={styles.sep} />}
          {batteryOptimized && (
          <PressableScale
            onPress={() => {
              tap('select');
              void openBatterySettings();
            }}
            style={styles.row}
            scaleTo={0.98}
            accessibilityRole="button"
            accessibilityLabel={t('notifyBatteryOpen')}
            testID="settings-notify-battery"
          >
            <Text style={styles.rowIcon}>🔋</Text>
            <View style={{ flex: 1 }}>
              <Txt style={styles.rowTitle}>{t('notifyBatteryOpen')}</Txt>
              <Txt dim style={styles.rowSub}>
                {t('notifyBatteryHint')}
              </Txt>
            </View>
            <Text style={styles.chev}>{isRTL ? '‹' : '›'}</Text>
          </PressableScale>
          )}
        </Section>

        <Section title={`🎩 ${t('about')}`}>
          <View style={[styles.row, { alignItems: 'flex-start' }]}>
            <Image source={HAT} style={{ width: 66, height: 110 }} resizeMode="contain" resizeMethod="resize" fadeDuration={0} />
            <View style={{ flex: 1, gap: 8 }}>
              <Txt style={{ fontSize: 18, fontWeight: '900', color: colors.gold }}>Money Hop</Txt>
              <Txt dim style={styles.para}>
                {t('aboutText')}
              </Txt>
              <Txt dim style={styles.para}>
                🏦 {t('dataSource')}
              </Txt>
              <Txt style={[styles.para, { color: colors.goldSoft }]}>⚠️ {t('disclaimer')}</Txt>
              {rates && (
                <Txt faint style={{ fontSize: 12 }}>
                  🕒 {t('lastUpdated', { date: fmtDateTime(rates.fetchedAt, locale) })}
                </Txt>
              )}
              <Txt faint style={{ fontSize: 12 }}>
                {t('version')} {version}
              </Txt>
              <PressableScale onPress={() => void refresh(true)} style={styles.refresh} testID="settings-refresh">
                <Text style={{ color: colors.navy, fontWeight: '800' }}>
                  {refreshing ? '…' : '↻'} {t('refresh')}
                </Text>
              </PressableScale>
            </View>
          </View>
        </Section>
      </ScrollView>

      <CurrencyPicker
        visible={picker !== null}
        title={picker === 'base' ? t('homeCurrency') : t('featured')}
        selected={picker ? settings[picker] : undefined}
        onClose={() => setPicker(null)}
        onSelect={(code) => {
          if (picker === 'base') update(code === settings.featured ? { base: code, featured: settings.base } : { base: code });
          else update(code === settings.base ? { featured: code, base: settings.featured } : { featured: code });
        }}
      />
    </View>
  );
}

export default React.memo(SettingsScreen);

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 18 },
  title: { fontSize: 26, fontWeight: '900', color: colors.gold },
  section: { fontSize: 15, fontWeight: '800', color: colors.textDim },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: radius.md },
  rowActive: { backgroundColor: 'rgba(232,184,74,0.12)' },
  rowIcon: { fontSize: 24, width: 32, textAlign: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '700' },
  rowSub: { fontSize: 12.5 },
  check: { color: colors.gold, fontSize: 20, fontWeight: '900' },
  chev: { color: colors.gold, fontSize: 24 },
  sep: { height: 1, backgroundColor: colors.border, marginHorizontal: 10 },
  para: { fontSize: 13.5, lineHeight: 20 },
  refresh: { alignSelf: 'flex-start', backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8, marginTop: 4 },
});
