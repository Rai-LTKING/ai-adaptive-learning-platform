module.exports = function (api) {
  // Jest dùng bản CommonJS của lucide (moduleNameMapper) nên không đổi import khi chạy test.
  const isTest = api.env('test');
  api.cache.using(() => isTest);
  return {
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    plugins: isTest ? [] : ['./babel-plugin-lucide-per-icon.js'],
  };
};
