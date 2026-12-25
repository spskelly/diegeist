import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    // the seeded simulation and layout sweeps take 3 to 6 s on a busy desktop; the default limit is 5 s
    testTimeout: 30000,
  },
});
