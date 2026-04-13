import { z } from "zod";

// ── Schema ────────────────────────────────────────────────────────────────────

const mapNodeSchema = z.object({
  name: z.string(),
  type: z.string(),
  namespace: z.string().nullable().optional(),
});

export const sfDependencyMapSchema = z.object({
  title: z.string().optional().describe("Chart title, e.g. 'Account.Stage__c dependencies'."),
  focusName: z.string().describe("API name of the component being inspected."),
  focusType: z.string().describe("Metadata type of the focus component, e.g. CustomField."),
  dependents: z
    .array(mapNodeSchema)
    .optional()
    .describe("Components that USE the focus component (left side of the map)."),
  references: z
    .array(mapNodeSchema)
    .optional()
    .describe("Components that the focus component USES (right side of the map)."),
});

// ── Colours by metadata type ──────────────────────────────────────────────────

const TYPE_COLORS: Record<string, { fill: string; stroke: string; text: string }> = {
  ApexClass:                { fill: "#1565C0", stroke: "#0D47A1", text: "#fff" },
  ApexTrigger:              { fill: "#283593", stroke: "#1A237E", text: "#fff" },
  Flow:                     { fill: "#2E7D32", stroke: "#1B5E20", text: "#fff" },
  FlowDefinition:           { fill: "#388E3C", stroke: "#2E7D32", text: "#fff" },
  LightningComponentBundle: { fill: "#F9A825", stroke: "#F57F17", text: "#000" },
  AuraDefinitionBundle:     { fill: "#E65100", stroke: "#BF360C", text: "#fff" },
  ValidationRule:           { fill: "#C62828", stroke: "#B71C1C", text: "#fff" },
  CustomObject:             { fill: "#6A1B9A", stroke: "#4A148C", text: "#fff" },
  CustomField:              { fill: "#AD1457", stroke: "#880E4F", text: "#fff" },
  CustomMetadata:           { fill: "#00838F", stroke: "#006064", text: "#fff" },
  Layout:                   { fill: "#00695C", stroke: "#004D40", text: "#fff" },
  Profile:                  { fill: "#37474F", stroke: "#263238", text: "#fff" },
  PermissionSet:            { fill: "#546E7A", stroke: "#37474F", text: "#fff" },
  WorkflowRule:             { fill: "#558B2F", stroke: "#33691E", text: "#fff" },
  ApexPage:                 { fill: "#01579B", stroke: "#003c6e", text: "#fff" },
  StaticResource:           { fill: "#4E342E", stroke: "#3E2723", text: "#fff" },
};
const DEFAULT_COLOR = { fill: "#455A64", stroke: "#37474F", text: "#fff" };

function color(type: string) {
  return TYPE_COLORS[type] ?? DEFAULT_COLOR;
}

// ── Layout constants ──────────────────────────────────────────────────────────

const NODE_W = 200;
const NODE_H = 52;
const NODE_R = 8;          // border-radius
const NODE_GAP = 12;       // vertical gap between nodes
const COL_GAP = 110;       // horizontal gap between columns (arrow space)
const PADDING_X = 30;
const PADDING_TOP = 70;    // room for header
const PADDING_BOT = 36;
const MAX_NODES = 40;      // per side

// ── SVG primitives ────────────────────────────────────────────────────────────

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function nodeBox(
  x: number,
  y: number,
  name: string,
  type: string,
  ns: string | null | undefined
): string {
  const { fill, stroke, text } = color(type);
  const label = ns ? `${ns}::${name}` : name;
  // Truncate label if too long
  const maxChars = 22;
  const displayLabel = label.length > maxChars ? label.slice(0, maxChars - 1) + "…" : label;
  const displayType = type.length > 24 ? type.slice(0, 23) + "…" : type;

  return `
  <g>
    <rect x="${x}" y="${y}" width="${NODE_W}" height="${NODE_H}" rx="${NODE_R}" ry="${NODE_R}"
          fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
    <text x="${x + NODE_W / 2}" y="${y + 19}" text-anchor="middle" dominant-baseline="middle"
          font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="600"
          fill="${text}" clip-path="url(#clip-node)">${esc(displayLabel)}</text>
    <text x="${x + NODE_W / 2}" y="${y + 37}" text-anchor="middle" dominant-baseline="middle"
          font-family="ui-sans-serif,system-ui,sans-serif" font-size="10" opacity="0.8"
          fill="${text}">${esc(displayType)}</text>
  </g>`.trim();
}

