/**
 * Parses the official USD rate from the BCV home page (bcv.org.ve).
 * The page shows the USD rate inside <div id="dolar"> ... <strong> 36,5453 </strong>
 * and the date it applies to ("Fecha Valor") in a
 * <span class="date-display-single" content="2026-11-18T00:00:00-04:00">.
 *
 * @param {string} html
 * @returns {{ rateDate: string, rate: number }}
 */
export function parseBcv(html) {
  // <strong> may carry attributes (the real page uses class="strong-tb").
  const dolar = html.match(/id=["']dolar["'][\s\S]*?<strong[^>]*>\s*([0-9.,]+)\s*<\/strong>/i)
  if (!dolar) throw new Error('USD rate not found in BCV page')

  const rate = parseVenezuelanNumber(dolar[1])
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 1e9) {
    throw new Error(`Unreasonable USD rate: ${dolar[1]}`)
  }

  const date = html.match(/Fecha\s+Valor[\s\S]{0,300}?content=["'](\d{4}-\d{2}-\d{2})/i)
  if (!date) throw new Error('"Fecha Valor" not found in BCV page')

  return { rateDate: date[1], rate: Math.round(rate * 10000) / 10000 }
}

/** "1.234,56" or "36,54530000" -> number */
export function parseVenezuelanNumber(text) {
  const clean = text.trim()
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean
  return Number(normalized)
}
