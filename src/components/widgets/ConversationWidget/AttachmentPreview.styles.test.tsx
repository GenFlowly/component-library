import path from 'path';
import { execFileSync } from 'child_process';

// The compiled stylesheets, through the sass CLI (dart-sass's JS API breaks
// under jest's jsdom environment).
const root = path.join(__dirname, '..', '..', '..', '..');
const compiled = (file: string): string =>
  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'sass', 'sass.js'),
      '--no-source-map',
      '--silence-deprecation=import',
      `--load-path=${root}`,
      path.join(root, 'src', 'components', file),
    ],
    { encoding: 'utf8' }
  );

/** How many classes the strongest rule for `element` that sets a height has. */
function classesSettingHeight(css: string, element: RegExp): number {
  const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g));
  const selectors = rules
    .filter(([, , body]) => /(^|[;\s])height:/.test(body))
    .flatMap(([, selector]) => selector.split(',').map(s => s.trim()))
    .filter(selector => element.test(selector));
  return Math.max(0, ...selectors.map(s => (s.match(/\./g) ?? []).length));
}

// A sent prompt's thumbnails lie inside the article its text is set in
test("a sent picture's thumbnail keeps its height against the article's rule for pictures", () => {
  const article = classesSettingHeight(
    compiled('common/TextContainer/TextContainer.module.scss'),
    /\bimg$/
  );
  const thumbnail = classesSettingHeight(
    compiled('widgets/ConversationWidget/AttachmentPreview.module.scss'),
    /\.resolvedThumb$/
  );
  expect(article).toBeGreaterThan(0);
  expect(thumbnail).toBeGreaterThan(article);
});
