import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib'
import devanagariUrl from '@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf?url'

// pdf-lib's built-in Helvetica only covers Western European characters, and
// drawText() throws on anything else. This picks a font that can draw the text
// (Helvetica, or Noto Sans Devanagari for Hindi and Marathi) and drops any
// character neither can draw, so one odd symbol can't fail a whole export.

interface LoadedFont {
    font: PDFFont
    supported: Set<number>
}

const withCharacterSet = (font: PDFFont): LoadedFont => ({ font, supported: new Set(font.getCharacterSet()) })

const canDraw = ({ supported }: LoadedFont, char: string) => supported.has(char.codePointAt(0)!)

/** Create one per PDF document, so each font is embedded at most once. */
export function createTextPreparer(pdfDoc: PDFDocument) {
    let latin: Promise<LoadedFont> | undefined
    let devanagari: Promise<LoadedFont | null> | undefined

    async function loadDevanagari(): Promise<LoadedFont | null> {
        try {
            // Loaded only when needed, so English-only exports don't pay for it
            const [{ default: fontkit }, response] = await Promise.all([
                import('@pdf-lib/fontkit'),
                fetch(devanagariUrl),
            ])
            if (!response.ok) throw new Error(`Font request failed: ${response.status}`)
            pdfDoc.registerFontkit(fontkit)
            return withCharacterSet(await pdfDoc.embedFont(await response.arrayBuffer(), { subset: true }))
        } catch (err) {
            console.warn('[PDF] Could not load the Devanagari font', err)
            return null
        }
    }

    return async function prepareText(raw: string): Promise<{ text: string; font: PDFFont }> {
        const chars = Array.from(raw.replace(/\s+/g, ' '))

        latin ??= pdfDoc.embedFont(StandardFonts.Helvetica).then(withCharacterSet)
        let chosen = await latin

        if (!chars.every(c => canDraw(chosen, c))) {
            devanagari ??= loadDevanagari()
            chosen = (await devanagari) ?? chosen
        }

        return { font: chosen.font, text: chars.filter(c => canDraw(chosen, c)).join('') }
    }
}
