// One-shot: moves the builder's inline <style> into builder.css, adds the
// branded header/footer shell, then deletes itself and its workflow.
import { readFile, writeFile, rm } from 'node:fs/promises';

const builder = 'widgets/sunday_keys_builder.html';
let html = await readFile(builder, 'utf8');

if (html.includes('builder.css')) {
  console.log('Already applied.');
} else {
  const before = html;

  html = html.replace(/<style>[\s\S]*?<\/style>/, '  <link rel="stylesheet" href="builder.css">');
  html = html.replace(
    '<div class="header-text">',
    '<div class="header-text">\n        <div class="eyebrow">Grace Church Greer</div>'
  );
  html = html.replace(
    '  <script src="pco-sets.js"></script>',
    [
      '  <footer class="builder-footer" id="builderFooter"></footer>',
      '  <script src="pco-sets.js"></script>',
      '  <script src="builder-footer.js"></script>',
    ].join('\n')
  );

  const checks = [
    ['builder.css link', html.includes('href="builder.css"')],
    ['inline style removed', !html.includes('<style>')],
    ['eyebrow added', html.includes('class="eyebrow"')],
    ['footer added', html.includes('id="builderFooter"')],
    ['footer script added', html.includes('src="builder-footer.js"')],
    ['content changed', html !== before],
  ];

  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    throw new Error('Patch did not apply cleanly: ' + failed.map(([name]) => name).join(', '));
  }

  await writeFile(builder, html);
  console.log('Applied: ' + checks.map(([name]) => name).join(', '));
}

await rm('scripts/apply-shell.mjs', { force: true });
await rm('.github/workflows/apply-shell.yml', { force: true });
console.log('Removed the one-shot workflow and script.');
