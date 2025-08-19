export function byRole(role, opts = {}) {
  const {
    name, checked, disabled, expanded, pressed, selected, includeHidden,
    level, exact
  } = opts;

  const attrs = [];

  if (name !== undefined) {
    if (name instanceof RegExp) {
      attrs.push(`name=/${name.source}/${name.flags ?? ""}`);
    } else if (/^\/.*\/[a-z]*$/i.test(String(name))) {
      attrs.push(`name=${name}`); // already /regex/ form
    } else {
      const safe = String(name).replace(/"/g, '\\"');
      attrs.push(`name="${safe}"`);
    }
  }

  for (const [k, v] of Object.entries({ checked, disabled, expanded, pressed, selected, includeHidden })) {
    if (v !== undefined) attrs.push(`${k}=${v ? "true" : "false"}`);
  }

  if (level !== undefined) attrs.push(`level=${Number(level)}`);
  if (exact !== undefined) attrs.push(`exact=${exact ? "true" : "false"}`);

  const attrStr = attrs.length ? `[${attrs.join("][")}]` : "";
  return `role=${role}${attrStr}`;
}
