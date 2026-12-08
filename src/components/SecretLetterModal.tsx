/**
 * Hidden letter reader. Mounted only after the BrandLogo avatar is tapped;
 * nothing in the rest of the UI hints that it exists.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SECRET_LETTERS } from '../data/secretLetters';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import { unlockLetter, type PlainLetter } from '../utils/secretLettersCrypto';

type Props = { visible: boolean; onClose: () => void };

export default function SecretLetterModal({ visible, onClose }: Props) {
  const { t, isRTL } = useApp();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<{ focus: () => void } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [letter, setLetter] = useState<PlainLetter | null>(null);

  const reset = useCallback(() => {
    setCode('');
    setError(false);
    setBusy(false);
    setLetter(null);
  }, []);

  useEffect(() => {
    if (!visible) {
      reset();
      return;
    }
    const id = setTimeout(() => inputRef.current?.focus(), 350);
    return () => clearTimeout(id);
  }, [visible, reset]);

  const close = useCallback(() => {
    reset();
    onClose();
  }, [onClose, reset]);

  const submit = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const opened = await unlockLetter(code, SECRET_LETTERS);
      if (opened) {
        setLetter(opened);
        setCode('');
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }, [busy, code]);

  const dir = isRTL ? 'rtl' : 'ltr';
  const align = isRTL ? 'right' : 'left';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.backdrop, { direction: dir, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('close')} />
          <View style={styles.card} accessibilityViewIsModal>
            <View style={styles.header}>
              <View style={styles.headerSpacer} />
              <Pressable onPress={close} hitSlop={16} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t('close')}>
                <Text style={styles.closeTxt}>✕</Text>
              </Pressable>
            </View>

            {letter ? (
              <ScrollView
                style={styles.paperScroll}
                contentContainerStyle={styles.paper}
                keyboardShouldPersistTaps="handled"
              >
                {letter.title ? <Text style={[styles.letterTitle, { textAlign: align, writingDirection: dir }]}>{letter.title}</Text> : null}
                <Text style={[styles.letterBody, { textAlign: align, writingDirection: dir }]}>{letter.body}</Text>
              </ScrollView>
            ) : (
              <View style={styles.form}>
                <TextInput
                  ref={(el) => {
                    inputRef.current = el;
                  }}
                  value={code}
                  onChangeText={(v) => {
                    setCode(v);
                    if (error) setError(false);
                  }}
                  onSubmitEditing={() => void submit()}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  textContentType="none"
                  caretHidden={false}
                  style={[styles.input, { textAlign: align, writingDirection: dir }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.gold}
                  returnKeyType="go"
                  editable={!busy}
                />
                <View style={styles.rule} />
                <View style={styles.formRow}>
                  <Text style={[styles.error, { opacity: error ? 1 : 0 }]} accessibilityLiveRegion="polite">
                    {t('secretLetterNotFound')}
                  </Text>
                  <Pressable
                    onPress={() => void submit()}
                    disabled={busy}
                    style={({ pressed }) => [styles.goBtn, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                  >
                    {busy ? <ActivityIndicator color={colors.navy} size="small" /> : <Text style={styles.goTxt}>✓</Text>}
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const PAPER = '#F4EBD8';
const INK = '#1B2A3A';

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '86%',
    backgroundColor: '#071828',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(232,184,74,0.35)',
    overflow: 'hidden',
    zIndex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  headerSpacer: { flex: 1 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeTxt: { color: colors.goldSoft, fontSize: 18, lineHeight: 22 },
  form: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 22 },
  input: {
    color: colors.text,
    fontSize: 18,
    paddingVertical: 10,
    minHeight: 44,
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(232,184,74,0.45)' },
  formRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 40,
  },
  error: {
    flex: 1,
    color: colors.goldSoft,
    fontSize: 14,
    opacity: 0.9,
  },
  goBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goTxt: { color: colors.navy, fontSize: 18, fontWeight: '800' },
  paperScroll: { backgroundColor: PAPER, margin: 12, marginTop: 0, borderRadius: radius.md },
  paper: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
  letterTitle: {
    color: INK,
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
    lineHeight: 30,
  },
  letterBody: {
    color: INK,
    fontSize: 17,
    lineHeight: 28,
  },
});
