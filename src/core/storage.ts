// Persistensi sederhana ke localStorage. Gagal baca/tulis (mode privat,
// storage penuh) tidak boleh membuat game crash — cukup diabaikan.

export function loadJson(key: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* storage penuh / diblokir browser */
  }
}
