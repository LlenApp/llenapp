import { useEffect, useState } from 'react'
import { ClipboardPaste, Copy } from 'lucide-react'

type EditableTarget = HTMLInputElement | HTMLTextAreaElement

type MenuState = {
  x: number
  y: number
  target: EditableTarget
  selStart: number
  selEnd: number
  hasText: boolean
}

const NON_TEXT_INPUTS = new Set([
  'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'hidden', 'image',
])

function resolveEditable(node: EventTarget | null): EditableTarget | null {
  if (!(node instanceof HTMLElement)) return null
  const el = node.closest('input, textarea')
  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly || NON_TEXT_INPUTS.has(el.type)) return null
    return el
  }
  if (el instanceof HTMLTextAreaElement) {
    if (el.disabled || el.readOnly) return null
    return el
  }
  return null
}

function setNativeValue(el: EditableTarget, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Disables the browser context menu globally and shows a minimal
 * "Copiar / Pegar" popover only inside editable inputs and textareas.
 */
export function ContextMenuGuard() {
  const [menu, setMenu] = useState<MenuState | null>(null)

  useEffect(() => {
    function onContextMenu(e: MouseEvent) {
      e.preventDefault()
      const target = resolveEditable(e.target)
      if (!target) {
        setMenu(null)
        return
      }
      const selStart = target.selectionStart ?? target.value.length
      const selEnd = target.selectionEnd ?? target.value.length
      const selected = target.value.slice(selStart, selEnd)
      const menuW = 148
      const menuH = 84
      const x = Math.min(e.clientX, window.innerWidth - menuW - 8)
      const y = Math.min(e.clientY, window.innerHeight - menuH - 8)
      setMenu({
        x: Math.max(8, x),
        y: Math.max(8, y),
        target,
        selStart,
        selEnd,
        hasText: Boolean(selected || target.value),
      })
    }

    function close() {
      setMenu(null)
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(null)
    }

    document.addEventListener('contextmenu', onContextMenu, true)
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('contextmenu', onContextMenu, true)
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (!menu) return null

  async function handleCopy() {
    if (!menu) return
    const { target, selStart, selEnd } = menu
    const selected = target.value.slice(selStart, selEnd)
    const text = selected || target.value
    setMenu(null)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      target.focus()
      target.select()
      document.execCommand('copy')
    }
  }

  async function handlePaste() {
    if (!menu) return
    const { target, selStart, selEnd } = menu
    setMenu(null)
    try {
      const clip = await navigator.clipboard.readText()
      if (!clip) return
      const before = target.value.slice(0, selStart)
      const after = target.value.slice(selEnd)
      const next = before + clip + after
      target.focus()
      setNativeValue(target, next)
      const caret = selStart + clip.length
      target.setSelectionRange?.(caret, caret)
    } catch {
      target.focus()
    }
  }

  return (
    <div
      role="menu"
      aria-label="Opciones de edición"
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-50 w-36 rounded-xl border border-border bg-card p-1 text-card-foreground shadow-e2"
    >
      <button
        type="button"
        role="menuitem"
        disabled={!menu.hasText}
        onClick={handleCopy}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-accent disabled:opacity-40"
      >
        <Copy className="size-3.5 text-muted-foreground" aria-hidden />
        Copiar
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={handlePaste}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-accent"
      >
        <ClipboardPaste className="size-3.5 text-muted-foreground" aria-hidden />
        Pegar
      </button>
    </div>
  )
}
