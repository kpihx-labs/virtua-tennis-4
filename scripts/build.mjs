import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'vite';
import { defaults, validate } from '../src/config.mjs';

validate(defaults);
await build();
await mkdir('dist/config', { recursive: true });
await Promise.all(Object.keys(defaults).map(key => copyFile(`config/${key}.json`, `dist/config/${key}.json`)));
