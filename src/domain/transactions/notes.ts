export const MAX_NOTE = 500;

export class NoteError extends Error {
  override name = "NoteError";
}

/** A note as typed, tidied. Null when empty, which removes it. */
export function parseNote(input: unknown): string | null {
  const note = typeof input === "string" ? input.trim() : "";
  if (note.length > MAX_NOTE) throw new NoteError(`Keep the note under ${MAX_NOTE} characters.`);
  return note || null;
}
