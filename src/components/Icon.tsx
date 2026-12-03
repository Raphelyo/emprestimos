import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

/** Ícones de traço simples (estilo Feather), desenhados com react-native-svg. */
export type IconName =
  | 'painel'
  | 'simular'
  | 'emprestimos'
  | 'cobrancas'
  | 'clientes'
  | 'ajustes'
  | 'sol'
  | 'lua'
  | 'sair'
  | 'mais'
  | 'clipe'
  | 'arquivo'
  | 'lixo'
  | 'camera'
  | 'whatsapp'
  | 'voltar';

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {(() => {
        switch (name) {
          case 'painel':
            return (
              <>
                <Rect x="3" y="3" width="7" height="9" rx="1.5" {...p} />
                <Rect x="14" y="3" width="7" height="5" rx="1.5" {...p} />
                <Rect x="14" y="12" width="7" height="9" rx="1.5" {...p} />
                <Rect x="3" y="16" width="7" height="5" rx="1.5" {...p} />
              </>
            );
          case 'simular':
            return (
              <>
                <Rect x="4" y="2" width="16" height="20" rx="2" {...p} />
                <Line x1="8" y1="6" x2="16" y2="6" {...p} />
                <Line x1="8" y1="11" x2="8" y2="11" {...p} />
                <Line x1="12" y1="11" x2="12" y2="11" {...p} />
                <Line x1="16" y1="11" x2="16" y2="11" {...p} />
                <Line x1="8" y1="15" x2="8" y2="15" {...p} />
                <Line x1="12" y1="15" x2="12" y2="15" {...p} />
                <Line x1="16" y1="15" x2="16" y2="18" {...p} />
                <Line x1="8" y1="18" x2="12" y2="18" {...p} />
              </>
            );
          case 'emprestimos':
            return (
              <>
                <Rect x="2" y="6" width="20" height="13" rx="2" {...p} />
                <Path d="M2 10h20" {...p} />
                <Circle cx="16.5" cy="14.5" r="1.5" {...p} />
                <Path d="M6 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" {...p} />
              </>
            );
          case 'cobrancas':
            return <Path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z" {...p} />;
          case 'whatsapp':
            return (
              <>
                <Path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z" {...p} />
                <Path d="M9 9.5c.5 2.5 2.5 4.5 5 5" {...p} />
              </>
            );
          case 'clientes':
            return (
              <>
                <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" {...p} />
                <Circle cx="9" cy="7" r="4" {...p} />
                <Path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" {...p} />
              </>
            );
          case 'ajustes':
            return (
              <>
                <Circle cx="12" cy="12" r="3" {...p} />
                <Path
                  d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
                  {...p}
                />
              </>
            );
          case 'sol':
            return (
              <>
                <Circle cx="12" cy="12" r="4.5" {...p} />
                <Path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" {...p} />
              </>
            );
          case 'lua':
            return <Path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" {...p} />;
          case 'sair':
            return (
              <>
                <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...p} />
                <Polyline points="16 17 21 12 16 7" {...p} />
                <Line x1="21" y1="12" x2="9" y2="12" {...p} />
              </>
            );
          case 'mais':
            return <Path d="M12 5v14M5 12h14" {...p} />;
          case 'clipe':
            return <Path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" {...p} />;
          case 'arquivo':
            return (
              <>
                <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" {...p} />
                <Polyline points="14 2 14 8 20 8" {...p} />
              </>
            );
          case 'lixo':
            return <Path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" {...p} />;
          case 'camera':
            return (
              <>
                <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" {...p} />
                <Circle cx="12" cy="13" r="4" {...p} />
              </>
            );
          case 'voltar':
            return <Polyline points="15 18 9 12 15 6" {...p} />;
        }
      })()}
    </Svg>
  );
}
