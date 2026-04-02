// Writes plain text to the system clipboard and resolves when the write completes.
export async function writeTextToClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
