/** The biggest export the app reads in one go. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** Why a file can't be imported, judged by its name and size alone, or null when it looks fine. */
export function importFileProblem(file: { name: string; size: number } | null): string | null {
  if (!file || (file.size === 0 && file.name === "")) return "Choose a CSV file to import.";
  if (!/\.csv$/i.test(file.name)) return "Only .csv files are supported. Choose CSV when you export from your bank.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_IMPORT_BYTES) return "That file is over 5 MB. Export a shorter date range.";
  return null;
}
