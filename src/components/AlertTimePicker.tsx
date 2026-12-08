import React, { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import { formatAlertTime } from '../utils/notifications';
import { tap } from '../utils/haptics';
import Txt from './Txt';

type Props = {
  /** `row` for Settings; `card` for Obsession and other screens. */
  variant?: 'card' | 'row';
};

function clockAt(hour: number, minute: number): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}

/**
 * Native 24-hour time picker with 1-minute granularity (00:00–23:59).
 * Changing the time persists settings and triggers a reschedule in AppContext.
 */
export default function AlertTimePicker({ variant = 'card' }: Props) {
  const { t, settings, update, isRTL } = useApp();
  const { alertHour: hour, alertMinute: minute } = settings;
  const [open, setOpen] = useState(false);

  const apply = useCallback(
    (date: Date) => {
      update({ alertHour: date.getHours(), alertMinute: date.getMinutes() });
    },
    [update],
  );

  const onChange = useCallback(
    (event: DateTimePickerEvent, date?: Date) => {
      if (Platform.OS !== 'ios') setOpen(false);
      if (event.type === 'dismissed' || !date) return;
      apply(date);
    },
    [apply],
  );

  const openPicker = useCallback(() => {
    tap('select');
    const value = clockAt(hour, minute);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        mode: 'time',
        is24Hour: true,
        display: 'spinner',
        value,
        onChange,
      });
      return;
    }
    setOpen(true);
  }, [hour, minute, onChange]);

  const picker =
    open && Platform.OS !== 'android' ? (
      <DateTimePicker
        value={clockAt(hour, minute)}
        mode="time"
        is24Hour
        display="spinner"
        minuteInterval={1}
        onChange={onChange}
        testID="alert-time-picker"
      />
    ) : null;

  const timeLabel = formatAlertTime(hour, minute);

  if (variant === 'row') {
    return (
      <View>
        <Pressable
          onPress={openPicker}
          style={styles.row}
          accessibilityRole="button"
          accessibilityLabel={`${t('alertTime')} ${timeLabel}`}
          testID="alert-time"
        >
          <Text style={styles.rowIcon}>🕒</Text>
          <View style={{ flex: 1 }}>
            <Txt style={styles.rowTitle}>{t('alertTime')}</Txt>
            <Txt dim style={styles.rowSub}>
              {t('alertTimeHint')}
            </Txt>
          </View>
          <Text style={styles.time} testID="alert-time-value">
            {timeLabel}
          </Text>
          <Text style={styles.chev}>{isRTL ? '‹' : '›'}</Text>
        </Pressable>
        {picker}
      </View>
    );
  }

  return (
    <View style={styles.card} testID="alert-time">
      <Txt style={styles.title}>{t('alertTime')}</Txt>
      <Txt faint style={styles.hint}>
        {t('alertTimeHint')}
      </Txt>
      <Pressable
        onPress={openPicker}
        style={styles.bigTimeBtn}
        accessibilityRole="button"
        accessibilityLabel={`${t('alertTime')} ${timeLabel}`}
        testID="alert-time-value"
      >
        <Text style={styles.bigTime}>{timeLabel}</Text>
      </Pressable>
      {picker}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  title: { color: colors.gold, fontWeight: '800', fontSize: 16 },
  hint: { fontSize: 12.5, lineHeight: 18 },
  bigTimeBtn: {
    alignSelf: 'center',
    marginTop: 6,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(232,184,74,0.12)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  bigTime: {
    color: colors.gold,
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: radius.md },
  rowIcon: { fontSize: 24, width: 32, textAlign: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '700' },
  rowSub: { fontSize: 12.5 },
  time: { color: colors.gold, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chev: { color: colors.gold, fontSize: 24 },
});