function arrow(
  x1: number, y1: number,
  x2: number, y2: number
): string {
  const dx = (x2 - x1) * 0.45;
  return `<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}"
        fill="none" stroke="#90A4AE" stroke-width="1.5" marker-end="url(#arrow)"/>`;
}

function truncNote(x: number, y: number, n: number): string {
  return `<text x="${x + NODE_W / 2}" y="${y + NODE_H / 2}" text-anchor="middle"
        dominant-baseline="middle" font-family="ui-sans-serif,system-ui,sans-serif"
        font-size="11" fill="#78909C" font-style="italic">…and ${n} more</text>
  <rect x="${x}" y="${y}" width="${NODE_W}" height="${NODE_H}" rx="${NODE_R}" ry="${NODE_R}"
        fill="none" stroke="#90A4AE" stroke-width="1.5" stroke-dasharray="6 3"/>`;
}

// ── Legend ────────────────────────────────────────────────────────────────────

function legend(usedTypes: string[], svgW: number, svgH: number): string {
  const unique = [...new Set(usedTypes)].sort();
  const itemW = 160;
  const itemH = 22;
  const cols = Math.min(unique.length, Math.floor((svgW - 60) / itemW));
  const rows = Math.ceil(unique.length / cols);
  const legendH = rows * itemH + 16;
  const legendY = svgH - legendH - 8;

  let out = `<rect x="0" y="${legendY}" width="${svgW}" height="${legendH + 8}" fill="#F5F7F8"/>`;
  unique.forEach((type, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const lx = 30 + col * itemW;
    const ly = legendY + 10 + row * itemH;
    const { fill } = color(type);
    out += `<rect x="${lx}" y="${ly + 3}" width="14" height="14" rx="3" fill="${fill}"/>`;
    out += `<text x="${lx + 20}" y="${ly + 13}" font-family="ui-sans-serif,system-ui,sans-serif"
            font-size="11" fill="#546E7A">${esc(type)}</text>`;
  });
  return out;
}

// ── Main generator ────────────────────────────────────────────────────────────

