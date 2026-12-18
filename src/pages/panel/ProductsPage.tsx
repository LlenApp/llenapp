import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatLiters, formatQty, formatUsd, parseAmount } from '@/lib/format'
import { useProducts, type Product } from '@/lib/queries'
import { smartDeleteProduct } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { toSpanishError } from '@/lib/errors'

const numberText = (min: number, max: number, message: string) =>
  z.string().transform((v, ctx) => {
    const n = parseAmount(v)
    if (!Number.isFinite(n) || n < min || n > max) {
      ctx.addIssue({ code: 'custom', message })
      return z.NEVER
    }
    return n
  })

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Mínimo 2 letras.').max(60, 'Máximo 60 caracteres.'),
    price_usd: numberText(0, 99999, 'Precio en dólares, por ejemplo 1,50'),
    delivery_price_usd: z.union([z.literal('').transform(() => null), numberText(0, 99999, 'Precio de delivery inválido')]),
    wholesale_price_usd: z.union([z.literal('').transform(() => null), numberText(0, 99999, 'Precio al mayor inválido')]),
    shortcut: z.string().transform((v) => (v ? Number(v) : null)),
    stock_mode: z.enum(['none', 'units']),
    unit_label: z.string().trim().min(1).max(10),
    sort_order: numberText(0, 999, 'Orden de 0 a 999').transform(Math.trunc),
    is_active: z.boolean(),
    web_enabled: z.boolean(),
    water: z.enum(['none', 'sale', 'production']),
    liters: z.string(),
    apply_loss: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.water !== 'none') {
      const n = parseAmount(v.liters)
      if (!Number.isFinite(n) || n <= 0 || n > 10000) {
        ctx.addIssue({ code: 'custom', path: ['liters'], message: 'Litros por unidad, por ejemplo 19 o 3,5' })
      }
    }
    if (v.water === 'production' && v.stock_mode !== 'units') {
      ctx.addIssue({ code: 'custom', path: ['stock_mode'], message: 'Lo que se produce por lotes lleva existencia.' })
    }
  })

type FormValues = z.input<typeof productSchema>
type Errors = Partial<Record<keyof FormValues, string>>

function toForm(p: Product | null): FormValues {
  return {
    name: p?.name ?? '',
    price_usd: p ? String(p.price_usd).replace('.', ',') : '',
    delivery_price_usd: p?.delivery_price_usd == null ? '' : String(p.delivery_price_usd).replace('.', ','),
    wholesale_price_usd: p?.wholesale_price_usd == null ? '' : String(p.wholesale_price_usd).replace('.', ','),
    shortcut: p?.shortcut ? String(p.shortcut) : '',
    stock_mode: p?.stock_mode ?? 'none',
    unit_label: p?.unit_label ?? 'und',
    sort_order: String(p?.sort_order ?? 0),
    is_active: p?.is_active ?? true,
    web_enabled: p?.web_enabled ?? false,
    water: p?.recipe?.consumed_at ?? 'none',
    liters: p?.recipe ? String(p.recipe.liters_per_unit).replace('.', ',') : '',
    apply_loss: p?.recipe?.apply_loss ?? false,
  }
}

