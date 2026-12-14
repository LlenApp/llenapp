import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { DemoPage } from './DemoPage'

function screen(url: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><DemoPage /></MemoryRouter>)
}

describe('public plant demo', () => {
  it('opens the plant panel without a session or screenshot viewer', () => {
    const html = screen('/demo')
    expect(html).toContain('Módulos de la planta')
    expect(html).toContain('Punto de venta')
    expect(html).toContain('Portal del cliente')
    expect(html).not.toMatch(/contraseña|iniciar sesión|\/landing\/.*\.webp/i)
  })

  it('exposes operational forms from the panel and the customer portal', () => {
    expect(screen('/demo?modulo=Pedidos')).toContain('Crear pedido manual')
    expect(screen('/demo?modulo=POS')).toContain('Simular cobro')
    expect(screen('/demo?modulo=Caja')).toContain('Simular cierre ciego')
    expect(screen('/demo?modulo=Clientes')).toContain('Buscar por cédula')
    expect(screen('/demo?vista=portal')).toContain('Hacer pedido de prueba')
  })
})