export function generateDependencyMapSVG(
  input: z.infer<typeof sfDependencyMapSchema>
): string {
  const deps = (input.dependents ?? []).slice(0, MAX_NODES);
  const refs = (input.references ?? []).slice(0, MAX_NODES);
  const depOverflow = (input.dependents?.length ?? 0) - deps.length;
  const refOverflow = (input.references?.length ?? 0) - refs.length;

  const leftRows = deps.length + (depOverflow > 0 ? 1 : 0);
  const rightRows = refs.length + (refOverflow > 0 ? 1 : 0);
  const sideRows = Math.max(leftRows, rightRows, 1);

  const contentH = sideRows * (NODE_H + NODE_GAP) - NODE_GAP;

  // Legend types
  const allTypes = [
    input.focusType,
    ...deps.map((d) => d.type),
    ...refs.map((r) => r.type),
  ];
  const legendRows = Math.ceil([...new Set(allTypes)].length / 4);
  const legendH = legendRows * 22 + 24;

  const svgH = PADDING_TOP + contentH + PADDING_BOT + legendH;
  const svgW = NODE_W * 3 + COL_GAP * 2 + PADDING_X * 2;

  // Column X positions
  const leftX = PADDING_X;
  const focusX = PADDING_X + NODE_W + COL_GAP;
  const rightX = PADDING_X + NODE_W * 2 + COL_GAP * 2;

  // Focus node vertical center
  const focusCY = PADDING_TOP + contentH / 2;
  const focusY = focusCY - NODE_H / 2;

  const parts: string[] = [];

  // ── Defs ──
  parts.push(`<defs>
    <marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#90A4AE"/>
    </marker>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#00000022"/>
    </filter>
  </defs>`);

  // ── Background ──
  parts.push(`<rect width="${svgW}" height="${svgH}" fill="#FAFBFC"/>`);

  // ── Header ──
  const title = input.title ?? `${input.focusName} (${input.focusType})`;
  parts.push(`<text x="${svgW / 2}" y="30" text-anchor="middle"
      font-family="ui-sans-serif,system-ui,sans-serif" font-size="16" font-weight="700"
      fill="#263238">${esc(title)}</text>`);

  if (input.dependents !== undefined || input.references !== undefined) {
    const subtitle = [
      input.dependents !== undefined
        ? `${input.dependents.length} dependent${input.dependents.length !== 1 ? "s" : ""}`
        : null,
      input.references !== undefined
        ? `${input.references.length} reference${input.references.length !== 1 ? "s" : ""}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    parts.push(`<text x="${svgW / 2}" y="50" text-anchor="middle"
        font-family="ui-sans-serif,system-ui,sans-serif" font-size="12" fill="#78909C">${esc(subtitle)}</text>`);
  }

  // Column labels
  if (deps.length > 0 || input.dependents !== undefined) {
    parts.push(`<text x="${leftX + NODE_W / 2}" y="${PADDING_TOP - 10}" text-anchor="middle"
        font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" fill="#90A4AE" font-weight="600">DEPENDENTS</text>`);
  }
  if (refs.length > 0 || input.references !== undefined) {
    parts.push(`<text x="${rightX + NODE_W / 2}" y="${PADDING_TOP - 10}" text-anchor="middle"
        font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" fill="#90A4AE" font-weight="600">REFERENCES</text>`);
  }

  // ── Left nodes + arrows ──
  const leftTotalH = leftRows * (NODE_H + NODE_GAP) - NODE_GAP;
  const leftStartY = focusCY - leftTotalH / 2;

  deps.forEach((dep, i) => {
    const ny = leftStartY + i * (NODE_H + NODE_GAP);
    const nCY = ny + NODE_H / 2;
    parts.push(nodeBox(leftX, ny, dep.name, dep.type, dep.namespace));
    parts.push(arrow(leftX + NODE_W, nCY, focusX, focusCY));
  });
  if (depOverflow > 0) {
    const ny = leftStartY + deps.length * (NODE_H + NODE_GAP);
    parts.push(truncNote(leftX, ny, depOverflow));
  }

  // ── Right nodes + arrows ──
  const rightTotalH = rightRows * (NODE_H + NODE_GAP) - NODE_GAP;
  const rightStartY = focusCY - rightTotalH / 2;

  refs.forEach((ref, i) => {
    const ny = rightStartY + i * (NODE_H + NODE_GAP);
    const nCY = ny + NODE_H / 2;
    parts.push(nodeBox(rightX, ny, ref.name, ref.type, ref.namespace));
    parts.push(arrow(focusX + NODE_W, focusCY, rightX, nCY));
  });
  if (refOverflow > 0) {
    const ny = rightStartY + refs.length * (NODE_H + NODE_GAP);
    parts.push(truncNote(rightX, ny, refOverflow));
  }

  // ── Focus node (drawn last so it sits on top of arrows) ──
  const { fill: fFill, stroke: fStroke, text: fText } = color(input.focusType);
  parts.push(`<g filter="url(#shadow)">
    <rect x="${focusX}" y="${focusY}" width="${NODE_W}" height="${NODE_H}"
          rx="${NODE_R}" ry="${NODE_R}" fill="${fFill}" stroke="${fStroke}" stroke-width="2.5"/>
    <text x="${focusX + NODE_W / 2}" y="${focusY + 19}" text-anchor="middle" dominant-baseline="middle"
          font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="700"
          fill="${fText}">${esc(input.focusName.length > 22 ? input.focusName.slice(0, 21) + "…" : input.focusName)}</text>
    <text x="${focusX + NODE_W / 2}" y="${focusY + 37}" text-anchor="middle" dominant-baseline="middle"
          font-family="ui-sans-serif,system-ui,sans-serif" font-size="10" opacity="0.85"
          fill="${fText}">${esc(input.focusType)}</text>
  </g>`);

  // ── Legend ──
  parts.push(legend(allTypes, svgW, svgH));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">
${parts.join("\n")}
</svg>`;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export function handleDependencyMap(args: z.infer<typeof sfDependencyMapSchema>) {
  const svg = generateDependencyMapSVG(args);
  return {
    content: [
      { type: "text" as const, text: svg },
    ],
  };
}
