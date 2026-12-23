// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const SOURCE_DIRS = ['src', 'scripts', 'tests', 'e2e', 'public'];
const SOURCE_FILE = /\.(ts|tsx|js|mjs|css|html)$/;

function sourceFiles(): string[] {
  const nested = SOURCE_DIRS.flatMap((dir) =>
    fs
      .readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .map((file) => path.join(dir, file)),
  );
  return [...nested, ...fs.readdirSync(ROOT)].filter((file) => SOURCE_FILE.test(file));
}

describe('authorship', () => {
  it('names the author and the license at the top of every source file', () => {
    const unsigned = sourceFiles().filter((file) => {
      const head = fs
        .readFileSync(path.join(ROOT, file), 'utf8')
        .split('\n')
        .slice(0, 4)
        .join('\n');
      return !(
        head.includes('SPDX-FileCopyrightText: 2026 Judas Desloria') &&
        head.includes('SPDX-License-Identifier: MIT')
      );
    });

    expect(unsigned).toEqual([]);
  });
});
