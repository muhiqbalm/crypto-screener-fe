'use client'

import {
  Eraser,
  Minus,
  MousePointer2,
  MoveRight,
  MoveUpRight,
  Rows3,
  Slash,
  Square,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils/cn'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { DRAWING_COLORS, TOOL_LABEL, type DrawingTool } from '@/lib/chart/drawings/model'

const TOOLS: { tool: DrawingTool; Icon: LucideIcon }[] = [
  { tool: 'cursor', Icon: MousePointer2 },
  { tool: 'trend', Icon: Slash },
  { tool: 'ray', Icon: MoveUpRight },
  { tool: 'hline', Icon: Minus },
  { tool: 'hray', Icon: MoveRight },
  { tool: 'rect', Icon: Square },
  { tool: 'fib', Icon: Rows3 },
]

const COLOR_NAME: Record<string, string> = {
  '#38bdf8': 'biru',
  '#f59e0b': 'oranye',
  '#a78bfa': 'ungu',
  '#f472b6': 'merah muda',
  '#94a3b8': 'abu-abu',
}

function ToolButton({
  label,
  active,
  className,
  children,
  ...rest
}: React.ComponentProps<'button'> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      {...rest}
      className={cn(
        'grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-[18px] [&_svg]:w-[18px]',
        active ? 'bg-brand text-brand-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

/**
 * TradingView-style vertical toolbar on the left edge of the chart (Pasar → Chart and Studio):
 * cursor + one button per drawing tool, colour presets, undo, delete selected
 * and "Hapus semua" (asks first). Every button has an Indonesian label + tooltip.
 */
export interface DrawingToolbarProps {
  tool: DrawingTool
  onTool: (t: DrawingTool) => void
  color: string
  onColor: (c: string) => void
  canUndo: boolean
  onUndo: () => void
  hasSelection: boolean
  onDeleteSelected: () => void
  count: number
  onClearAll: () => void
}

export function DrawingToolbar({
  tool,
  onTool,
  color,
  onColor,
  canUndo,
  onUndo,
  hasSelection,
  onDeleteSelected,
  count,
  onClearAll,
}: DrawingToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Alat gambar"
      aria-orientation="vertical"
      className="flex w-11 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-border/60 py-2 [scrollbar-width:none]"
    >
      {TOOLS.map(({ tool: t, Icon }) => (
        <ToolButton key={t} label={t === 'cursor' ? `${TOOL_LABEL[t]} (Esc)` : TOOL_LABEL[t]} active={tool === t} onClick={() => onTool(t)}>
          <Icon aria-hidden="true" />
        </ToolButton>
      ))}
      <div className="my-1 h-px w-6 bg-border" aria-hidden="true" />
      <div role="group" aria-label="Warna garis" className="flex flex-col items-center gap-1.5 py-1">
        {DRAWING_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            title={`Warna ${COLOR_NAME[c] ?? c}`}
            aria-label={`Warna ${COLOR_NAME[c] ?? c}`}
            aria-pressed={color === c}
            onClick={() => onColor(c)}
            className={cn(
              'h-5 w-5 cursor-pointer rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              color === c ? 'scale-110 border-foreground' : 'border-transparent hover:scale-110',
            )}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="my-1 h-px w-6 bg-border" aria-hidden="true" />
      <ToolButton label="Urungkan (Ctrl/Cmd+Z)" disabled={!canUndo} onClick={onUndo}>
        <Undo2 aria-hidden="true" />
      </ToolButton>
      <ToolButton label="Hapus gambar terpilih (Delete)" disabled={!hasSelection} onClick={onDeleteSelected}>
        <Eraser aria-hidden="true" />
      </ToolButton>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <ToolButton label="Hapus semua gambar" disabled={count === 0} className="hover:text-bearish">
            <Trash2 aria-hidden="true" />
          </ToolButton>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus semua gambar?</AlertDialogTitle>
            <AlertDialogDescription>
              {count} gambar di chart koin dan timeframe ini akan dihapus. Masih bisa dibatalkan dengan Urungkan (Ctrl/Cmd+Z).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Jangan</AlertDialogCancel>
            <AlertDialogAction onClick={onClearAll}>Hapus semua</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
