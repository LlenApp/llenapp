import { describe, expect, it } from 'vitest'
import { isNetworkError, toSpanishError } from './errors'

describe('toSpanishError', () => {
  it('detects lost connection in every browser', () => {
    expect(isNetworkError({ message: 'TypeError: Failed to fetch' })).toBe(true)
    expect(isNetworkError({ message: 'NetworkError when attempting to fetch resource.' })).toBe(true)
    expect(isNetworkError({ message: 'Load failed' })).toBe(true)
  })
  it('keeps our own Spanish messages from the database', () => {
    expect(toSpanishError({ code: '23514', message: 'El vuelto no cuadra: deben ser 2 USD' })).toBe('El vuelto no cuadra: deben ser 2 USD')
  })
  it('translates login errors', () => {
    expect(toSpanishError({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('Correo o contraseña incorrectos.')
  })
  it('is not a network error when the server answered', () => {
    expect(isNetworkError({ code: '42501', message: 'permission denied' })).toBe(false)
  })
})
