import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/AppContext';
import { colors, MAX_WIDTH, radius } from '../theme';
import { CURRENCIES, currencyName, flagOf } from '../utils/currencies';
import { tap } from '../utils/haptics';
import Txt from './Txt';

type Props = {
  visible: boolean;
  title?: string;
  selected?: string;
  exclude?: string[];
  onSelect: (code: string) => void;
  onClose: () => void;
};

export default function CurrencyPicker({ visible, title, selected, exclude, onSelect, onClose }: Props) {
  const { t, locale, isRTL, rates } = useApp();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');

  const close = () => {
    setQ('');
    onClose();
  };

  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    return CURRENCIES.filter((c) => !exclude?.includes(c.code))
      .filter((c) => !rates || rates.latest[c.code] != null)
      .map((c) => ({ ...c, local: currencyName(c.code, locale) }))
      .filter(
        (c) =>
          !query ||
          c.code.toLowerCase().includes(query) ||
          c.local.toLowerCase().includes(query) ||
          c.name.toLowerCase().includes(query),
      );
  }, [q, exclude, locale, rates]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={[styles.backdrop, { direction: isRTL ? 'rtl' : 'ltr' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('close')} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Txt style={styles.title}>{title ?? t('chooseCurrency')}</Txt>
            <Pressable onPress={close} hitSlop={12} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t('close')}>
              <Text style={styles.closeTxt}>✕</Text>
            </Pressable>
          </View>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>🔎</Text>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('search')}
              placeholderTextColor={colors.textFaint}
              style={[styles.input, { textAlign: isRTL ? 'right' : 'left' }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
              autoCorrect={false}
              autoCapitalize="none"
              testID="currency-search"
            />
          </View>
          <FlatList
            data={items}
            keyExtractor={(c) => c.code}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            ListEmptyComponent={<Txt dim align="center" style={{ padding: 24 }}>{t('noResults')}</Txt>}
            renderItem={({ item }) => {
              const active = item.code === selected;
              return (
                <Pressable
                  onPress={() => {
                    tap('select');
                    onSelect(item.code);
                    close();
                  }}
                  style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && { opacity: 0.6 }]}
                  testID={`pick-${item.code}`}
                >
                  <Text style={styles.flag}>{flagOf(item.code)}</Text>
                  <View style={{ flex: 1 }}>
                    <Txt style={styles.code}>{item.code}</Txt>
                    <Txt dim style={styles.name} numberOfLines={1}>
                      {item.local}
                    </Txt>
                  </View>
                  {active && <Text style={styles.check}>✓</Text>}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    maxHeight: '86%',
    minHeight: '60%',
    backgroundColor: '#06213B',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 10 },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  title: { flex: 1, fontSize: 20, fontWeight: '800' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  closeTxt: { color: colors.text, fontSize: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    marginBottom: 8,
    gap: 8,
  },
  searchIcon: { fontSize: 16 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 10, borderRadius: radius.md, gap: 12 },
  rowActive: { backgroundColor: 'rgba(232,184,74,0.12)' },
  flag: { fontSize: 28 },
  code: { fontSize: 16, fontWeight: '700' },
  name: { fontSize: 13 },
  check: { color: colors.gold, fontSize: 20, fontWeight: '800' },
});
