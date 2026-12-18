/** A CSV import that would double up history a live connection already provides. */
export class LiveAccountImportError extends Error {
  override name = "LiveAccountImportError";
  constructor(readonly institutionName: string) {
    super(
      `${institutionName} is connected live, so this export isn't needed: its rows can't be matched to the live ones and would be counted twice.`,
    );
  }
}
