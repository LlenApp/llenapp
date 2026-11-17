import { describe, expect, it } from 'vitest'
import { parseBcv, parseVenezuelanNumber } from './bcv.mjs'

// Trimmed copy of the BCV home page structure (values are fictitious).
const sample = `
<div id="euro" class="col-sm-12 col-xs-12"><strong> 39,10000000 </strong></div>
<div id="dolar" class="col-sm-12 col-xs-12 ">
  <div class="field-content">
    <div class="row recuadrotsmc">
      <div class="col-sm-6 col-xs-6"><span> USD</span></div>
      <div class="col-sm-6 col-xs-6 centrado"><strong> 236,45870000 </strong></div>
    </div>
  </div>
</div>
<div class="pull-right dinpro center">Fecha Valor:  <span class="date-display-single" property="dc:date"
  datatype="xsd:dateTime" content="2026-11-18T00:00:00-04:00">Miércoles, 18 Noviembre  2026</span></div>
`

describe('parseBcv', () => {
  it('reads the USD rate (not the euro) and the value date', () => {
    expect(parseBcv(sample)).toEqual({ rateDate: '2026-11-18', rate: 236.4587 })
  })

  it('accepts attributes on <strong> (real BCV markup, Nov 2026)', () => {
    const real = `<div id="dolar" class="col-sm-12 col-xs-12 "><div class="field-content"><div class="row recuadrotsmc">
      <span style="display: inline; margin-left: 15px;"> USD</span></div>
      <div class="col-sm-6 col-xs-6 centrado textp" style="padding-top:2px; font-weight: bold;" > <strong class="strong-tb">915,74760000</strong>  </div>
      </div></div></div>
      <div class="pull-right dinpro center">
      Fecha Valor: <span  property="dc:date" datatype="xsd:dateTime" content="2026-11-17T00:00:00-04:00" class="date-display-single">Martes, 17 Noviembre  2026</span>`
    expect(parseBcv(real)).toEqual({ rateDate: '2026-11-17', rate: 915.7476 })
  })

  it('fails loudly when the page changes', () => {
    expect(() => parseBcv('<html>mantenimiento</html>')).toThrow(/not found/)
  })
})

describe('parseVenezuelanNumber', () => {
  it.each([
    ['36,54530000', 36.5453],
    ['1.234,56', 1234.56],
    ['236.45', 236.45],
  ])('%s -> %d', (input, expected) => {
    expect(parseVenezuelanNumber(input)).toBe(expected)
  })
})
