/**
 * Babel plugin cục bộ (không thêm dependency): đổi
 *   import { Check, Bell as BellIcon, type LucideIcon } from 'lucide-react-native';
 * thành import từng icon
 *   import Check from 'lucide-react-native/icons/check';
 *   import BellIcon from 'lucide-react-native/icons/bell';
 *   import { type LucideIcon } from 'lucide-react-native';
 * Metro không tree-shake barrel export, nên import từ gói gốc kéo theo toàn bộ ~1.900 icon vào bundle.
 * Bảng tên → tệp đọc từ chính danh sách export của gói (dist/esm/lucide-react-native.mjs), nên tên cũ / bí danh
 * (CheckCircle2, AlertTriangle…) trỏ đúng tệp; tên không phải icon (LucideIcon, createLucideIcon…) giữ nguyên.
 */
const fs = require('fs');
const path = require('path');

let iconFiles = null;
function loadIconFiles() {
  if (iconFiles) return iconFiles;
  iconFiles = new Map();
  // Gói chặn './package.json' trong exports: lấy thư mục từ entry CommonJS (dist/cjs/...) rồi trỏ sang bản ESM.
  const entry = path.join(path.dirname(require.resolve('lucide-react-native')), '../esm/lucide-react-native.mjs');
  const source = fs.readFileSync(entry, 'utf8');
  const pattern = /export \{([^}]+)\} from '\.\/icons\/([\w-]+)\.mjs';/g;
  let match;
  while ((match = pattern.exec(source))) {
    const file = match[2];
    for (const part of match[1].split(',')) {
      const name = part.replace(/^\s*default as\s+/, '').trim();
      if (name) iconFiles.set(name, file);
    }
  }
  return iconFiles;
}

module.exports = function lucidePerIcon({ types: t }) {
  return {
    name: 'lucide-per-icon',
    visitor: {
      ImportDeclaration(nodePath) {
        const { node } = nodePath;
        if (node.source.value !== 'lucide-react-native' || node.importKind === 'type') return;
        const files = loadIconFiles();
        const perIcon = [];
        const keep = [];
        for (const spec of node.specifiers) {
          const imported = spec.type === 'ImportSpecifier' ? (spec.imported.name ?? spec.imported.value) : null;
          const file = imported ? files.get(imported) : null;
          if (spec.type === 'ImportSpecifier' && spec.importKind !== 'type' && file) {
            perIcon.push(t.importDeclaration([t.importDefaultSpecifier(t.identifier(spec.local.name))], t.stringLiteral(`lucide-react-native/icons/${file}`)));
          } else {
            keep.push(spec);
          }
        }
        if (!perIcon.length) return;
        if (keep.length) nodePath.insertAfter(t.importDeclaration(keep, t.stringLiteral('lucide-react-native')));
        nodePath.replaceWithMultiple(perIcon);
      },
    },
  };
};

module.exports.loadIconFiles = loadIconFiles;
