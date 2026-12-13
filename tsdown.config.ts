import { defineCssLibrary } from '@nilmuse/tsdown-config';

export default defineCssLibrary({
  entry: { index: 'src/index.ts', ripple: 'src/ripple.ts', vue: 'src/vue.ts' },
  deps: { neverBundle: ['vue'] },
  cssFileName: 'btn-kit.css',
  css: { target: ['chrome120', 'firefox128', 'safari16.4'] },
});
