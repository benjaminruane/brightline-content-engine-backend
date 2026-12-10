/**
 * B692. Lines for the note writer only. The scored reading prompt is not touched.
 * The writer has already settled these choices. The note must not ask again.
 */

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function settledChoiceBlock(choices) {
  if (!choices || typeof choices !== "object" || Array.isArray(choices)) return "";
  const lines = [];
  const status = clean(choices.dealStatus).slice(0, 80);
  if (status && status !== "As the source states") {
    lines.push(`Transaction status is already set to ${status}.`);
  }
  const per = choices.statusChoices && typeof choices.statusChoices === "object" && !Array.isArray(choices.statusChoices)
    ? choices.statusChoices
    : {};
  for (const key of Object.keys(per).slice(0, 40)) {
    const sentence = clean(key).replace(/"/g, "'").slice(0, 180);
    const picked = clean(per[key]).slice(0, 80);
    if (!sentence || !picked) continue;
    lines.push(`The writer confirmed the status of "${sentence}" as ${picked}.`);
  }
  const rulings = Array.isArray(choices.rulings) ? choices.rulings.slice(0, 20) : [];
  for (const ruling of rulings) {
    const sources = (Array.isArray(ruling?.sources) ? ruling.sources : [])
      .map((name) => clean(name).slice(0, 120))
      .filter(Boolean);
    if (sources.length < 2) continue;
    const governs = clean(ruling?.governs).slice(0, 120);
    if (governs) {
      lines.push(`The writer set ${governs} as the governing source where ${sources[0]} and ${sources[1]} disagree.`);
    } else {
      lines.push(`The writer marked ${sources[0]} and ${sources[1]} as separate sources.`);
    }
  }
  if (!lines.length) return "";
  return [
    "The writer has already settled the choices below. Do not ask the writer to confirm a figure or a status that is already settled.",
    ...lines,
  ].join("\n");
}
