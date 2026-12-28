import { memo, useCallback } from 'react'
import { SlidersHorizontal, Download, FileText, Copy } from 'lucide-react'
import { SidePanelSlot } from './SidePanelSlot'
import { useUIStore } from '@/stores/uiStore'
import { useSelectedIdsArray } from '@/stores/selectionStore'
import { useShallow } from 'zustand/react/shallow'
import { usePagesStore } from '@/stores/pagesStore'
import { useExportStore, useActivePreset } from '@/stores/exportStore'
import { useProjectStore } from '@/stores/projectStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { toast } from 'sonner'
import { SmartScanPanel } from '@/features/smart/SmartScanPanel'
import { cn } from '@/lib/utils'
import type { PropertiesPanelTab, ImageFit, PageMargin, PageSize, PageOrientation, CompressionQuality } from '@/types'

const TABS: { id: PropertiesPanelTab; label: string; Icon: React.FC<{ size?: number; strokeWidth?: number }> }[] = [
  { id: 'page', label: 'Page', Icon: SlidersHorizontal },
  { id: 'export', label: 'Export', Icon: Download },
  { id: 'metadata', label: 'Info', Icon: FileText },
]

const SegRow = ({ options, value, onChange, disabled, onDisabledClick }: {
  options: { value: string; label: string }[]
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  onDisabledClick?: () => void
}) => (
  // Look + hover live in index.css (.seg-row / .seg-row-btn); only what differs
  // from the Settings version (fill the row, smaller text, disabled state) is inline.
  <div
    className="seg-row"
    data-disabled={disabled ? 'true' : undefined}
    style={{ opacity: disabled ? 0.45 : 1, transition: 'opacity 110ms' }}
  >
    {options.map(o => (
      <button
        key={o.value}
        onClick={() => disabled ? onDisabledClick?.() : onChange(o.value)}
        className={value === o.value ? 'seg-row-btn active' : 'seg-row-btn'}
        style={{
          flex: 1, padding: '5px 4px', fontSize: 11,
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}>
        {o.label}
      </button>
    ))}
  </div>
)

/* ── Page tab ──────────────────────────────────────────────────────── */
const PageTab = memo(() => {
  const selectedIds = useSelectedIdsArray()
  const pages = usePagesStore(s => s.pages)
  const { setPageImageFit, setPageMargin } = usePagesStore(
    useShallow(s => ({ setPageImageFit: s.setPageImageFit, setPageMargin: s.setPageMargin }))
  )
  const preset = useActivePreset()
  const isAutoPageSize = preset.pageSize === 'auto'
  const notifyAutoDisabled = useCallback(() => {
    toast.info("Image Fit and Margin don't apply when Page Size is Auto", { duration: 2000 })
  }, [])

  const hasSelection = selectedIds.length > 0
  const firstSelected = selectedIds.length > 0 ? pages.find(p => p.id === selectedIds[0]) : null

  const applyToSelection = useCallback((fn: (id: string) => void) => {
    selectedIds.forEach(fn)
  }, [selectedIds])

  return (
    <div style={{ padding: '14px 14px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!hasSelection || !firstSelected ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 125, padding: '0 16px', textAlign: 'center' }}>
          <div className="sidebar-empty-icon">
            <SlidersHorizontal size={16} strokeWidth={1.5} color="var(--tx-3)" />
          </div>
          <p className="sidebar-empty-title">No page selected</p>
          <p className="sidebar-empty-desc">Select a page to adjust its properties</p>
        </div>
      ) : (
        <>
          {selectedIds.length > 1 && (
            <div style={{
              padding: '6px 10px', borderRadius: 8,
              background: 'var(--accent-dim)', border: '1px solid var(--accent-border)',
              fontSize: 11, color: 'var(--accent)', fontWeight: 500,
            }}>
              Editing {selectedIds.length} pages
            </div>
          )}

          <div>
            <p className="section-label">Image Fit</p>
            <SegRow
              options={[{ value: 'fit', label: 'Fit' }, { value: 'fill', label: 'Fill' }, { value: 'original', label: 'Original' }, { value: 'stretch', label: 'Stretch' }]}
              value={firstSelected.imageFit}
              onChange={v => applyToSelection(id => setPageImageFit(id, v as ImageFit))}
              disabled={isAutoPageSize}
              onDisabledClick={notifyAutoDisabled}
            />
          </div>
          <div>
            <p className="section-label">Margin</p>
            <SegRow
              options={[{ value: 'none', label: 'None' }, { value: 'small', label: 'S' }, { value: 'medium', label: 'M' }, { value: 'large', label: 'L' }]}
              value={firstSelected.margin}
              onChange={v => applyToSelection(id => setPageMargin(id, v as PageMargin))}
              disabled={isAutoPageSize}
              onDisabledClick={notifyAutoDisabled}
            />
          </div>
          {selectedIds.length === 1 && firstSelected.ocrText && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <p className="section-label" style={{ margin: 0 }}>OCR Text</p>
                <button
                  onClick={async () => {
                    const text = firstSelected.ocrText ?? ''
                    try {
                      if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(text)
                      } else {
                        // Fallback for contexts where the async Clipboard API is
                        // unavailable or blocked (e.g. permissions policy)
                        const ta = document.createElement('textarea')
                        ta.value = text
                        ta.style.position = 'fixed'
                        ta.style.opacity = '0'
                        document.body.appendChild(ta)
                        ta.select()
                        document.execCommand('copy')
                        document.body.removeChild(ta)
                      }
                      toast.success('OCR text copied to clipboard')
                    } catch {
                      toast.error('Could not copy — try selecting the text manually')
                    }
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4,
                    padding: '2px 7px', borderRadius: 6, border: 'none',
                    background: 'transparent', color: 'var(--tx-3)',
                    fontSize: 10.5, cursor: 'pointer',
                    transition: 'background 110ms, color 110ms',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'var(--hover)'; e.currentTarget.style.color = 'var(--tx-1)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--tx-3)' }}
                >
                  <Copy size={10} />
                  Copy
                </button>
              </div>
              <div style={{
                maxHeight: 160, overflowY: 'auto',
                padding: '8px 10px', borderRadius: 8,
                background: 'var(--s3)', border: '1px solid var(--border)',
                fontSize: 11, color: 'var(--tx-2)', lineHeight: 1.6,
                whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                userSelect: 'text', cursor: 'text',
              }}>
                {firstSelected.ocrText}
              </div>
            </div>
          )}
        </>
      )}

      <div>
        <p className="section-label">Smart Tools</p>
        <SmartScanPanel />
      </div>
    </div>
  )
})
PageTab.displayName = 'PageTab'

