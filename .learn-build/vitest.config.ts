import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^(core|sim|game|render|input|audio|content|net|hud)\//, replacement: src + '$1/' }],
  },
  test: {
    include: ['src/**/*.test.ts'],
    exclude: [
      'src/render/app.test.ts',
      'src/render/shapes.test.ts',
      'src/render/stage.test.ts',
      'src/render/transform.test.ts',
      'src/render/present.test.ts',
      'src/input/keyboard.test.ts',
    ],
    environment: 'node',
  },
});
