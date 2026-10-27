import * as Linking from 'expo-linking';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Skeleton } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';

/**
 * Lớp lọc thứ hai (máy chủ đã làm sạch khi lưu và khi trả về): bỏ script, thẻ nhúng lạ, sự kiện on* và
 * liên kết javascript:/data: trước khi đưa vào WebView có bật JavaScript.
 */
export function stripUnsafeHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|object|embed|form)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|object|embed|form|link|meta|base)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|xlink:href|action)\s*=\s*(["'])\s*(?:javascript|data|vbscript):[^"']*\2/gi, '$1=$2#$2');
}

/** Chỉ mở ra ngoài các liên kết web/thư điện tử. */
export function isOpenableLink(url: string): boolean {
  return /^(https?:|mailto:)/i.test(url);
}

/** Bài có công thức toán (KaTeX) thì mới tải KaTeX từ CDN. */
export function hasMath(html: string): boolean {
  return /\\\(|\\\[|\$\$/.test(html);
}

export function buildHtmlDocument(body: string, colors: Palette, fontSize = 16): string {
  const math = hasMath(body)
    ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css"><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\\\(',right:'\\\\)',display:false},{left:'\\\\[',right:'\\\\]',display:true}]});setTimeout(report,50);"></script>`
    : '';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">${math}<style>
  html,body{margin:0;padding:0;background:transparent;color:${colors.fg};font-family:-apple-system,Roboto,'Segoe UI',sans-serif;font-size:${fontSize}px;line-height:1.65;word-wrap:break-word}
  h1,h2,h3{line-height:1.35;margin:1.2em 0 .5em}h2{font-size:1.25em}h3{font-size:1.1em}
  p,ul,ol{margin:0 0 .9em}li{margin:.25em 0}a{color:${colors.primary}}
  img,video,iframe{max-width:100%;height:auto;border-radius:12px}
  pre{background:${colors.elevated};border:1px solid ${colors.border};border-radius:12px;padding:12px;overflow-x:auto;font-size:.85em;line-height:1.5}
  code{font-family:Menlo,Consolas,monospace;font-size:.9em}:not(pre)>code{background:${colors.primarySoft};color:${colors.primary};padding:1px 5px;border-radius:6px}
  blockquote{margin:1em 0;padding:.6em 1em;border-left:4px solid ${colors.primary};background:${colors.primarySoft};border-radius:0 10px 10px 0}
  table{border-collapse:collapse;display:block;overflow-x:auto;max-width:100%}td,th{border:1px solid ${colors.border};padding:6px 10px}
  </style></head><body><div id="c">${stripUnsafeHtml(body)}</div><script>
  function report(){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(String(document.getElementById('c').scrollHeight));}
  window.addEventListener('load',report);new ResizeObserver(report).observe(document.body);setTimeout(report,300);
  </script></body></html>`;
}

/** Hiển thị nội dung bài học dạng HTML (rich text, code, công thức), tự co giãn chiều cao. */
export function HtmlContent({ html, fontSize }: { html: string; fontSize?: number }) {
  const { colors, scheme } = useTheme();
  const [height, setHeight] = useState(0);
  const document = useMemo(() => buildHtmlDocument(html, colors, fontSize), [html, colors, fontSize]);

  return (
    <View accessibilityRole="text">
      {height === 0 ? (
        <View className="gap-2 py-2">
          <Skeleton width="90%" />
          <Skeleton width="75%" />
          <Skeleton width="82%" />
        </View>
      ) : null}
      <WebView
        key={scheme}
        originWhitelist={['*']}
        source={{ html: document }}
        style={{ height: Math.max(1, height), backgroundColor: 'transparent', opacity: height ? 1 : 0 }}
        scrollEnabled={false}
        onMessage={(event) => {
          const next = Number(event.nativeEvent.data);
          if (Number.isFinite(next) && next > 0) setHeight(Math.ceil(next) + 8);
        }}
        onShouldStartLoadWithRequest={(request) => {
          if (request.url.startsWith('about:') || request.url.startsWith('data:') || request.navigationType !== 'click') return true;
          if (isOpenableLink(request.url)) void Linking.openURL(request.url);
          return false;
        }}
        setSupportMultipleWindows={false}
        javaScriptEnabled
      />
    </View>
  );
}