export function ProductsPage() {
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const water = hasModule('water_inventory')
  const products = useProducts(tenantId, water)
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [adjusting, setAdjusting] = useState<Product | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const queryClient = useQueryClient()
  const template = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('apply_product_template', { p_tenant_id: tenantId, p_template: 'water_plant' })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products', tenantId] }),
  })
  const quickRemove = useMutation({
    mutationFn: (id: string) => smartDeleteProduct(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products', tenantId] }),
  })

  const quickRestore = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('products').update({ is_active: true }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products', tenantId] }),
  })

  const allProducts = products.data ?? []
  const activeProducts = allProducts.filter((p) => p.is_active)
  const archivedProducts = allProducts.filter((p) => !p.is_active)
  const visibleProducts = showArchived ? allProducts : activeProducts

  return (
    <>
      <div className="mb-6 flex items-start justify-between gap-4">
        <PageHeader title="Productos" description="Precios en dólares. F1–F9 son los atajos del punto de venta." />
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          Nuevo
        </Button>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        <ul className="divide-y divide-border/70">
          {products.isPending &&
            Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="px-4 py-3">
                <Skeleton className="h-5 w-2/3" />
              </li>
            ))}
          {visibleProducts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 transition-colors hover:bg-secondary/35">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(p)}>
                <span className="flex flex-wrap items-center gap-2">
                  {p.shortcut && p.is_active && <kbd className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">F{p.shortcut}</kbd>}
                  <span className={p.is_active ? 'font-semibold' : 'text-muted-foreground line-through'}>{p.name}</span>
                  {!p.is_active && <Badge variant="secondary">Archivado</Badge>}
                  {p.is_active && p.web_enabled && <Badge variant="outline">Web</Badge>}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {p.recipe
                    ? `${formatLiters(p.recipe.liters_per_unit)} por unidad · ${p.recipe.consumed_at === 'sale' ? 'se descuenta al vender' : 'se produce por lotes'}`
                    : 'Sin agua'}
                </span>
              </button>
              {p.stock_mode === 'units' && (
                <button type="button" onClick={() => setAdjusting(p)} title="Ajustar existencia">
                  <Badge variant={p.stock_qty <= 0 ? 'warning' : 'outline'}>
                    {formatQty(p.stock_qty)} {p.unit_label}
                  </Badge>
                </button>
              )}
              <span className="w-20 text-right font-mono text-sm font-semibold tabular-nums">{formatUsd(p.price_usd)}</span>
              {!p.is_active && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full px-3 text-xs font-semibold"
                  disabled={quickRestore.isPending}
                  onClick={() => quickRestore.mutate(p.id)}
                >
                  <RotateCcw className="size-3.5" aria-hidden /> Desarchivar
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-destructive"
                disabled={quickRemove.isPending}
                aria-label={`Eliminar ${p.name}`}
                title={p.is_active ? 'Eliminar o archivar producto' : 'Eliminar producto'}
                onClick={() => {
                  if (
                    window.confirm(
                      `¿Eliminar "${p.name}"? Si ya tiene ventas o pedidos registrados, se archivará automáticamente para no alterar tus reportes.`,
                    )
                  ) {
                    quickRemove.mutate(p.id)
                  }
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </li>
          ))}
          {products.data && visibleProducts.length === 0 && (
            <li className="space-y-3 px-4 py-6 text-center text-sm text-muted-foreground">
              <p>{archivedProducts.length > 0 ? 'No tienes productos activos.' : 'Aún no hay productos.'}</p>
              {allProducts.length === 0 && membership!.role === 'owner' && water && (
                <Button variant="outline" disabled={template.isPending} onClick={() => template.mutate()}>
                  Cargar productos típicos de planta de agua
                </Button>
              )}
              <ErrorText>{template.isError ? toSpanishError(template.error) : null}</ErrorText>
            </li>
          )}
        </ul>
      </section>

      {archivedProducts.length > 0 && (
        <div className="mt-3">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Ocultar archivados' : `Ver archivados (${archivedProducts.length})`}
          </Button>
        </div>
      )}

      {editing && (
        <ProductDialog
          tenantId={tenantId}
          product={editing === 'new' ? null : editing}
          water={water}
          usedShortcuts={(products.data ?? [])
            .filter((p) => p.is_active && p.shortcut && (editing === 'new' || p.id !== editing.id))
            .map((p) => p.shortcut!)}
          onClose={() => setEditing(null)}
        />
      )}
      {adjusting && <StockDialog tenantId={tenantId} product={adjusting} onClose={() => setAdjusting(null)} />}
    </>
  )
}

