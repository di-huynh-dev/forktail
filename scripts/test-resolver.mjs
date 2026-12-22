import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = new URL('../src/', import.meta.url);

export function resolve(specifier, context, nextResolve) {
  const local = specifier.startsWith('.') && context.parentURL?.startsWith(src.href);
  if (!specifier.startsWith('@/') && !local) return nextResolve(specifier, context);
  const target = local ? new URL(specifier, context.parentURL) : new URL(specifier.slice(2), src);
  const source = new URL(`${target.href}.ts`);
  return nextResolve(existsSync(fileURLToPath(source)) ? source.href : target.href, context);
}
