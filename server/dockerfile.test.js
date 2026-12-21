import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// The image once copied server/index.js alone; a module it imported was then
// missing in the container and the server could not start.
test('the image gets every server module that index.js imports', () => {
  const root = new URL('../', import.meta.url);
  const dockerfile = fs.readFileSync(new URL('Dockerfile', root), 'utf8');
  const copiesWholeFolder = /^COPY\s+server\s+\.\/server\s*$/m.test(dockerfile);
  const imports = [...fs.readFileSync(new URL('server/index.js', root), 'utf8').matchAll(/from '\.\/([^']+)'/g)].map(
    (m) => m[1],
  );
  assert.ok(imports.length > 0, 'index.js imports local modules');
  for (const file of imports) {
    assert.ok(fs.existsSync(new URL(`server/${file}`, root)), `${file} exists`);
    assert.ok(copiesWholeFolder || dockerfile.includes(`server/${file}`), `Dockerfile copies server/${file}`);
  }
});
