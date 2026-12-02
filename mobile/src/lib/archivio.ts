import "expo-sqlite/localStorage/install";

// Piccolo wrapper JSON su localStorage (persistente, fornito da expo-sqlite).
export function leggi<T>(chiave: string, predefinito: T): T {
  try {
    const raw = localStorage.getItem(chiave);
    return raw ? (JSON.parse(raw) as T) : predefinito;
  } catch {
    return predefinito;
  }
}

export function scrivi<T>(chiave: string, valore: T): void {
  try {
    localStorage.setItem(chiave, JSON.stringify(valore));
  } catch {
    // spazio pieno o storage non disponibile: non bloccare l'app
  }
}

export function rimuovi(chiave: string): void {
  try {
    localStorage.removeItem(chiave);
  } catch {
    // ignora
  }
}
