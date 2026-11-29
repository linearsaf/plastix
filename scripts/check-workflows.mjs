// Guards .github/workflows/*.yml: every `uses:` is pinned to a 40-hex commit SHA, every
// actions/checkout sets persist-credentials: false, and cancel-in-progress only cancels
// pull request runs. Line-based on purpose (no YAML dependency). Run: node scripts/check-workflows.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', '.github', 'workflows');
const failures = [];
const EXPECTED_CANCEL = "${{ github.event_name == 'pull_request' }}";

const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
if (files.length === 0) failures.push(`no workflow files found in ${dir}`);

for (const file of files) {
  const lines = readFileSync(join(dir, file), 'utf8').split('\n');
  lines.forEach((raw, i) => {
    const where = `${file}:${i + 1}`;
    const line = raw.replace(/\s+#.*$/, '');

    const uses = line.match(/^\s*(?:-\s+)?uses:\s*['"]?([^'"\s]+)['"]?\s*$/);
    if (uses) {
      const ref = uses[1];
      // Local actions (./path) and docker:// refs are out of scope for tag pinning.
      if (!ref.startsWith('./')) {
        const at = ref.lastIndexOf('@');
        const version = at === -1 ? '' : ref.slice(at + 1);
        if (!/^[0-9a-f]{40}$/.test(version)) fail(`${where}: ${ref} is not pinned to a 40-hex commit SHA`);
      }
      if (/^actions\/checkout@/.test(ref)) {
        // The `with:` block of this step runs until the next step or a less-indented line.
        const indent = raw.match(/^\s*/)[0].length;
        let ok = false;
        for (let j = i + 1; j < lines.length; j++) {
          const next = lines[j];
          if (next.trim() === '') continue;
          const nextIndent = next.match(/^\s*/)[0].length;
          if (nextIndent < indent || /^\s*-\s/.test(next)) break;
          if (/^\s*persist-credentials:\s*false\s*(#.*)?$/.test(next)) ok = true;
        }
        if (!ok) fail(`${where}: actions/checkout needs "persist-credentials: false"`);
      }
    }

    const cancel = line.match(/^\s*cancel-in-progress:\s*(.*?)\s*$/);
    if (cancel) {
      const value = cancel[1].replace(/^(['"])(.*)\1$/, '$2');
      if (value !== EXPECTED_CANCEL)
        fail(`${where}: cancel-in-progress must be ${EXPECTED_CANCEL}, got ${cancel[1]}`);
    }
  });
}

function fail(msg) {
  failures.push(msg);
}

if (failures.length) {
  console.error(`workflow check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('workflow check ok');
