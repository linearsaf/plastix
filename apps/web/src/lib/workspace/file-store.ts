/*
 * Hands files from the homepage to the upload workspace within the same tab: the homepage never
 * uploads, it navigates to /unggah and the workspace takes the files from here. Module state
 * survives a client-side navigation; a full reload clears it, which is the intent.
 */

let pending: File[] = [];

export function handOffFiles(files: readonly File[]): void {
  pending = [...files];
}

/** The handed-off files, once: a second call returns nothing. */
export function takeHandedOffFiles(): File[] {
  const files = pending;
  pending = [];
  return files;
}
