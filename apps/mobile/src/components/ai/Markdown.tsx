import { ScrollView, Text, View } from 'react-native';
import { AppText } from '@/components/ui';
import { parseInline, parseMarkdown } from '@/lib/markdown';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

function Inline({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const { colors } = useTheme();
  return (
    <>
      {parseInline(text).map((token, i) => {
        if (token.type === 'cite') {
          return (
            <Text
              key={i}
              accessibilityRole="link"
              accessibilityLabel={`Nguồn ${token.n}`}
              onPress={() => onCite?.(token.n)}
              style={{ color: colors.cyan, fontFamily: fonts.semibold, backgroundColor: colors.cyanSoft }}
            >
              {` [${token.n}] `}
            </Text>
          );
        }
        if (token.type === 'bold') return <Text key={i} style={{ fontFamily: fonts.bold }}>{token.text}</Text>;
        if (token.type === 'italic') return <Text key={i} style={{ fontStyle: 'italic' }}>{token.text}</Text>;
        if (token.type === 'code') return <Text key={i} style={{ fontFamily: 'monospace', color: colors.primary, backgroundColor: colors.primarySoft }}>{` ${token.text} `}</Text>;
        return <Text key={i}>{token.text}</Text>;
      })}
    </>
  );
}

/** Hiển thị câu trả lời Markdown của AI; chạm [n] để mở nguồn trích dẫn. */
export function Markdown({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const { colors } = useTheme();
  return (
    <View className="gap-2">
      {parseMarkdown(text).map((block, i) => {
        if (block.type === 'heading') {
          return (
            <AppText key={i} variant={block.level <= 2 ? 'h2' : 'bodyStrong'}>
              <Inline text={block.text} onCite={onCite} />
            </AppText>
          );
        }
        if (block.type === 'code') {
          return (
            <ScrollView key={i} horizontal className="rounded-md" style={{ backgroundColor: '#0F172A' }} contentContainerStyle={{ padding: 12 }}>
              <Text style={{ fontFamily: 'monospace', fontSize: 13, lineHeight: 19, color: '#A7F3D0' }}>{block.code}</Text>
            </ScrollView>
          );
        }
        if (block.type === 'list') {
          return (
            <View key={i} className="gap-1">
              {block.items.map((item, j) => (
                <View key={j} className="flex-row gap-2">
                  <AppText variant="body" tone="muted" style={{ minWidth: 16 }}>
                    {block.ordered ? `${j + 1}.` : '•'}
                  </AppText>
                  <AppText variant="body" className="flex-1">
                    <Inline text={item} onCite={onCite} />
                  </AppText>
                </View>
              ))}
            </View>
          );
        }
        return (
          <AppText key={i} variant="body" style={{ color: colors.fg }}>
            <Inline text={block.text} onCite={onCite} />
          </AppText>
        );
      })}
    </View>
  );
}