function ProductDialog({
  tenantId,
  product,
  water,
  usedShortcuts,
  onClose,
}: {
  tenantId: string
  product: Product | null
  water: boolean
  usedShortcuts: number[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormValues>(() => toForm(product))
  const [errors, setErrors] = useState<Errors>({})
  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => setForm((f) => ({ ...f, [k]: v }))

  const save = useMutation({
    mutationFn: async (v: z.output<typeof productSchema>) => {
      const row = {
        name: v.name,
        price_usd: v.price_usd,
        delivery_price_usd: v.delivery_price_usd,
        wholesale_price_usd: v.wholesale_price_usd,
        shortcut: v.is_active ? v.shortcut : null,
        stock_mode: v.stock_mode,
        unit_label: v.unit_label,
        sort_order: v.sort_order,
        is_active: v.is_active,
        web_enabled: v.is_active && v.web_enabled,
      }
      let id = product?.id
      if (id) {
        const { error } = await supabase.from('products').update(row).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('products').insert({ ...row, tenant_id: tenantId }).select('id').single()
        if (error) throw error
        id = data.id
      }

      if (water) {
        if (v.water === 'none') {
          if (product?.recipe) {
            const { error } = await supabase.from('product_recipes').delete().eq('product_id', id)
            if (error) throw error
          }
        } else {
          const recipePayload = {
            liters_per_unit: parseAmount(v.liters),
            consumed_at: v.water,
            apply_loss: v.water === 'sale' && v.apply_loss,
          }
          if (product?.recipe) {
            const { error } = await supabase.from('product_recipes').update(recipePayload).eq('product_id', id)
            if (error) throw error
          } else {
            const { error } = await supabase.from('product_recipes').insert({
              ...recipePayload,
              product_id: id,
              tenant_id: tenantId,
            })
            if (error) throw error
          }
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => smartDeleteProduct(product!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = productSchema.safeParse(form)
    if (!parsed.success) {
      const next: Errors = {}
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof FormValues] ??= issue.message
      setErrors(next)
      return
    }
    setErrors({})
    save.mutate(parsed.data)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{product ? 'Editar producto' : 'Nuevo producto'}</DialogTitle>
          <DialogDescription>Los cambios de precio no afectan las ventas ya hechas.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="p-name" label="Nombre" error={errors.name}>
            <Input id="p-name" value={form.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!errors.name} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="p-price" label="Precio en planta ($)" error={errors.price_usd}>
              <Input
                id="p-price"
                inputMode="decimal"
                className="tabular-nums"
                value={form.price_usd}
                onChange={(e) => set('price_usd', e.target.value)}
                aria-invalid={!!errors.price_usd}
              />
            </Field>
            <Field id="p-shortcut" label="Atajo">
              <Select id="p-shortcut" value={form.shortcut} onChange={(e) => set('shortcut', e.target.value)}>
                <option value="">Ninguno</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n} disabled={usedShortcuts.includes(n)}>
                    F{n}
                    {usedShortcuts.includes(n) ? ' (en uso)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="p-delivery-price" label="Delivery ($)" error={errors.delivery_price_usd}>
              <Input id="p-delivery-price" inputMode="decimal" placeholder="Precio de planta" value={form.delivery_price_usd}
                onChange={(e) => set('delivery_price_usd', e.target.value)} />
            </Field>
            <Field id="p-wholesale-price" label="Al mayor ($)" error={errors.wholesale_price_usd}>
              <Input id="p-wholesale-price" inputMode="decimal" placeholder="Precio de planta" value={form.wholesale_price_usd}
                onChange={(e) => set('wholesale_price_usd', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="p-stock" label="Existencia" error={errors.stock_mode}>
              <Select
                id="p-stock"
                value={form.stock_mode}
                onChange={(e) => set('stock_mode', e.target.value as FormValues['stock_mode'])}
              >
                <option value="none">No lleva (recargas)</option>
                <option value="units">Por unidad</option>
              </Select>
            </Field>
            <Field id="p-unit" label="Etiqueta (presentación)">
              <Input
                id="p-unit"
                placeholder="Ej: recarga, botellón, bolsa"
                value={form.unit_label}
                onChange={(e) => set('unit_label', e.target.value)}
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {['recarga', 'botellón', 'bolsa', 'und', 'litro'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => set('unit_label', tag)}
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                      form.unit_label === tag
                        ? 'border-primary bg-primary/15 text-primary-text'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </Field>
          </div>

          {water && (
            <fieldset className="space-y-3 rounded-xl border border-border/80 bg-background/40 p-3.5">
              <legend className="px-1.5 text-sm font-semibold">Agua (receta)</legend>
              <Field id="p-water" label="¿Usa agua filtrada?">
                <Select id="p-water" value={form.water} onChange={(e) => set('water', e.target.value as FormValues['water'])}>
                  <option value="none">No</option>
                  <option value="sale">Sí, se descuenta al vender (recargas)</option>
                  <option value="production">Sí, se produce por lotes (hielo)</option>
                </Select>
              </Field>
              {form.water !== 'none' && (
                <>
                  <Field id="p-liters" label="Litros por unidad" error={errors.liters}>
                    <Input
                      id="p-liters"
                      inputMode="decimal"
                      className="tabular-nums"
                      value={form.liters}
                      onChange={(e) => set('liters', e.target.value)}
                      aria-invalid={!!errors.liters}
                    />
                  </Field>
                  {form.water === 'sale' && (
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.apply_loss}
                        onChange={(e) => set('apply_loss', e.target.checked)}
                        className="mt-0.5 size-4 accent-primary"
                      />
                      <span>
                        <span className="font-medium">Aplicar merma por recarga</span>
                      </span>
                    </label>
                  )}
                </>
              )}
            </fieldset>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field id="p-order" label="Orden">
              <Input id="p-order" inputMode="numeric" value={form.sort_order} onChange={(e) => set('sort_order', e.target.value)} />
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => set('is_active', e.target.checked)}
                className="size-4 accent-primary"
              />
              Activo (se vende)
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.web_enabled}
              onChange={(e) => set('web_enabled', e.target.checked)}
              className="size-4 accent-primary"
            />
            Se puede pedir por la web
          </label>

          <ErrorText>
            {save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null}
          </ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {product ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={remove.isPending || save.isPending}
                onClick={() => {
                  if (window.confirm(`¿Eliminar "${product.name}"? Si ya tiene ventas registradas, se archivará para no alterar tus reportes.`)) {
                    remove.mutate()
                  }
                }}
              >
                <Trash2 aria-hidden /> Eliminar
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || remove.isPending}>
                {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
                Guardar
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function StockDialog({ tenantId, product, onClose }: { tenantId: string; product: Product; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [qty, setQty] = useState(String(Math.max(product.stock_qty, 0)))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('adjust_stock', {
        p_product_id: product.id,
        p_qty: parseAmount(qty),
        p_reason: reason,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const n = parseAmount(qty)
    if (!Number.isFinite(n) || n < 0) return setError('Escribe la cantidad contada.')
    if (reason.trim().length < 3) return setError('Escribe el motivo, por ejemplo "Conteo" o "Compra de tapas".')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajustar existencia</DialogTitle>
          <DialogDescription>
            {product.name}: hoy figuran {formatQty(product.stock_qty)} {product.unit_label}. Escribe lo que hay en realidad.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="s-qty" label="Cantidad real">
            <Input id="s-qty" inputMode="decimal" className="tabular-nums" value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field id="s-reason" label="Motivo">
            <Input id="s-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
          </Field>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Guardar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
