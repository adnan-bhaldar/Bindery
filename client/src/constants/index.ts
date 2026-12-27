// ─── App Identity ─────────────────────────────────────────────────────────────

import pkg from '../../package.json'

export const APP_NAME = 'Bindery'
export const APP_VERSION = pkg.version

// ─── Database ─────────────────────────────────────────────────────────────────

export const DB_NAME = 'bindery-db'
export const DB_VERSION = 3

// How long after an export a project is deleted, when the user has turned
// that on. In development, VITE_DELETE_DELAY_MS shortens it for testing.
export const DELETE_AFTER_EXPORT_MS =
    (import.meta.env.DEV && Number(import.meta.env.VITE_DELETE_DELAY_MS))
    || 3 * 24 * 60 * 60 * 1000

// ─── Storage Keys ─────────────────────────────────────────────────────────────

export const STORAGE_KEYS = {
    LAST_PROJECT_ID: 'bindery:last-project-id',
    THEME: 'bindery:theme',
    ACCENT_COLOR: 'bindery:accent-color',
    SETTINGS: 'bindery:settings',
    HAD_SESSION: 'bindery:had-session',
} as const

// ─── Storage ───────────────────────────────────────────────────────────────────

// Once IndexedDB usage crosses this share of the browser's storage quota,
// StorageWarningDialog prompts the user to clear data before they hit a
// hard write failure.
export const STORAGE_WARNING_THRESHOLD = 0.9

export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 8.0
export const ZOOM_DEFAULT = 1.0
export const ZOOM_STEP = 0.1

// ─── Accepted File Types ──────────────────────────────────────────────────────

export const ACCEPTED_IMAGE_TYPES = {
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/png': ['.png'],
    'image/webp': ['.webp'],
    'image/gif': ['.gif'],
    'image/bmp': ['.bmp'],
    'image/tiff': ['.tif', '.tiff'],
    'image/heic': ['.heic'],
    'image/heif': ['.heif'],
} as const

export const ACCEPTED_IMAGE_MIME_TYPES = Object.keys(ACCEPTED_IMAGE_TYPES)

// PDFs are accepted as an import source too — each page is rendered to an
// image and dropped into the exact same page pipeline as a photo import
// (see pdfImportService.ts), so every existing page operation (reorder,
// rotate, delete, margins, OCR, export) works on PDF-sourced pages with no
// special-casing anywhere else in the app.
export const ACCEPTED_PDF_TYPE = { 'application/pdf': ['.pdf'] } as const

export const ACCEPTED_IMPORT_TYPES = {
    ...ACCEPTED_IMAGE_TYPES,
    ...ACCEPTED_PDF_TYPE,
} as const

// ─── PDF Page Sizes (in points: 1pt = 1/72 inch) ─────────────────────────────

export const PAGE_SIZES = {
    a4: { width: 595.28, height: 841.89 },
    a3: { width: 841.89, height: 1190.55 },
    a5: { width: 419.53, height: 595.28 },
    letter: { width: 612, height: 792 },
    legal: { width: 612, height: 1008 },
} as const

// ─── Margin Sizes (in points) ─────────────────────────────────────────────────

export const MARGIN_SIZES = {
    none: { top: 0, right: 0, bottom: 0, left: 0 },
    small: { top: 14, right: 14, bottom: 14, left: 14 },
    medium: { top: 28, right: 28, bottom: 28, left: 28 },
    large: { top: 56, right: 56, bottom: 56, left: 56 },
} as const

// ─── Export Presets ───────────────────────────────────────────────────────────

export const BUILT_IN_PRESET_IDS = {
    PRINT: 'preset-print',
    OFFICE: 'preset-office',
    EMAIL: 'preset-email',
    PORTFOLIO: 'preset-portfolio',
    ARCHIVE: 'preset-archive',
} as const

// ─── Keyboard Shortcuts ───────────────────────────────────────────────────────

export const SHORTCUTS = {
    NEW_PROJECT: 'n',
    IMPORT: 'mod+o',
    SAVE: 'mod+s',
    SAVE_AS: 'mod+shift+s',
    EXPORT: 'mod+e',
    UNDO: 'mod+z',
    REDO: 'mod+shift+z',
    DELETE: 'delete',
    SELECT_ALL: 'mod+a',
    DUPLICATE: 'mod+d',
    ZOOM_IN: 'mod+equal',
    ZOOM_OUT: 'mod+minus',
    QUICK_PREVIEW: 'space',
    COMMAND_PALETTE: 'mod+k',
} as const

// ─── OCR Languages ────────────────────────────────────────────────────────────

export const OCR_LANGUAGE_LABELS: Record<string, string> = {
    eng: 'English',
    auto: 'Auto Detect',
}

// ─── API ─────────────────────────────────────────────────────────────────────

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'