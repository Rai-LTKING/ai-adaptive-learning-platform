/**
 * Plugin babel import icon lucide theo từng tệp (bundle không kéo cả ~1.900 icon).
 */
import { transformSync } from '@babel/core';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require('../../babel-plugin-lucide-per-icon.js') as ((...args: never[]) => unknown) & { loadIconFiles: () => Map<string, string> };

function transform(code: string): string {
  return transformSync(code, { filename: 'x.tsx', babelrc: false, configFile: false, presets: ['@babel/preset-typescript'], plugins: [plugin] })?.code ?? '';
}

describe('lucide per-icon imports', () => {
  it('rewrites value imports to per-icon modules, following aliases', () => {
    const out = transform("import { Check, Bell as BellIcon, CheckCircle2 } from 'lucide-react-native';\nexport const a = [Check, BellIcon, CheckCircle2];");
    expect(out).toContain('import Check from "lucide-react-native/icons/check";');
    expect(out).toContain('import BellIcon from "lucide-react-native/icons/bell";');
    expect(out).toContain('import CheckCircle2 from "lucide-react-native/icons/circle-check";');
    expect(out).not.toMatch(/from "lucide-react-native";/);
  });

  it('keeps non-icon exports and type imports on the package root', () => {
    const out = transform("import { Check, createLucideIcon } from 'lucide-react-native';\nimport type { LucideIcon } from 'lucide-react-native';\nexport const a = [Check, createLucideIcon] as unknown as LucideIcon[];");
    expect(out).toContain('import Check from "lucide-react-native/icons/check";');
    expect(out).toContain('import { createLucideIcon } from "lucide-react-native";');
  });

  it('maps every icon the app imports', () => {
    const files = plugin.loadIconFiles();
    for (const name of ['Grid3x3', 'AlertTriangle', 'XCircle', 'UploadCloud', 'BarChart3', 'PlayCircle', 'Users']) expect(files.get(name)).toBeTruthy();
  });
});
