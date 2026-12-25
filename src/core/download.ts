/** Simpan berkas buatan game ke perangkat pemain. */
export function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  // Beberapa browser baru membaca alamatnya setelah klik selesai diproses
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
