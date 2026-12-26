import {
    PDFArray, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream,
    decodePDFRawStream, type PDFEmbeddedPage, type PDFPage,
} from 'pdf-lib'
import { db } from '@/db/schema'
import type { Page } from '@/types'

// Keeps imported PDF pages as vectors on export. Each original page is embedded
// as a reusable object (a "Form XObject") that can be scaled, rotated and
// placed like an image, but stays sharp and keeps its text.

export interface VectorPage {
    embedded: PDFEmbeddedPage
    /** The source page's own /Rotate value: 0, 90, 180 or 270 (clockwise) */
    rotation: number
}

// Page entries that embedding doesn't use. They must go before copying: a link
// annotation points at another page, so copying it would pull that page's
// content into the export, even if the user had deleted that page.
const UNUSED_PAGE_KEYS = ['Annots', 'B', 'AA', 'Thumb', 'PieceInfo', 'Metadata', 'StructParents']

/**
 * pdf-lib only reads a page's content when the file is saved, so a page it
 * can't handle would fail the whole export. This finds such pages up front.
 */
export function canEmbedAsVector(doc: PDFDocument, pageIndex: number): boolean {
    try {
        const { node } = doc.getPage(pageIndex)
        // /UserUnit enlarges a page's units. pdf-lib ignores it when embedding,
        // so those pages stay as images, which keep their real size.
        const userUnit = node.lookup(PDFName.of('UserUnit'))
        if (userUnit instanceof PDFNumber && userUnit.asNumber() !== 1) return false

        const contents = node.Contents()
        if (!contents) return false // blank page: nothing to embed
        const streams = contents instanceof PDFArray
            ? contents.asArray().map((_, i) => contents.lookup(i, PDFStream))
            : [contents]
        streams.forEach(s => { if (s instanceof PDFRawStream) decodePDFRawStream(s).decode() })
        return true
    } catch {
        return false
    }
}

// PDF boxes may list their corners in either order
function toEdges({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
    return {
        left: Math.min(x, x + width),
        bottom: Math.min(y, y + height),
        right: Math.max(x, x + width),
        top: Math.max(y, y + height),
    }
}

// The area a PDF viewer shows: the crop box limited to the media box, or the
// whole media box if the two don't overlap (which is what pdf.js does)
function visibleBox(page: PDFPage) {
    const media = toEdges(page.getMediaBox())
    const crop = toEdges(page.getCropBox())
    const box = {
        left: Math.max(media.left, crop.left),
        bottom: Math.max(media.bottom, crop.bottom),
        right: Math.min(media.right, crop.right),
        top: Math.min(media.top, crop.top),
    }
    return box.right > box.left && box.top > box.bottom ? box : media
}

/**
 * Embeds the original PDF page for every page that still has one, keyed by
 * page id. A page left out of the result is exported from its image instead.
 */
export async function embedVectorPages(
    target: PDFDocument,
    pages: Page[]
): Promise<Map<string, VectorPage>> {
    const result = new Map<string, VectorPage>()

    const bySource = new Map<string, Page[]>()
    for (const page of pages) {
        if (!page.pdfSource) continue
        const group = bySource.get(page.pdfSource.sourceId) ?? []
        group.push(page)
        bySource.set(page.pdfSource.sourceId, group)
    }

    for (const [sourceId, group] of bySource) {
        try {
            const record = await db.pdfSources.get(sourceId)
            if (!record) continue
            const source = await PDFDocument.load(await record.blob.arrayBuffer())

            // Duplicated pages share one embedded copy
            const indices = [...new Set(group.map(p => p.pdfSource!.pageIndex))]
                .filter(i => canEmbedAsVector(source, i))
            const sourcePages = indices.map(i => source.getPage(i))
            // Read these before anything is stripped from the pages
            const boxes = sourcePages.map(visibleBox)
            const rotations = sourcePages.map(p => ((p.getRotation().angle % 360) + 360) % 360)
            source.getPages().forEach(p =>
                UNUSED_PAGE_KEYS.forEach(key => p.node.delete(PDFName.of(key)))
            )

            // One call per source file, so fonts and images that several pages
            // use are written once
            const embedded = await target.embedPages(sourcePages, boxes)

            for (const page of group) {
                const at = indices.indexOf(page.pdfSource!.pageIndex)
                if (at >= 0) result.set(page.id, { embedded: embedded[at], rotation: rotations[at] })
            }
        } catch (err) {
            console.warn('[PDF] Could not reuse an original PDF, using images instead', err)
        }
    }

    return result
}
