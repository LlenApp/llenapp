import { z } from 'zod'

/**
 * Allows only Unicode letters (including Spanish accents/ñ) and single spaces.
 * Strips digits and punctuation/symbols as the user types.
 */
export function sanitizePersonName(raw: string): string {
  return raw
    .replace(/[^\p{L} ]+/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s+/, '')
    .slice(0, 80)
}

/**
 * Strips all non-digits and normalizes Venezuelan mobile numbers to max 11 digits
 * starting with 0 (e.g., pasted "+58 412-1234567" -> "04121234567").
 */
export function sanitizeVePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('58') && digits.length >= 12) {
    digits = `0${digits.slice(2)}`
  }
  return digits.slice(0, 11)
}

export const VE_MOBILE_REGEX = /^04(12|14|16|24|26|22)\d{7}$/
export const PERSON_NAME_REGEX = /^\p{L}+(?: \p{L}+)*$/u

export const personNameSchema = z
  .string()
  .trim()
  .min(2, 'Escribe tu nombre (mínimo 2 letras)')
  .max(80, 'Máximo 80 caracteres')
  .regex(PERSON_NAME_REGEX, 'Solo letras y espacios, sin números ni signos')

export const vePhoneSchema = z
  .string()
  .transform((v) => sanitizeVePhone(v))
  .superRefine((v, ctx) => {
    if (v.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'Escribe tu número de celular, por ejemplo 04121234567' })
      return
    }
    if (!v.startsWith('0')) {
      ctx.addIssue({ code: 'custom', message: 'Debe comenzar con 0 (ejemplo: 04121234567)' })
      return
    }
    if (v.length !== 11) {
      ctx.addIssue({ code: 'custom', message: 'Debe tener 11 números incluyendo el 0 inicial' })
      return
    }
    if (!VE_MOBILE_REGEX.test(v)) {
      ctx.addIssue({ code: 'custom', message: 'Usa un prefijo válido: 0412, 0414, 0424, 0416, 0426 o 0422' })
    }
  })

export function isValidVePhone(phone: string): boolean {
  return VE_MOBILE_REGEX.test(sanitizeVePhone(phone))
}

export function isValidPersonName(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= 2 && trimmed.length <= 80 && PERSON_NAME_REGEX.test(trimmed)
}
