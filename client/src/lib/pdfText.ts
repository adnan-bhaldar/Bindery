import {
    StandardFonts, PDFHexString, PDFOperator, PDFOperatorNames, beginText, endText, popGraphicsState, pushGraphicsState,
    rotateAndSkewTextRadiansAndTranslate, setFillingColor, setFontAndSize, setGraphicsState, showText,
    type Color, type PDFDocument, type PDFFont, type PDFName, type PDFPage,
} from 'pdf-lib'
import devanagariUrl from '@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf?url'

// pdf-lib's built-in Helvetica only covers Western European characters, so
// Hindi and Marathi need Noto Sans Devanagari. Mixed text is split into runs,
// each drawn with a font that has its characters; only characters neither font
// has are dropped. Devanagari is also positioned glyph by glyph, because
// pdf-lib's drawText() ignores the offsets that move vowel marks into place.
// The original string is attached as "ActualText", so viewers that support it
// copy and search the real words rather than the separately placed glyphs.

/** The part of a fontkit font used here: turns text into positioned glyphs. */
interface Shaper {
    unitsPerEm: number
    layout(text: string): {
        glyphs: unknown[]
        positions: Array<{ xAdvance: number; xOffset: number; yOffset: number }>
    }
}

interface LoadedFont {
    font: PDFFont
    supported: Set<number>
    shaper?: Shaper // set for Devanagari only
}

interface DrawTextOptions {
    x: number
    y: number
    size: number
    color: Color
    opacity: number
    rotate?: number // degrees, counter-clockwise
}

const withCharacterSet = (font: PDFFont, shaper?: Shaper): LoadedFont =>
    ({ font, shaper, supported: new Set(font.getCharacterSet()) })

const canDraw = ({ supported }: LoadedFont, char: string) => supported.has(char.codePointAt(0)!)

/** Groups neighbouring characters that use the same font, trying `fonts` in order. */
function splitIntoRuns(chars: string[], fonts: LoadedFont[]) {
    const runs: Array<{ text: string; loaded: LoadedFont }> = []
    for (const char of chars) {
        const loaded = fonts.find(f => canDraw(f, char))
        if (!loaded) continue
        const last = runs.at(-1)
        if (last?.loaded === loaded) last.text += char
        else runs.push({ text: char, loaded })
    }
    return runs
}

/** Create one per PDF document, so each font is embedded at most once. */
export function createTextDrawer(pdfDoc: PDFDocument) {
    let latin: Promise<LoadedFont> | undefined
    let devanagari: Promise<LoadedFont | null> | undefined

    // Names under which each page refers to its fonts and opacity settings
    const fontKeys = new WeakMap<PDFPage, Map<PDFFont, PDFName>>()
    const opacityKeys = new WeakMap<PDFPage, Map<number, PDFName>>()

    async function loadDevanagari(): Promise<LoadedFont | null> {
        try {
            // Loaded only when needed, so English-only exports don't pay for it
            const [{ default: fontkit }, response] = await Promise.all([
                import('@pdf-lib/fontkit'),
                fetch(devanagariUrl),
            ])
            if (!response.ok) throw new Error(`Font request failed: ${response.status}`)
            const bytes = new Uint8Array(await response.arrayBuffer())
            pdfDoc.registerFontkit(fontkit)
            const font = await pdfDoc.embedFont(bytes, { subset: true })
            return withCharacterSet(font, fontkit.create(bytes) as unknown as Shaper)
        } catch (err) {
            console.warn('[PDF] Could not load the Devanagari font', err)
            return null
        }
    }

    function fontKey(page: PDFPage, font: PDFFont) {
        const keys = fontKeys.get(page) ?? new Map<PDFFont, PDFName>()
        fontKeys.set(page, keys)
        const key = keys.get(font) ?? page.node.newFontDictionary(font.name, font.ref)
        keys.set(font, key)
        return key
    }

    function opacityKey(page: PDFPage, opacity: number) {
        const keys = opacityKeys.get(page) ?? new Map<number, PDFName>()
        opacityKeys.set(page, keys)
        const key = keys.get(opacity)
            ?? page.node.newExtGState('GS', pdfDoc.context.obj({ Type: 'ExtGState', ca: opacity }))
        keys.set(opacity, key)
        return key
    }

    return async function drawText(page: PDFPage, raw: string, options: DrawTextOptions) {
        const { x, y, size, color, opacity, rotate = 0 } = options
        const chars = Array.from(raw.replace(/\s+/g, ' '))

        latin ??= pdfDoc.embedFont(StandardFonts.Helvetica).then(font => withCharacterSet(font))
        let fonts = [await latin]

        // Text Helvetica can't fully draw: prefer Devanagari, keep Helvetica as backup
        if (!chars.every(c => canDraw(fonts[0], c))) {
            devanagari ??= loadDevanagari()
            const loaded = await devanagari
            if (loaded) fonts = [loaded, ...fonts]
        }

        const angle = (rotate * Math.PI) / 180
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        let pen = 0 // distance travelled along the baseline

        const runs = splitIntoRuns(chars, fonts)
        const actualText = PDFHexString.fromText(runs.map(run => run.text).join(''))

        page.pushOperators(
            pushGraphicsState(),
            setGraphicsState(opacityKey(page, opacity)),
            setFillingColor(color),
            PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, ['/Span', `<</ActualText ${actualText.toString()}>>`]),
            beginText(),
        )

        for (const { text, loaded: { font, shaper } } of runs) {
            const key = fontKey(page, font)
            const hex = font.encodeText(text).asString()
            page.pushOperators(setFontAndSize(key, size))

            // Writes glyphs `along` the baseline and `up` from it, following the rotation
            const show = (codes: string, along: number, up: number) => page.pushOperators(
                rotateAndSkewTextRadiansAndTranslate(
                    angle, 0, 0, x + along * cos - up * sin, y + along * sin + up * cos,
                ),
                showText(PDFHexString.of(codes)),
            )

            if (!shaper) {
                show(hex, pen, 0)
                pen += font.widthOfTextAtSize(text, size)
                continue
            }

            const scale = size / shaper.unitsPerEm
            // encodeText() writes 4 hex digits per glyph, in the same order as layout()
            shaper.layout(text).positions.forEach(({ xAdvance, xOffset, yOffset }, i) => {
                show(hex.slice(i * 4, i * 4 + 4), pen + xOffset * scale, yOffset * scale)
                pen += xAdvance * scale
            })
        }

        page.pushOperators(endText(), PDFOperator.of(PDFOperatorNames.EndMarkedContent), popGraphicsState())
    }
}