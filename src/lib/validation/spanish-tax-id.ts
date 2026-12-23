/**
 * Validación oficial de NIF (DNI), NIE y CIF españoles.
 * Devuelve true si la cadena está vacía (campo opcional) o cumple el dígito de control.
 */

const DNI_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
const CIF_CONTROL_LETTERS = "JABCDEFGHI";

export function normalizeSpanishTaxId(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "").trim();
}

export function isValidSpanishTaxId(raw: string): boolean {
  const id = normalizeSpanishTaxId(raw);
  if (!id) return true;

  // DNI / NIF persona física: 8 dígitos + letra de control
  if (/^\d{8}[A-Z]$/.test(id)) {
    const num = Number.parseInt(id.slice(0, 8), 10);
    return DNI_LETTERS[num % 23] === id[8];
  }

  // NIE: X/Y/Z + 7 dígitos + letra de control
  if (/^[XYZ]\d{7}[A-Z]$/.test(id)) {
    const prefixMap: Record<string, string> = { X: "0", Y: "1", Z: "2" };
    const num = Number.parseInt(`${prefixMap[id[0]]}${id.slice(1, 8)}`, 10);
    return DNI_LETTERS[num % 23] === id[8];
  }

  // CIF persona jurídica: letra entidad + 7 dígitos + carácter de control (dígito o letra)
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(id)) {
    const digits = id.slice(1, 8);
    let evenSum = 0;
    let oddSum = 0;

    for (let i = 0; i < digits.length; i++) {
      const n = Number.parseInt(digits[i], 10);
      if ((i + 1) % 2 === 0) {
        evenSum += n;
      } else {
        const doubled = n * 2;
        oddSum += Math.floor(doubled / 10) + (doubled % 10);
      }
    }

    const total = evenSum + oddSum;
    const controlDigit = (10 - (total % 10)) % 10;
    const controlLetter = CIF_CONTROL_LETTERS[controlDigit];
    const lastChar = id[8];

    const letterOnlyTypes = "KPQRSNW";
    const digitOnlyTypes = "ABEH";

    if (letterOnlyTypes.includes(id[0])) {
      return lastChar === controlLetter;
    }
    if (digitOnlyTypes.includes(id[0])) {
      return lastChar === String(controlDigit);
    }
    return lastChar === String(controlDigit) || lastChar === controlLetter;
  }

  return false;
}
