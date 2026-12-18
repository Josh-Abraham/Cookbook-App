import { dirname, join } from 'node:path'

/** Where tesseract.js finds everything it needs. Every value is a local file path; nothing may be a URL, so recognition never needs a network. */
export interface TesseractOptions {
  readonly langPath: string
  readonly corePath: string
  readonly workerPath: string
  readonly cacheMethod: 'none'
  readonly gzip: true
}

const LANGUAGE_VARIANT = '4.0.0_best_int'

/** Builds the options from the installed packages' locations; resolve maps a module specifier to an absolute path. */
export function tesseractOptions(resolve: (specifier: string) => string): TesseractOptions {
  return {
    langPath: join(dirname(resolve('@tesseract.js-data/eng/package.json')), LANGUAGE_VARIANT),
    corePath: dirname(resolve('tesseract.js-core/package.json')),
    workerPath: resolve('tesseract.js/src/worker-script/node/index.js'),
    cacheMethod: 'none',
    gzip: true,
  }
}
