import type { Plan } from './plan.ts';

/** Text that is safe inside a JavaScript file, whatever the trace said. */
const literal = (value: unknown): string => JSON.stringify(value).replace(/[<>`$]|[^ -~]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

const isName = (value: string): boolean => /^[A-Za-z_$][\w$]*$/.test(value);

/** A Vitest file that fails while the fault is there and passes once it is gone. */
export function failingTest(plan: Plan, options: { app: string; export: string; testFolder: string; title: string }): string {
  if (!isName(options.export)) throw new Error('The export is not a plain name');
  const up = options.testFolder.split('/').map(() => '..').join('/');
  const names = new Map<string, string>();
  const used: string[] = [];
  // Recorded values become variables that are read from the answers of this run.
  const withNames = (text: string): string => {
    let expression = literal(text);
    for (const [value, name] of names) {
      if (!text.includes(value)) continue;
      const parts = text.split(value).map((part) => literal(part).slice(1, -1).replace(/`|\$\{/g, '\\$&'));
      expression = `\`${parts.join(`\${${name}}`)}\``;
      if (!used.includes(name)) used.push(name);
      break;
    }
    return expression;
  };
  const lines: string[] = [];
  plan.steps.forEach((step, i) => {
    const last = i === plan.steps.length - 1;
    const url = withNames(step.url);
    const payload = step.body === null ? '' : `, payload: ${withBody(step.body)}`;
    lines.push(`    ${last ? 'const response = ' : Object.keys(step.returned).length > 0 ? `const answer${i + 1} = ` : ''}await app.inject({ method: ${literal(step.method)}, url: ${url}${payload} });`);
    if (!last) {
      for (const [key, value] of Object.entries(step.returned)) {
        if (value.length < 4 || !isName(key) || names.has(value)) continue;
        const name = `${key}${i + 1}`;
        names.set(value, name);
        lines.push(`    const ${name} = answer${i + 1}.json().${key};`);
      }
    }
  });
  function withBody(text: string): string {
    const body = JSON.parse(text) as Record<string, unknown>;
    return `{ ${Object.entries(body).map(([key, value]) => `${literal(key)}: ${typeof value === 'string' ? withNames(value) : literal(value)}`).join(', ')} }`;
  }
  const body = lines.filter((text) => {
    const match = /^\s*const (\w+) = answer\d+\.json\(\)/.exec(text);
    return !match || used.includes(match[1]!);
  });
  const needed = body.join('\n');
  const tidy = body.map((text) => text.replace(/const (answer\d+) = await/, (whole, name: string) => (needed.includes(`${name}.json()`) ? whole : 'await')));
  return `import { expect, it } from 'vitest';
import { ${options.export} } from ${literal(`${up}/${options.app}`)};

it(${literal(options.title)}, async () => {
  const app = await ${options.export}();
  try {
${tidy.join('\n')}
    expect(response.statusCode).toBeLessThan(500);
  } finally {
    await app.close();
  }
});
`;
}
