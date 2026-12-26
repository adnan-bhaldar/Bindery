import * as pdfjsLib from 'pdfjs-dist'
import { PDFDocument } from 'pdf-lib'
import { generateId } from '@/lib/utils'
import { canEmbedAsVector } from './pdfVectorService'
import type { PdfSourceRef } from '@/types'

// Bundle the worker locally via Vite instead of letting pdf.js fall back to
// fetching it from a CDN — the same class of fragility we hit with
// tesseract.js earlier (a worker that silently depends on a third-party
// CDN being reachable is slow at best and breaks entirely in restricted
// network environments). This keeps everything self-contained in the build.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
).toString()

// Pages are rendered at 2.4x their PDF size (about 173 DPI), so the preview stays
// clear when zoomed. Very large pages are limited by their longest side,
// because huge canvases use a lot of memory and fail on some phones.
const RENDER_SCALE = 2.4
const MAX_RENDER_SIDE = 5000

export interface PdfExpandProgress {
    fileName: string
    pageIndex: number
    pageCount: number
}

export interface PdfExpandResult {
    files: File[]
    errors: Array<{ filename: string; reason: string }>
    /** Extra info for the files that were rendered from a PDF page */
    pdfPages: Map<File, { ptPerPx: number; source?: PdfSourceRef }>
    /** Original PDFs that the `source` references above point to */
    sources: Array<{ id: string; blob: Blob }>
}

class PdfImportService {
    /**
     * Renders every page of a PDF file into a standalone PNG File, named so
     * a multi-page source is easy to tell apart in the imported list
     * ("Invoice.pdf — page 1 of 3.png", etc). The PNG is what the app shows,
     * crops and OCRs. Where it is safe to, the page also keeps a reference to
     * the original PDF so export can use the real vector page instead.
     */
    private async expandFile(
        file: File,
        result: PdfExpandResult,
        onProgress?: (p: PdfExpandProgress) => void
    ): Promise<void> {
        const original = new Blob([await file.arrayBuffer()], { type: 'application/pdf' })
        // pdf.js takes ownership of the buffer it is given, so each library
        // gets its own copy
        const loadingTask = pdfjsLib.getDocument({ data: await original.arrayBuffer() })
        const doc = await loadingTask.promise

        // pdf-lib does the exporting, so check now that it can read the file.
        // It refuses encrypted PDFs; those stay image-only.
        let exportDoc: PDFDocument | null = null
        try {
            exportDoc = await PDFDocument.load(await original.arrayBuffer())
        } catch (err) {
            console.warn('[PdfImportService] Keeping pages as images:', file.name, err)
        }

        const sourceId = generateId()
        const baseName = file.name.replace(/\.pdf$/i, '')

        try {
            for (let i = 1; i <= doc.numPages; i++) {
                onProgress?.({ fileName: file.name, pageIndex: i, pageCount: doc.numPages })

                const page = await doc.getPage(i)
                const size = page.getViewport({ scale: 1 })
                const scale = Math.min(RENDER_SCALE, MAX_RENDER_SIDE / Math.max(size.width, size.height))
                const viewport = page.getViewport({ scale })

                const canvas = document.createElement('canvas')
                canvas.width = Math.ceil(viewport.width)
                canvas.height = Math.ceil(viewport.height)
                const ctx = canvas.getContext('2d')
                if (!ctx) { page.cleanup(); continue }

                // Renders show up on a transparent PDF background as black
                // otherwise — fill white first, same as opening the PDF in
                // any normal viewer.
                ctx.fillStyle = '#ffffff'
                ctx.fillRect(0, 0, canvas.width, canvas.height)

                await page.render({ canvas, viewport }).promise

                // Form fields, stamps, comments and highlights are separate
                // "annotations" that vector embedding would drop. Those pages
                // stay as images so the export matches what is on screen.
                const annotations = await page.getAnnotations()
                const hasVisibleAnnotations = annotations.some(
                    a => a.subtype !== 'Link' && a.subtype !== 'Popup'
                )

                let source: PdfSourceRef | undefined
                if (exportDoc && !hasVisibleAnnotations && canEmbedAsVector(exportDoc, i - 1)) {
                    const text = await page.getTextContent()
                    source = {
                        sourceId,
                        pageIndex: i - 1,
                        hasText: text.items.some(item => 'str' in item && item.str.trim() !== ''),
                    }
                }
                page.cleanup()

                const blob: Blob | null = await new Promise(resolve =>
                    canvas.toBlob(resolve, 'image/png')
                )
                if (!blob) continue

                const pageName = doc.numPages > 1
                    ? `${baseName} — page ${i} of ${doc.numPages}.png`
                    : `${baseName}.png`

                const rendered = new File([blob], pageName, {
                    type: 'image/png',
                    lastModified: file.lastModified,
                })
                result.files.push(rendered)
                result.pdfPages.set(rendered, { ptPerPx: 1 / scale, source })
            }
        } finally {
            await loadingTask.destroy()
        }

        result.sources.push({ id: sourceId, blob: original })
    }

    /**
     * Expands every PDF in a file list into rendered image files in place,
     * leaving non-PDF files untouched — the returned files array is safe to
     * feed straight into the normal image import path. A PDF that fails to
     * read (corrupted, password-protected) is reported in `errors` rather
     * than aborting the rest of the batch.
     */
    async expandAll(
        files: File[],
        onProgress?: (p: PdfExpandProgress) => void
    ): Promise<PdfExpandResult> {
        const result: PdfExpandResult = { files: [], errors: [], pdfPages: new Map(), sources: [] }
        for (const file of files) {
            if (file.type === 'application/pdf') {
                try {
                    await this.expandFile(file, result, onProgress)
                } catch (err) {
                    console.error('[PdfImportService] Failed to expand PDF:', file.name, err)
                    result.errors.push({
                        filename: file.name,
                        reason: 'Could not read this PDF — it may be corrupted or password-protected',
                    })
                }
            } else {
                result.files.push(file)
            }
        }
        return result
    }
}

export const pdfImportService = new PdfImportService()