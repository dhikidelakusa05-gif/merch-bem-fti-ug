// lib/npmValidation.ts

export const VALID_FTI_NPM_PREFIXES = [
  '104',
  '114',
  '204',
  '214',
  '304',
  '314',
  '404',
  '414',
  '504',
  '514',
] as const;

export function validateFtiNpm(rawNpm: unknown): { valid: boolean; error?: string } {
  const npm = String(rawNpm ?? '').trim();

  if (!/^\d{8}$/.test(npm)) {
    return {
      valid: false,
      error: 'NPM harus terdiri dari 8 digit angka.',
    };
  }

  const prefix = npm.slice(0, 3);
  if (!VALID_FTI_NPM_PREFIXES.includes(prefix as (typeof VALID_FTI_NPM_PREFIXES)[number])) {
    return {
      valid: false,
      error:
        'NPM tidak sesuai dengan jurusan di Fakultas Teknologi Industri (FTI) Universitas Gunadarma.',
    };
  }

  return { valid: true };
}