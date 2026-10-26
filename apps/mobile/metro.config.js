// Metro config for the standalone mobile app.
// apps/mobile is NOT an npm workspace (the web app pins React 18 at the repo root),
// so this file links the one shared package we use and forces a single copy of
// react / react-native / zod from apps/mobile/node_modules.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, '../..');
const quizDomainRoot = path.join(repoRoot, 'packages/quiz-domain');
const quizDomainEntry = path.join(quizDomainRoot, 'src/index.ts');
const projectEntry = path.join(projectRoot, 'package.json');

const SINGLE_COPY = /^(react|react-dom|react-native|zod)(\/.*)?$/;

const config = getDefaultConfig(projectRoot);
config.watchFolders = [...(config.watchFolders || []), quizDomainRoot];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];

const nativeWindConfig = withNativeWind(config, { input: './global.css' });
const upstreamResolve = nativeWindConfig.resolver.resolveRequest;

nativeWindConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolve || context.resolveRequest;
  if (moduleName === '@khoaluanlms/quiz-domain') {
    return { type: 'sourceFile', filePath: quizDomainEntry };
  }
  // Files outside apps/mobile (the shared package) must not pick up the
  // repo-root React 18 / zod copies.
  if (SINGLE_COPY.test(moduleName) && !context.originModulePath.startsWith(projectRoot)) {
    return resolve({ ...context, originModulePath: projectEntry }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = nativeWindConfig;
