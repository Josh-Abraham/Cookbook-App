const TESTS = '\\.test\\.tsx?$'
const TEST_SUPPORT = '^src/testSupport/'
const EXEMPT_FROM_LAYERS = [TESTS, TEST_SUPPORT]

// Layers, lowest first: errors, logger, shared, images, recipes, importing and backup (peers),
// reader and ipc (peers), preload and renderer (peers), main.
const layerRule = (name, comment, from, forbiddenTargets) => ({
  name,
  comment,
  severity: 'error',
  from: { path: `^src/(${from})/`, pathNot: EXEMPT_FROM_LAYERS },
  to: { path: `^src/(${forbiddenTargets})/` },
})

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'No module cycles anywhere, tests included.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    layerRule(
      'errors-imports-nothing-else',
      'errors/ is the lowest layer.',
      'errors',
      'logger|shared|images|recipes|importing|backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'logger-only-imports-errors',
      'logger/ may import errors/ only.',
      'logger',
      'shared|images|recipes|importing|backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'shared-only-imports-lower',
      'shared/ may import errors/ and logger/ only.',
      'shared',
      'images|recipes|importing|backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'images-only-imports-lower',
      'images/ may import errors, logger and shared only.',
      'images',
      'recipes|importing|backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'recipes-only-imports-lower',
      'recipes/ may import errors, logger, shared and images only.',
      'recipes',
      'importing|backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'importing-only-imports-lower',
      'importing/ builds on recipes and below; it must not import its peer backup/ or anything above.',
      'importing',
      'backup|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'backup-only-imports-lower',
      'backup/ builds on recipes and below; it must not import its peer importing/ or anything above.',
      'backup',
      'importing|reader|ipc|preload|renderer|main',
    ),
    layerRule(
      'reader-only-imports-lower',
      'reader/ may import importing and below; it must not import its peer ipc/ or anything above.',
      'reader',
      'ipc|preload|renderer|main',
    ),
    layerRule(
      'ipc-only-imports-lower',
      'ipc/ may import features and below; it must not import its peer reader/ or anything above.',
      'ipc',
      'reader|preload|renderer|main',
    ),
    layerRule(
      'preload-only-imports-lower',
      'preload/ may import ipc/ (contract) and below; it must not import its peer renderer/ or main/.',
      'preload',
      'renderer|main',
    ),
    layerRule(
      'renderer-only-imports-lower',
      'renderer/ may import ipc/ (contract types), recipes and importing and below; it must not import its peer preload/ or main/.',
      'renderer',
      'preload|main',
    ),
    {
      name: 'nothing-imports-main',
      comment: 'main/ is the composition root; only main/ itself may import it.',
      severity: 'error',
      from: { pathNot: [...EXEMPT_FROM_LAYERS, '^src/main/'] },
      to: { path: '^src/main/' },
    },
    {
      name: 'feature-front-door',
      comment:
        'Outside a feature, import images/, recipes/ or importing/ only through its index.ts. main/ may import adapters directly.',
      severity: 'error',
      from: {
        path: '^src/([^/]+)/',
        pathNot: [...EXEMPT_FROM_LAYERS, '^src/main/'],
      },
      to: {
        path: '^src/(images|recipes|importing)/',
        pathNot: ['^src/$1/', '^src/(images|recipes|importing)/index\\.ts$'],
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
  },
}
