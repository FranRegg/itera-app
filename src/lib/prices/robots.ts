type Rule = { allow: boolean; pattern: string };

/** Reglas de los grupos `User-agent: *` (no usamos un nombre de robot propio). */
function rulesForEveryone(robotsTxt: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if ((field === "allow" || field === "disallow") && current && value !== "") {
        current.rules.push({ allow: field === "allow", pattern: value });
      }
    }
  }
  return groups.filter((g) => g.agents.includes("*")).flatMap((g) => g.rules);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(`^${body.split("*").map(escapeRegex).join(".*")}${anchored ? "$" : ""}`);
  return regex.test(path);
}

/** ¿La ruta (path + query) se puede leer? Gana la regla más larga; en empate, Allow. */
export function isAllowedByRobots(robotsTxt: string, path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rulesForEveryone(robotsTxt)) {
    if (!matches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
