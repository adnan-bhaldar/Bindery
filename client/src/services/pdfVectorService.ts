import {
    PDFArray, PDFDocument, PDFName, PDFRawStream, PDFStream,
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
        const contents = doc.getPage(pageIndex).node.Contents()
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

// The area a PDF viewer shows: the crop box, limited to the media box
function visibleBox(page: PDFPage) {
    const media = page.getMediaBox()
    const crop = page.getCropBox()
    return {
        left: Math.max(media.x, crop.x),
        bottom: Math.max(media.y, crop.y),
        right: Math.min(media.x + media.width, crop.x + crop.width),
        top: Math.min(media.y + media.height, crop.y + crop.height),
    }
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
