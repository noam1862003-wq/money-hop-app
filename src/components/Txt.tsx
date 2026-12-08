import React from 'react';
import { Text, type TextProps } from 'react-native';
import { colors } from '../theme';
import { useIsRTL } from '../state/AppContext';

type Props = TextProps & { dim?: boolean; faint?: boolean; align?: 'start' | 'center' | 'end' };

/**
 * PERF: subscribes to the tiny direction context only. It used to call useApp(),
 * so every <Txt> on every mounted screen re-rendered on any rates/status change.
 */
/** Text that aligns to the current reading direction by default. */
export default function Txt({ style, dim, faint, align = 'start', ...rest }: Props) {
  const isRTL = useIsRTL();
  const start = isRTL ? 'right' : 'left';
  const textAlign = align === 'center' ? 'center' : align === 'start' ? start : start === 'left' ? 'right' : 'left';
  return (
    <Text
      {...rest}
      style={[
        { color: faint ? colors.textFaint : dim ? colors.textDim : colors.text, textAlign, writingDirection: isRTL ? 'rtl' : 'ltr' },
        style,
      ]}
    />
  );
}
