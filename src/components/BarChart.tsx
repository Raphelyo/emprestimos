import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';

import { formatBRL } from '@/lib/format';
import { colors } from './ui';

export interface BarSeries {
  label: string;
  color: string;
  values: number[];
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (n >= 1_000) return `${(n / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

/** Gráfico de barras agrupadas simples (funciona no celular e no navegador). */
export function BarChart({ labels, series, height = 220 }: { labels: string[]; series: BarSeries[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const padLeft = 52;
  const padBottom = 28;
  const padTop = 8;
  const chartW = Math.max(0, width - padLeft - 8);
  const chartH = height - padBottom - padTop;
  const groupW = labels.length ? chartW / labels.length : 0;
  const barW = Math.max(2, Math.min(28, (groupW * 0.75) / Math.max(1, series.length)));
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
        {series.map((s) => (
          <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: s.color }} />
            <Text style={{ fontSize: 13, color: colors.muted }}>{s.label}</Text>
          </View>
        ))}
      </View>
      <View style={{ width: '100%', height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {ticks.map((t) => {
              const y = padTop + chartH - chartH * t;
              return (
                <G key={t}>
                  <Line x1={padLeft} x2={width - 4} y1={y} y2={y} stroke="#E6EAF0" strokeWidth={1} />
                  <SvgText x={padLeft - 6} y={y + 4} fontSize={10} fontFamily="Arial, Helvetica, sans-serif" fill={colors.muted} textAnchor="end">
                    {compact(max * t)}
                  </SvgText>
                </G>
              );
            })}
            {labels.map((lab, gi) => {
              const gx = padLeft + gi * groupW + (groupW - barW * series.length) / 2;
              return (
                <G key={lab + gi}>
                  {series.map((s, si) => {
                    const v = s.values[gi] ?? 0;
                    const h = (v / max) * chartH;
                    return (
                      <Rect
                        key={s.label}
                        x={gx + si * barW}
                        y={padTop + chartH - h}
                        width={barW - 1}
                        height={Math.max(0, h)}
                        rx={2}
                        fill={s.color}
                      />
                    );
                  })}
                  {(labels.length <= 12 || gi % 2 === 0) && (
                    <SvgText x={padLeft + gi * groupW + groupW / 2} y={height - 10} fontSize={10} fontFamily="Arial, Helvetica, sans-serif" fill={colors.muted} textAnchor="middle">
                      {lab}
                    </SvgText>
                  )}
                </G>
              );
            })}
          </Svg>
        )}
      </View>
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>Maior valor: {formatBRL(max)}</Text>
    </View>
  );
}