/* ── Export tab ────────────────────────────────────────────────────── */
const ExportTab = memo(() => {
  const preset = useActivePreset()
  const { updatePreset } = useExportStore()
  const { pages, setPageMargin } = usePagesStore(
    useShallow(s => ({ pages: s.pages, setPageMargin: s.setPageMargin }))
  )

  // Page margin/imageFit are rendered per-page now (PageFramePreview,
  // PreviewCanvas, and pdfService all read page.margin, not preset.margin —
  // every page always has a concrete value, so preset.margin alone would
  // never actually affect anything). This control is the "apply to all
  // pages" bulk setter; the Page tab still lets you override an individual
  // page afterward.
  const handleMarginChange = useCallback((v: PageMargin) => {
    updatePreset(preset.id, { margin: v })
    pages.forEach(p => setPageMargin(p.id, v))
  }, [preset.id, updatePreset, pages, setPageMargin])

  // Quality slider: current value ("original" counts as the max, 100) and how
  // far along the track it is, so index.css can paint the filled part.
  const quality = preset.compression === 'original' ? 100 : preset.compression
  const qualityPct = ((quality - 50) / (100 - 50)) * 100

  return (
    <div style={{ padding: '14px 14px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <p className="section-label">Page Size</p>
        <SegRow
          options={[{ value: 'auto', label: 'Auto' }, { value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }, { value: 'a3', label: 'A3' }]}
          value={preset.pageSize}
          onChange={v => updatePreset(preset.id, { pageSize: v as PageSize })}
        />
      </div>
      <div>
        <p className="section-label">Orientation</p>
        <SegRow
          options={[{ value: 'auto', label: 'Auto' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]}
          value={preset.orientation}
          onChange={v => updatePreset(preset.id, { orientation: v as PageOrientation })}
        />
      </div>
      <div>
        <p className="section-label">Page Margin</p>
        <SegRow
          options={[
            { value: 'none', label: 'None' },
            { value: 'small', label: 'Narrow' },
            { value: 'medium', label: 'Medium' },
            { value: 'large', label: 'Wide' },
          ]}
          value={preset.margin}
          onChange={v => handleMarginChange(v as PageMargin)}
        />
      </div>
      <div>
        <p className="section-label">Quality</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 10, color: 'var(--tx-4)', fontFamily: 'var(--font-mono)' }}>50%</span>
          <input
            type="range" min={50} max={100}
            className="range-slider"
            value={quality}
            onChange={e => updatePreset(preset.id, { compression: Number(e.target.value) as CompressionQuality })}
            style={{ flex: 1, cursor: 'pointer', '--pct': `${qualityPct}%` } as React.CSSProperties}
          />
          <span style={{ fontSize: 10, color: 'var(--tx-4)', fontFamily: 'var(--font-mono)' }}>Max</span>
        </div>
        <p style={{ fontSize: 10.5, color: 'var(--tx-3)', marginTop: 6, textAlign: 'center' }}>
          {preset.compression === 'original' ? 'Original quality' : `${preset.compression}% quality`}
        </p>
      </div>
      <p style={{ fontSize: 10.5, color: 'var(--tx-4)', lineHeight: 1.5 }}>
        These are quick adjustments to the active preset ({preset.name}).
        Open the Export dialog (⌘E) for full controls.
      </p>
    </div>
  )
})
ExportTab.displayName = 'ExportTab'

/* ── Metadata tab ───────────────────────────────────────────────────── */
const MetaTab = memo(() => {
  const { currentProject, updateMetadata } = useProjectStore()
  const { settings } = useSettingsStore()
  const metadata = currentProject?.metadata

  const hasRealProjectName = !!currentProject?.name && currentProject.name !== 'Untitled Project'
  // Whenever there's a real project name and the toggle is off, the title
  // is ALWAYS forced to match it — read-only, and overriding any custom
  // text that might already be stored from when the toggle was previously
  // on. This is deliberately NOT conditioned on whether metadata.title
  // happens to currently be empty — that was the actual bug: gating on
  // "is it empty" meant a title typed while the toggle was on stayed
  // editable forever afterward, since turning the toggle back off never
  // re-checked anything once the field held real text.
  const titleLockedToProjectName = hasRealProjectName && !settings.allowCustomDocumentTitle

  // Moved above the early return below — hooks must run in the same order
  // on every render. This previously sat after `if (!currentProject) return`,
  // so it was skipped whenever no project was open and called otherwise —
  // a genuine Rules of Hooks violation, not just a lint nitpick.
  const handleLockedTitleClick = useCallback(() => {
    if (!titleLockedToProjectName) return
    toast.info('Matches the project name.', {
      description: 'Custom titles are off in Settings → Export.',
      duration: 2500,
    })
  }, [titleLockedToProjectName])

  if (!currentProject) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 220, padding: '0 16px', textAlign: 'center' }}>
        <div className="sidebar-empty-icon">
          <FileText size={16} strokeWidth={1.5} color="var(--tx-3)" />
        </div>
        <p className="sidebar-empty-title">No project open</p>
        <p className="sidebar-empty-desc">Import images to start a project</p>
      </div>
    )
  }

  const fields: { key: keyof NonNullable<typeof metadata>; label: string; placeholder: string }[] = [
    { key: 'title', label: 'Title', placeholder: hasRealProjectName ? currentProject.name : 'Untitled Document' },
    { key: 'author', label: 'Author', placeholder: 'Your name' },
    { key: 'subject', label: 'Subject', placeholder: 'Document subject' },
    { key: 'keywords', label: 'Keywords', placeholder: 'tag, another tag…' },
    { key: 'copyright', label: 'Copyright', placeholder: `© ${new Date().getFullYear()}` },
  ]

  return (
    <div style={{ padding: '14px 14px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {fields.map(({ key, label, placeholder }) => {
        const isTitle = key === 'title'
        const displayValue = isTitle
          ? (titleLockedToProjectName ? currentProject.name : (metadata?.title || (hasRealProjectName ? currentProject.name : '')))
          : metadata?.[key] ?? ''
        const isLockedTitle = isTitle && titleLockedToProjectName

        return (
          <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <p className="section-label">{label}</p>
            <input
              className="panel-input"
              placeholder={placeholder}
              value={displayValue}
              readOnly={isLockedTitle}
              onChange={e => updateMetadata({ [key]: e.target.value })}
              onClick={isLockedTitle ? handleLockedTitleClick : undefined}
              style={isLockedTitle ? { color: 'var(--tx-3)', cursor: 'default' } : undefined}
            />
          </div>
        )
      })}
    </div>
  )
})
MetaTab.displayName = 'MetaTab'

/* ── PropertiesPanel ────────────────────────────────────────────────── */
export const PropertiesPanel = memo(() => {
  const { isPropertiesPanelOpen, propertiesPanelTab, setPropertiesPanelTab } = useUIStore()

  return (
    <SidePanelSlot open={isPropertiesPanelOpen} side="right">
      <aside className="panel">
        <div style={{ padding: '10px 10px 0', flexShrink: 0 }}>
          <div className="seg-control">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                className={cn('seg-tab', propertiesPanelTab === id && 'active')}
                onClick={() => setPropertiesPanelTab(id)}
              >
                <Icon size={12} strokeWidth={propertiesPanelTab === id ? 2.5 : 2} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {propertiesPanelTab === 'page' && <PageTab />}
          {propertiesPanelTab === 'export' && <ExportTab />}
          {propertiesPanelTab === 'metadata' && <MetaTab />}
        </div>
      </aside>
    </SidePanelSlot>
  )
})
PropertiesPanel.displayName = 'PropertiesPanel'