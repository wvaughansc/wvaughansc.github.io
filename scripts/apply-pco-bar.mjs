// One-shot: adds the Planning Center set bar tags to the patch builder, then
// deletes itself and its workflow so nothing is left behind.
import { readFile, writeFile, rm } from 'node:fs/promises';

const builder = 'widgets/sunday_keys_builder.html';
const linkTag = '  <link rel="stylesheet" href="pco-sets.css">';
const scriptTag = '  <script src="pco-sets.js"></script>';

let html = await readFile(builder, 'utf8');

if (html.includes('pco-sets.js')) {
  console.log('Already applied.');
} else {
  if (!html.includes('</head>') || !html.includes('</body>')) {
    throw new Error('Expected </head> and </body> in ' + builder);
  }
  html = html.replace('</head>', linkTag + '\n</head>');
  html = html.replace('</body>', scriptTag + '\n</body>');
  await writeFile(builder, html);
  console.log('Injected pco-sets.css and pco-sets.js into ' + builder);
}

await rm('scripts/apply-pco-bar.mjs', { force: true });
await rm('.github/workflows/apply-pco-bar.yml', { force: true });
console.log('Removed the one-shot workflow and script.');
