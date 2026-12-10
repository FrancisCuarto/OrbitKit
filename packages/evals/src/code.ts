/** Extracts GDScript from a model answer: fenced blocks if present, otherwise the raw text. */
export function extractGdscript(text: string): string {
  const blocks = [...text.matchAll(/```(?:gdscript|gd)?\s*\n([\s\S]*?)```/gi)].map((m) => m[1]);
  return (blocks.length > 0 ? blocks.join('\n\n') : text).trim();
}
